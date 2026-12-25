// Start a local Worker first, or set X2_TEST_ORIGIN to the deployed relay.
const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {randomBytes} = require('node:crypto');
const {WebSocket} = require('ws');
const origin = process.env.X2_TEST_ORIGIN || 'http://127.0.0.1:8787';
const site = process.env.X2_TEST_ORIGIN ? 'https://gabriel-twiggho.github.io' : 'http://127.0.0.1:8831';
const open = (path, from = origin) => new WebSocket(origin.replace(/^http/, 'ws') + path, {origin:from});
const get = async (ws, type = 'message') => (await once(ws, type, {signal:AbortSignal.timeout(10000)}))[0];
const read = async ws => JSON.parse(await get(ws));
const send = (ws, msg) => ws.send(JSON.stringify(msg));
const key = () => randomBytes(32).toString('hex');

test('only the portfolio can start a room from a browser, and stills require a paired phone', async () => {
    assert.equal((await fetch(origin + '/')).status, 200);
    assert.equal((await fetch(origin + '/stills/slide-3-step-8d.jpg')).status, 403);
    assert.equal((await fetch(origin + '/wrangler.jsonc')).status, 404);
    const wrong = open('/stage');
    const [, res] = await once(wrong, 'unexpected-response');
    assert.equal(res.statusCode, 403);
    res.destroy();
});

test('one phone per room, no stale actions, phone reconnection and presenter revocation', async t => {
    const stage = open('/stage', site);
    t.after(() => stage.close());
    const {type, room, ticket, expires} = await read(stage);
    assert.equal(type, 'invite');
    assert(expires - Date.now() < 130000 && expires - Date.now() > 100000);
    const other = open('/stage', site);
    t.after(() => other.close());
    const second = await read(other);
    assert(room !== second.room);
    const secret = key();
    const pair = async (where, data) => {
        const phone = open('/phone/' + where);
        t.after(() => phone.close());
        await get(phone, 'open');
        send(phone, {type:'join', ...data});
        return phone;
    };
    const cross = await pair(second.room, {ticket, secret});
    assert.equal(await get(cross, 'close'), 4001);
    const connected = read(stage);
    const mobile = await pair(room, {ticket, secret});
    assert.equal((await connected).type, 'connected');
    const image = (id, token) => fetch(origin + '/stills/slide-3-step-8d.jpg', {headers:{
        'X-X2-Room': id, Authorization:'Bearer ' + token
    }});
    const state = {type:'state', revision:1, clips:[{id:3}], slide:3, step:'8d'};
    send(stage, state);
    assert.deepEqual(await read(mobile), state);
    assert.equal((await image(room, secret)).status, 200);
    assert.equal((await image(second.room, secret)).status, 403);
    assert.equal((await image(room, key())).status, 403);
    const reuse = await pair(room, {ticket, secret:key()});
    assert.equal(await get(reuse, 'close'), 4001);
    send(mobile, {type:'control', action:'next', revision:0});
    assert.equal((await read(stage)).type, 'refresh');
    send(mobile, {type:'control', action:'open', revision:1, clip:7});
    assert.equal((await read(stage)).type, 'refresh');
    send(mobile, {type:'control', action:'arbitrary', revision:1});
    const control = {type:'control', action:'open', revision:1, clip:3};
    send(mobile, {...control, url:'/other'});
    assert.deepEqual(await read(stage), control);
    send(mobile, {type:'ping'});
    assert.equal((await read(mobile)).type, 'pong');
    mobile.close();
    assert.equal((await read(stage)).type, 'disconnected');
    const joined = read(stage);
    const resumed = await pair(room, {secret});
    assert.equal((await joined).type, 'connected');
    send(stage, {...state, revision:2});
    assert.equal((await read(resumed)).revision, 2);
    stage.close();
    assert.equal(await get(resumed, 'close'), 4001);
    assert.equal((await image(room, secret)).status, 403);
});
