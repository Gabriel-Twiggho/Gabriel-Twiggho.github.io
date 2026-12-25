const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const crypto=require('node:crypto');
const {WebSocket}=require('ws');
const {start}=require('../relay.cjs');
const {PNG}=require('pngjs');
const decode=require('jsqr');
const launch=require('./browser.cjs');
const open=(url,role,origin=url)=>new WebSocket(url.replace('http','ws')+'/'+role,{origin});
const message=async ws=>JSON.parse((await once(ws,'message',{signal:AbortSignal.timeout(3000)}))[0]);
const send=(ws,m)=>ws.send(JSON.stringify(m));
const secret=()=>crypto.randomBytes(32).toString('hex');
const frame={type:'state',revision:1,clips:[{id:3}],slide:3,step:'8b'};

test('phone port is not a file server or a presenter endpoint',async t=>{
    const app=await start({stagePort:0,phonePort:0});
    t.after(()=>app.close());
    for(const name of ['x2-ultra-presentation/index.html','relay.cjs','media/real.jpg','../package.json','stage','stills/%2e%2e%2fstage.cjs']){
        const res=await fetch(app.phoneURL+'/'+name);assert.equal(res.status,404,name);
    }
    assert.equal((await fetch(app.phoneURL+'/stills/slide-1-step-1.jpg')).status,403);
    for(const ws of [open(app.phoneURL,'stage'),open(app.stageURL,'stage',app.phoneURL),
        open(app.stageURL,'phone'),open(app.phoneURL,'phone',app.stageURL)]){
        ws.on('error',()=>{});
        ws.on('unexpected-response',(_,res)=>{assert.equal(res.statusCode,403);ws.terminate()});
        ws.on('open',()=>assert.fail('Upgrade must be refused'));
    }
    await new Promise(r=>setTimeout(r,120));
});

test('unclaimed QR expires automatically',async t=>{
    const app=await start({stagePort:0,phonePort:0,inviteMs:180});
    t.after(()=>app.close());
    const host=open(app.stageURL,'stage');
    const closed=once(host,'close');
    assert.equal((await message(host)).type,'invite');
    const [code,reason]=await closed;
    assert.equal(code,4001);assert.equal(String(reason),'expired');
});

test('commands and reconnects stay inside the original, unexpired session',async t=>{
    const app=await start({stagePort:0,phonePort:0});
    t.after(()=>app.close());
    const browser=await launch();
    t.after(()=>browser.close());
    const tab=await browser.newPage();
    const host=open(app.stageURL,'stage');
    const invite=await message(host);
    await tab.setContent('<img src="'+invite.qr+'">');
    const qr=PNG.sync.read(await tab.locator('img').screenshot());
    const link=new URL(decode(new Uint8ClampedArray(qr.data),qr.width,qr.height).data);
    const ticket=link.hash.slice(1), key=secret();
    const other=open(app.stageURL,'stage');await message(other);
    send(other,{...frame,step:'8c'});
    const leaked=[];
    other.on('message',m=>leaked.push(m.toString()));
    send(host,frame);
    const phone=open(app.phoneURL,'phone');await once(phone,'open');
    const connected=message(host);
    send(phone,{type:'join',ticket,secret:key});
    assert.deepEqual(await message(phone),frame);
    assert.equal((await connected).type,'connected');
    const second=open(app.phoneURL,'phone');await once(second,'open');
    send(second,{type:'join',ticket,secret:secret()});
    assert.equal((await once(second,'close'))[0],4001);
    const fromPhone=message(host);
    send(phone,{type:'control',action:'next',revision:0});
    assert.deepEqual(await message(phone),frame);
    send(phone,{type:'control',action:'open',revision:1,clip:8});
    assert.deepEqual(await message(phone),frame);
    send(phone,{type:'control',action:'arbitrary',revision:1});
    send(phone,{type:'control',action:'open',clip:3,revision:1,url:'/not-allowed'});
    assert.deepEqual(await fromPhone,{type:'control',action:'open',clip:3,revision:1});
    const disconnected=message(host);phone.close();await disconnected;
    const current={...frame,step:'8d',revision:2};
    send(host,current);
    const next=open(app.phoneURL,'phone');await once(next,'open');
    send(next,{type:'join',secret:key});
    assert.deepEqual(await message(next),current);
    assert.equal((await fetch(app.phoneURL+'/stills/slide-3-step-8d.jpg',{headers:{Authorization:'Bearer '+key}})).status,200);
    const closed=once(next,'close');host.close();await closed;
    assert.equal((await fetch(app.phoneURL+'/stills/slide-3-step-8d.jpg',{headers:{Authorization:'Bearer '+key}})).status,403);
    const old=open(app.phoneURL,'phone');await once(old,'open');
    send(old,{type:'join',secret:key});assert.equal((await once(old,'close'))[0],4001);
    assert.deepEqual(leaked,[]);
});
