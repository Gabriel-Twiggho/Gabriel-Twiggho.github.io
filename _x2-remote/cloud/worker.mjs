import { DurableObject } from 'cloudflare:workers';

const invitationMs = 120_000;
const sessionMs = 4 * 60 * 60_000;
const reject = status => new Response(null, {status});
const open = ws => ws?.readyState === WebSocket.OPEN;
function send(ws, data) {
    if (open(ws)) ws.send(JSON.stringify(data));
}
function room(env, id) {
    if (!/^[a-f0-9]{64}$/.test(id)) return;
    try { return env.ROOMS.get(env.ROOMS.idFromString(id)); } catch { return; }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const path = url.pathname;
        if (request.method !== 'GET') return reject(405);
        if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
            if (request.headers.has('Upgrade')) return reject(403);
            url.protocol = 'https:';
            return Response.redirect(url, 308);
        }
        if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
            const origin = request.headers.get('Origin');
            if (path === '/stage') {
                if (origin !== env.STAGE_ORIGIN) return reject(403);
                // A new presenter can only create its own room, never attach to another.
                return env.ROOMS.get(env.ROOMS.newUniqueId()).fetch(request);
            }
            if (!path.startsWith('/phone/') || origin !== url.origin) return reject(403);
            const target = room(env, path.slice('/phone/'.length));
            return target ? target.fetch(request) : reject(404);
        }

        if (/^\/stills\/[a-z0-9-]+\.jpg$/.test(path)) {
            const target = room(env, request.headers.get('X-X2-Room'));
            const auth = request.headers.get('Authorization');
            if (!target || !auth || !(await target.canPreview(auth))) return reject(403);
        } else if (!['/', '/remote.js', '/remote.css'].includes(path)) return reject(404);

        // Never forward the tab secret or any other user headers to static assets.
        const asset = await env.ASSETS.fetch(new Request(url.origin + path));
        if (!asset.ok) return reject(404);
        const response = new Response(asset.body, asset);
        const headers = response.headers;
        headers.set('Cache-Control', 'private, no-store');
        headers.set('Referrer-Policy', 'no-referrer');
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' " +
            url.origin.replace(/^http/, 'ws') + "; img-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
        return response;
    }
};

// The presenter socket owns the whole session. Its small attachment survives
// hibernation and vanishes on close. No database of tickets, screens or commands.
export class PresentationRoom extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
    }

    stage() { return this.ctx.getWebSockets('stage').find(open); }
    phone() { return this.ctx.getWebSockets('phone').find(ws => open(ws) && ws.deserializeAttachment().paired); }

    canPreview(auth) {
        const session = this.stage()?.deserializeAttachment();
        return !!session?.secret && session.until > Date.now() &&
            auth === 'Bearer ' + session.secret && !!this.phone();
    }

    async fetch(request) {
        const host = new URL(request.url).pathname === '/stage';
        const [client, socket] = Object.values(new WebSocketPair());
        if (host) {
            const ticket = crypto.randomUUID().replaceAll('-', '');
            const until = Date.now() + invitationMs;
            this.ctx.acceptWebSocket(socket, ['stage']);
            socket.serializeAttachment({ticket, until});
            await this.ctx.storage.setAlarm(until);
            send(socket, {type:'invite', room:this.ctx.id.toString(), ticket, expires:until});
        } else {
            if (this.ctx.getWebSockets('phone').length >= 6) return reject(429);
            this.ctx.acceptWebSocket(socket, ['phone']);
            socket.serializeAttachment({opened:Date.now(), paired:false});
            if (!this.stage()) socket.close(4001, 'ended');
        }
        return new Response(null, {status:101, webSocket:client});
    }

    async webSocketMessage(ws, raw) {
        const stage = this.stage();
        const session = stage?.deserializeAttachment();
        const now = Date.now();
        if (!session || now >= session.until) return this.finish('expired');
        const host = this.ctx.getTags(ws).includes('stage');
        if (typeof raw !== 'string' || raw.length > (host ? 8192 : 512)) return ws.close(4001, 'invalid');
        let msg;
        try { msg = JSON.parse(raw); } catch { return ws.close(4001, 'invalid'); }
        if (host) {
            if (msg?.type !== 'state' || !Number.isSafeInteger(msg.revision) ||
                !Array.isArray(msg.clips) || msg.clips.length > 64 ||
                !msg.clips.every(c => Number.isSafeInteger(c?.id))) return;
            session.revision = msg.revision;
            session.clips = msg.clips.map(c => c.id);
            stage.serializeAttachment(session);
            send(this.phone(), msg);
            return;
        }

        const device = ws.deserializeAttachment();
        if (!device.paired) {
            if (msg?.type !== 'join' || now - device.opened > 10_000 ||
                typeof msg.secret !== 'string' || !/^[a-f0-9]{64}$/.test(msg.secret)) return ws.close(4001, 'invalid');
            const first = !!session.ticket;
            if (first ? session.ticket !== msg.ticket : session.secret !== msg.secret) return ws.close(4001, 'expired');
            if (first) {
                delete session.ticket;
                session.secret = msg.secret;
                session.until = now + sessionMs;
                stage.serializeAttachment(session);
            }
            const previous = this.phone();
            if (previous) {
                previous.serializeAttachment({paired:false, opened:0});
                previous.close(4001, 'replaced');
            }
            ws.serializeAttachment({paired:true, start:now, count:0});
            if (first) await this.ctx.storage.setAlarm(session.until);
            // The laptop resends the actual current screen on every connection.
            send(stage, {type:'connected'});
            return;
        }

        if (now - device.start >= 1000) { device.start = now; device.count = 0; }
        if (++device.count > 20) return ws.close(4003, 'rate');
        ws.serializeAttachment(device);
        if (msg?.type !== 'control') return;
        const {action, revision, clip} = msg;
        if (!['next', 'back', 'open', 'return'].includes(action)) return;
        if (!Number.isSafeInteger(revision) || session.revision !== revision ||
            (action === 'open' && !session.clips?.includes(clip))) {
            send(stage, {type:'refresh'});
            return;
        }
        send(stage, {type:'control', action, revision, clip:action === 'open' ? clip : undefined});
    }

    async finish(reason) {
        for (const ws of this.ctx.getWebSockets()) if (open(ws)) ws.close(4001, reason);
        await this.ctx.storage.deleteAlarm();
    }

    async alarm() {
        const until = this.stage()?.deserializeAttachment().until;
        if (until > Date.now()) return this.ctx.storage.setAlarm(until);
        return this.finish('expired');
    }

    webSocketClose(ws) {
        const host = this.ctx.getTags(ws).includes('stage');
        const paired = ws.deserializeAttachment()?.paired;
        if (ws.readyState !== WebSocket.CLOSED) ws.close();
        if (host) return this.finish('ended');
        if (paired && !this.phone()) send(this.stage(), {type:'disconnected'});
    }

    webSocketError(ws) { return this.webSocketClose(ws); }
}
