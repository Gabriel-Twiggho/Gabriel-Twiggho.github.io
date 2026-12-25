// Rebuild actual cue stills after editing the slides. The phone never streams the deck.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const stage=require('../stage.cjs'), launch=require('./browser.cjs');
const out=path.resolve(__dirname,'..','stills');
async function capture(){
    const server=http.createServer(stage);
    const browser=await launch();
    try{
        await new Promise(res=>server.listen(0,'127.0.0.1',res));
        const base='http://127.0.0.1:'+server.address().port+'/x2-ultra-presentation/';
        fs.mkdirSync(out,{recursive:true});
        const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:.5,reducedMotion:'reduce'});
        p.setDefaultTimeout(10000);
        const errors=[];
        p.on('pageerror',err=>errors.push(err.message));
        p.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
        await p.route('**/*',r=>r.request().url().startsWith(new URL(base).origin+'/')?r.continue():r.abort());
        await p.goto(base+'notes.html');
        const hashes=await p.locator('article b a').evaluateAll(links=>links.map(a=>a.hash));
        const made=new Set();
        await p.goto(base);await p.mouse.move(0,0);await p.evaluate(()=>document.fonts.ready);
        for(const hash of hashes){
            await p.goto(base+hash);
            await p.waitForFunction(h=>location.hash===h&&document.title.startsWith('Slide '+h.split('-')[1]+' · Step '+h.split('-')[3]+' ·'),hash);
            const key=hash.slice(1);
            await p.waitForFunction(()=>Array.from(document.querySelectorAll('.current .plane.on video:not(.frontal),.current>video[src],.current .net-stage video[src],.current .plane.on img')).every(e=>e.tagName==='IMG'?e.naturalWidth>0:e.readyState>=2));
            await p.evaluate(async()=>{
                const vs=Array.from(document.querySelectorAll('.current video[src]')).filter(v=>!v.closest('.plane')||v.closest('.plane.on')&&!v.classList.contains('frontal'));
                await Promise.all(vs.map(async v=>{
                    if(v.readyState<2)await new Promise(res=>{v.addEventListener('loadeddata',res,{once:true});setTimeout(res,2000)});
                    if(!v.duration)return;
                    v.currentTime=Math.min(1.23,.38*v.duration);
                    if(v.seeking)await new Promise(res=>{v.addEventListener('seeked',res,{once:true});setTimeout(res,1500)});
                }));
                await document.fonts.ready;
                await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>{try{a.finish()}catch{}}));
                await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            });
            const shots=await p.evaluate(done=>{
                const section=document.querySelector('section.current');
                const result={};
                [...section.querySelectorAll('.plane')].forEach((b,index)=>{
                    const id=section.id+'-'+(index+1);
                    if(!b.classList.contains('on')||done.includes(id))return;
                    const source=b.querySelector('video,img,canvas');
                    const w=source.videoWidth||source.naturalWidth||source.width,h=source.videoHeight||source.naturalHeight||source.height;
                    if(!w||!h)throw Error('Missing frame '+id);
                    const canvas=document.createElement('canvas');canvas.width=Math.round(400*Math.min(1,w/h));canvas.height=Math.round(canvas.width*h/w);
                    const ctx=canvas.getContext('2d');ctx.fillStyle='#0a111a';ctx.fillRect(0,0,canvas.width,canvas.height);
                    ctx.drawImage(source,0,0,canvas.width,canvas.height);
                    result[id]=canvas.toDataURL('image/jpeg',.78).split(',')[1];
                });
                return result;
            },[...made]);
            for(const [id,data] of Object.entries(shots)){fs.writeFileSync(path.join(out,id+'.jpg'),Buffer.from(data,'base64'));made.add(id)}
            const shot=async name=>p.screenshot({path:path.join(out,name+'.jpg'),type:'jpeg',quality:81});
            await shot(key);
            if(hash==='#slide-6-step-1'){await p.keyboard.press('c');await p.waitForTimeout(90);await shot('chart');await p.keyboard.press('c')}
            if(hash==='#slide-9-step-10'){
                for(let n=1;n<=10;n++){
                    await p.goto(base+'#slide-9-step-11/clip-'+n);
                    await p.waitForFunction(()=>document.querySelector('section.current .plane.large video.frontal')?.readyState>=2);
                    await p.waitForTimeout(90);await shot('front-'+n);
                }
            }
            if(key.endsWith('-1'))console.log(key,'OK');
        }
        if(errors.length)throw Error(errors.join('\n'));
        console.log(hashes.length,'cues and',made.size,'selectable planes captured.');
    }finally{await browser.close();server.close()}
}
capture().catch(e=>{console.error(e);process.exitCode=1});
