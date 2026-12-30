// Rehearse with the real files. Once the panel reports ready, take the stage offline.
const assert=require('node:assert/strict');
const {PNG}=require('pngjs'),decode=require('jsqr');
const {start}=require('../relay.cjs'),launch=require('./browser.cjs');

async function main(){
    const service=await start();
    let browser;
    try{
        browser=await launch();
        const stage=await browser.newPage({viewport:{width:1440,height:810}});
        const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
        const root=service.stageURL+'/x2-ultra-presentation/';
        const errors=[],downloads=[];
        for(const page of [stage,phone])page.on('pageerror',e=>errors.push(e.message));
        stage.on('request',req=>{
            if(req.resourceType()==='fetch'&&req.url().endsWith('.mp4'))downloads.push(req.url());
        });
        const state=key=>stage.locator('#pair[data-warm="'+key+'"]').waitFor();
        const button=stage.locator('#warmAction'),welcome=stage.locator('#pairWelcome');
        const notes=await browser.newPage();
        await notes.goto(root+'notes.html');
        const links=await notes.locator('article b a').evaluateAll(els=>els.map(el=>el.href));
        await notes.close();
        await stage.goto(root);
        await stage.keyboard.press('q');
        await stage.waitForFunction(()=>document.querySelector('#pairQR').naturalWidth>0);
        const png=PNG.sync.read(await stage.locator('#pairQR').screenshot());
        const link=decode(new Uint8ClampedArray(png.data),png.width,png.height).data;
        assert.equal(downloads.length,0,'Q alone must not start the large download');
        const count=await stage.evaluate(()=>new Set([...document.querySelectorAll('video')].map(v=>v.dataset.src)).size);
        // Reject one substituted HTML response. Only that file should be retried.
        await stage.route('**/traffic-five.mp4',r=>r.fulfill({contentType:'text/html',body:'Unavailable'}),{times:1});
        await button.click();
        await state('partial');
        assert.equal(downloads.length,count);
        assert.equal(await button.textContent(),'Retry');
        await button.click();await state('ready');
        assert.equal(downloads.length,count+1);
        assert(downloads.at(-1).endsWith('traffic-five.mp4'));
        assert(await welcome.isHidden());
        await phone.goto(link);
        await phone.waitForSelector('body[data-status="ready"]');
        await welcome.waitFor();
        assert.equal(await welcome.textContent(),'Welcome, Gabriel');
        await welcome.waitFor({state:'hidden'});
        assert.equal(stage.url(),links[0]);
        await stage.keyboard.press('q');await stage.locator('#pairEnd').click();
        console.log('Opt-in,',count,'unique videos, retry, QR and one-time greeting passed.');

        const network=[];
        stage.on('request',req=>{if(req.url().startsWith(service.stageURL+'/'))network.push(req.url())});
        await stage.context().setOffline(true);
        await stage.waitForFunction(()=>!navigator.onLine);
        for(const url of links){
            await stage.goto(url,{waitUntil:'commit'});
            await stage.waitForFunction(hash=>location.hash===hash&&document.title.startsWith(hash.replace(/^#slide-(\d+)-step-/,'Slide $1 · Step ')+' ·'),new URL(url).hash);
            await stage.waitForFunction(()=>[...document.querySelectorAll('section.current video')].every(v=>
                v.paused||(v.src.startsWith('blob:')&&v.readyState>=2)));
            if(url.endsWith('slide-9-step-9')){
                const metric=await stage.locator('#traceLabel').textContent();
                await stage.waitForFunction(prev=>document.querySelector('#traceLabel').textContent!==prev,metric,{timeout:6000});
                await stage.keyboard.press('c');await stage.locator('#runDetail[open]').waitFor();
                const metrics=stage.locator('#traceMetrics button');
                assert(await metrics.count()>=10);
                for(const option of await metrics.all()){
                    await option.click();
                    assert(!/NaN|Infinity/.test(await stage.locator('#traceGraph .trace-line').getAttribute('d')));
                }
                await stage.keyboard.press('Escape');
                console.log('Offline auto-rotation and all',await metrics.count(),'expanded Control graphs passed.');
            }
            if(url.endsWith('slide-9-step-13')){
                await stage.goto(url+'/clip-6',{waitUntil:'commit'});
                await stage.waitForFunction(()=>document.querySelector('.current .large .frontal')?.currentTime>0);
                await stage.keyboard.press('Escape');
            }
        }
        assert.deepEqual(await stage.evaluate(()=>[...document.querySelectorAll('video')].filter(v=>v.error).map(v=>v.dataset.src)),[]);
        assert.deepEqual(network,[]);
        assert.deepEqual(errors,[]);
        console.log('Visited',links.length,'cues offline without requesting further presentation files. PASS.');
    }finally{
        await browser?.close();
        service.close();
    }
}
main().catch(e=>{console.error(e);process.exitCode=1});
