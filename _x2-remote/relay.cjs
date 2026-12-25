const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const QR = require('qrcode-generator');
const {WebSocketServer, WebSocket} = require('ws');
const serveStage = require('./stage.cjs');

const loopback = '127.0.0.1';
function send(socket,message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}
function parse(data) {
    try { return JSON.parse(data); } catch { return null; }
}
function pairImage(link) {
    const qr = QR(0,'M');
    qr.addData(link);
    qr.make();
    return 'data:image/svg+xml;base64,'+Buffer.from(qr.createSvgTag(8,32)).toString('base64');
}
function listen(server,port) {
    return new Promise((resolve,reject)=>{
        server.once('error',reject);
        server.listen(port,loopback,()=>resolve('http://'+loopback+':'+server.address().port));
    });
}

// The public connection can never become a presenter. No filesystem routes
// or WebSocket upgrade paths are shared between these two listeners.
async function start({stagePort=8831,phonePort=8832,publicOrigin,inviteMs=120000,sessionMs=4*3600000}={}) {
    const sessions=new Set();
    const laptop=http.createServer(serveStage);
    const hosts=new WebSocketServer({noServer:true,maxPayload:8192});
    const phones=new WebSocketServer({noServer:true,maxPayload:512});
    const assets=new Map([['/',['index.html','text/html; charset=utf-8']],
        ['/remote.js',['remote.js','text/javascript; charset=utf-8']],['/remote.css',['remote.css','text/css']]]);
    const remote=http.createServer((req,res)=>{
        const fail=code=>{res.writeHead(code);res.end()};
        res.setHeader('Cache-Control','private, no-store');
        res.setHeader('Referrer-Policy','no-referrer');
        res.setHeader('X-Content-Type-Options','nosniff');
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' "+origin.replace(/^http/,'ws')+"; img-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
        if(!['GET','HEAD'].includes(req.method))return fail(405);
        const url=req.url.split('?')[0];
        let src,mime;
        if(assets.has(url)){
            const [name,type]=assets.get(url);
            src=path.join(__dirname,'phone',name);mime=type;
        }else if(/^\/stills\/[a-z0-9-]+\.jpg$/.test(url)){
            const auth=req.headers.authorization;
            if(![...sessions].some(s=>s.secret && auth==='Bearer '+s.secret && s.phone?.readyState===WebSocket.OPEN))return fail(403);
            src=path.join(__dirname,url);mime='image/jpeg';
        }else return fail(404);
        fs.readFile(src,(err,body)=>{
            if(err)return fail(404);
            res.writeHead(200,{'Content-Type':mime,'Content-Length':body.length});
            res.end(req.method==='HEAD'?undefined:body);
        });
    });
    let origin=publicOrigin||'';
    const stageURL=await listen(laptop,stagePort);
    let phoneURL;
    try { phoneURL=await listen(remote,phonePort); }catch(err){laptop.close();throw err}
    if(!origin)origin=phoneURL;
    const allowedHosts=new Set([stageURL,stageURL.replace(loopback,'localhost'),'http://127.0.0.1:8821','http://localhost:8821']);
    function attach(server,wss,route,allow){
        server.on('upgrade',(req,socket,head)=>{
            if(req.url!==route || !allow(req) || wss.clients.size>=12){
                socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
            }
            wss.handleUpgrade(req,socket,head,ws=>{
                ws.alive=true;
                ws.on('error',()=>ws.terminate());
                ws.on('pong',()=>{ws.alive=true});
                wss.emit('connection',ws);
            });
        });
    }
    attach(laptop,hosts,'/stage',req=>allowedHosts.has(req.headers.origin)&&req.headers.host===new URL(stageURL).host);
    attach(remote,phones,'/phone',req=>req.headers.origin===origin);
    function end(s,reason){
        if(!sessions.delete(s))return;
        clearTimeout(s.timer);
        s.phone?.close(4001,reason);s.host.close(4001,reason);
    }
    hosts.on('connection',host=>{
        if (!origin) return host.close(4001,'unavailable');
        const ticket=crypto.randomBytes(24).toString('base64url');
        const s={host,ticket,until:Date.now()+inviteMs};
        sessions.add(s);
        s.timer=setTimeout(()=>end(s,'expired'),inviteMs);
        host.on('close',()=>end(s,'ended'));
        host.on('message',data=>{
            const msg=parse(data);
            if(msg?.type!=='state'||!Number.isSafeInteger(msg.revision)||!Array.isArray(msg.clips))return;
            s.state=msg;
            send(s.phone,msg);
        });
        send(host,{type:'invite',qr:pairImage(origin+'/#'+ticket),expires:s.until,local:origin===phoneURL});
    });
    phones.on('connection',phone=>{
        let session,windowStart=0,count=0;
        const deadline=setTimeout(()=>phone.terminate(),10000);
        phone.on('close',()=>{
            clearTimeout(deadline);
            if(session?.phone===phone){
                session.phone=null;
                send(session.host,{type:'disconnected'});
            }
        });
        phone.on('message',data=>{
            const now=Date.now();
            if(now-windowStart>=1000){windowStart=now;count=0}
            if(++count>20)return phone.close(4003,'rate');
            const msg=parse(data);
            if(!session){
                if(msg?.type!=='join'||typeof msg.secret!=='string'||!/^[a-f0-9]{64}$/.test(msg.secret))return phone.close(4001,'invalid');
                // The phone supplies its own tab-only reconnect secret. A saved
                // photo of the QR is useless as soon as the first device joins.
                session=[...sessions].find(s=>s.secret===msg.secret);
                if(!session) {
                    session=[...sessions].find(s=>s.ticket && s.ticket===msg.ticket && s.until>now);
                    if(!session)return phone.close(4001,'expired');
                    session.ticket=null;
                    session.secret=msg.secret;
                    clearTimeout(session.timer);
                    session.timer=setTimeout(()=>end(session,'ended'),sessionMs);
                }
                clearTimeout(deadline);
                session.phone?.close(4001,'replaced');
                session.phone=phone;
                send(session.host,{type:'connected'});
                if(session.state)send(phone,session.state);
                return;
            }
            if(session.phone!==phone||!sessions.has(session))return;
            if(msg?.type==='ping')return send(phone,{type:'pong'});
            if(msg?.type!=='control'||!session.state)return;
            const {action,revision,clip}=msg;
            if(!['next','back','open','return'].includes(action))return;
            if(revision!==session.state.revision || (action==='open'&&!session.state.clips.some(c=>c.id===clip))){
                send(phone,session.state);return;
            }
            send(session.host,{type:'control',action,revision,clip:action==='open'?clip:undefined});
        });
    });
    const timer=setInterval(()=>{
        for(const wss of [hosts,phones])for(const ws of wss.clients){
            if(!ws.alive){ws.terminate();continue}
            ws.alive=false;ws.ping();
        }
    },15000);
    return {
        stageURL,phoneURL,
        setOrigin(url){
            const next=new URL(url);
            if(next.protocol!=='https:'||next.origin!==url)throw Error('Use a bare HTTPS origin.');
            for(const s of sessions)end(s,'ended');
            origin=next.origin;
        },
        offline(){
            origin='';
            for(const s of sessions)end(s,'ended');
        },
        close(){
            clearInterval(timer);
            for(const s of sessions)end(s,'ended');
            for(const wss of [hosts,phones]){for(const ws of wss.clients)ws.terminate();wss.close()}
            laptop.close();remote.close();
            laptop.closeAllConnections();remote.closeAllConnections();
        }
    };
}
module.exports={start};
