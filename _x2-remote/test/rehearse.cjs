// The phone has a separate cookie jar. It gets its URL only by reading the QR pixels.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {PNG}=require('pngjs'), decode=require('jsqr');
const {start}=require('../relay.cjs'),{tunnel,waitForPhone}=require('../server.cjs'),launch=require('./browser.cjs');
const out=path.join(__dirname,'..','.test-output');
fs.mkdirSync(out,{recursive:true});
const external=process.argv.includes('--tunnel');
const dev=process.argv.includes('--worker');
const preview=process.argv.includes('--preview');
const online=preview||process.argv.includes('--live');
async function main(){
    const service=online?null:await start();
    let browser,cloud;
    try{
        if(external){
            const c=tunnel(service.phoneURL);
            cloud=c.child;
            const origin=await c.ready;
            service.setOrigin(origin);
            console.log('Temporary HTTPS endpoint started for the phone only.');
            await waitForPhone(origin);
        }
        browser=await launch();
        const desktop=await browser.newContext({viewport:{width:1440,height:810}});
        const phone=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
        const a=await desktop.newPage(),b=await phone.newPage();
        const errors=[];
        for(const page of [a,b]){
            page.setDefaultTimeout(online?25000:12000);
            page.on('pageerror',e=>errors.push(e.message));
            page.on('console',msg=>{if(msg.type()==='error')console.log('browser:',msg.text().split('#')[0].slice(0,150))});
        }
        const root=(online?'https://gabriel-twiggho.github.io':service.stageURL)+'/x2-ultra-presentation/';
        const source=path.resolve(__dirname,'../../x2-ultra-presentation');
        if(preview){
            // Exercise the candidate client with the real portfolio origin and production relay.
            for(const name of ['','film.css','pair.css','talk.js','pair.js','qr-code.js','training.js','warmup.js'])await a.route(url=>url.origin+url.pathname===root+name,r=>r.fulfill({
                path:path.join(source,name||'index.html')
            }));
        }else if(dev){
            const client=fs.readFileSync(path.join(source,'pair.js'),'utf8')
                .replace(/const local=.*?;/,'const local=false;')
                .replace(/const relay=.*?;/,"const relay='http://127.0.0.1:8787';");
            await a.route(root+'pair.js*',r=>r.fulfill({body:client,contentType:'text/javascript'}));
        }
        const sockets=[];
        a.on('websocket',ws=>sockets.push(new URL(ws.url()).pathname));
        const slide=root+'#slide-3-step-';
        const shot=async name=>b.screenshot({path:path.join(out,name+'.png')});
        const ready=async()=>b.locator('body[data-status="ready"]').waitFor();
        const sync=async step=>{
            await a.waitForURL(slide+step);
            await b.getByRole('heading',{name:new RegExp('Step '+step+'$')}).waitFor();
            await ready();
        };
        const tap=async key=>b.locator('#'+key).tap();
        const clipOrder=()=>b.locator('#clips button').evaluateAll(btns=>btns.map(el=>Number(el.dataset.clip)));
        const waitPictures=()=>b.waitForFunction(()=>[...document.images].every(img=>
            img.closest('#frame[hidden]')||(!img.hidden&&img.naturalWidth>0)));
        const expectNext=async key=>{
            await b.waitForFunction(k=>{
                const img=document.getElementById('preview');
                return k ? img.dataset.key===k&&!img.hidden&&img.naturalWidth>0 :
                    document.getElementById('frame').hidden&&document.getElementById('next').disabled;
            },key);
            if(!key)assert.equal(await b.locator('#caption').textContent(),'End of presentation');
        };
        const qrLink=async()=>{
            await a.keyboard.press('q');
            await a.locator('#pairQR').waitFor({state:'visible'});
            await a.waitForFunction(()=>document.querySelector('#pairQR').naturalWidth>0);
            const q=PNG.sync.read(await a.locator('#pairQR').screenshot());
            const code=decode(new Uint8ClampedArray(q.data),q.width,q.height);
            assert(code,'Could not scan the displayed QR code');
            return code.data;
        };
        await a.goto(slide+'6',{waitUntil:'domcontentloaded'});
        await a.waitForSelector('#show[data-slide="3"]');
        assert(!await a.locator('#pair').isVisible());
        await a.keyboard.press('f');
        await a.waitForFunction(()=>document.fullscreenElement!==null);
        assert.deepEqual(sockets,[],'no relay before Q');
        const link=await qrLink();
        assert.deepEqual(sockets,['/stage']);
        assert.equal(link.startsWith('https://'),external||online);
        assert.equal(new URL(link).hash.length,online||dev?98:33);
        await b.goto(link,{waitUntil:'domcontentloaded'});
        await ready();await sync(6);await waitPictures();await expectNext('slide-3-step-7');
        assert.deepEqual(await clipOrder(),[1,5,3,8,6,7,4]);
        assert.equal(new URL(b.url()).hash,'');
        assert(!await a.locator('#pairQR').isVisible());
        if(await a.locator('#pair').isVisible())await a.keyboard.press('Escape');
        assert(!await a.locator('#pair').isVisible());
        assert(await a.evaluate(()=>!!document.fullscreenElement));
        console.log('Scanned QR, paired in a separate mobile browser, fullscreen preserved.');
        const outsider=await browser.newPage();
        await outsider.goto(link);
        await outsider.getByText('Not paired',{exact:true}).waitFor({timeout:7500});
        await outsider.close();
        await ready();
        await tap('next');await sync(7);await waitPictures();await shot('reward');
        await tap('next');await sync(8);
        assert.deepEqual(await clipOrder(),[2,5,3,1,8,6,7,4]);
        await b.locator('#clips button').first().tap();await a.waitForURL(slide+'8/clip-2');
        await tap('return');await sync(8);
        await tap('next');await sync('8a');
        await tap('next');await sync('8b');await waitPictures();await shot('slip');
        assert.equal(await b.locator('[data-clip="10"]').count(),0);
        // One of the other experiments, rather than the already featured trial.
        const collage=[9,5,3,2,8,6,7,4];
        assert.deepEqual(await clipOrder(),collage);
        const other=b.locator('#clips button').nth(2);
        await other.tap();await a.waitForURL(slide+'8b/clip-3');
        await b.locator('#return').waitFor();await waitPictures();await expectNext('slide-3-step-8b');
        assert.deepEqual(await clipOrder(),collage);
        assert.equal(await b.locator('#caption').textContent(),'Return to collage');
        await shot('focused');
        await tap('return');await sync('8b');await b.locator('#return').waitFor({state:'hidden'});
        await expectNext('slide-3-step-8c');
        await tap('next');await sync('8c');
        await tap('next');await sync('8d');
        const foot=b.getByRole('button',{name:'Foot slip penalty',exact:true});
        await foot.tap();await a.waitForURL(slide+'8d/clip-9');
        await tap('return');await sync('8d');await tap('back');await sync('8c');
        await a.keyboard.press('ArrowLeft');await sync('8b');
        await b.reload();await sync('8b');await waitPictures();
        console.log('Single use, reward reveals, two clips, return, back, keyboard sync and reload passed.');
        // The background clips drift, so a fixed coordinate can become a video.
        const empty=async()=>{
            const point=await a.evaluate(()=>{
                function clear(x,y){
                    const el=document.elementFromPoint(x,y);
                    return el?.closest('#show')&&!el.closest('button,label,a,input,select,textarea');
                }
                for(let y=40;y<innerHeight-32;y+=48){
                    for(let x=40;x<innerWidth-32;x+=48){
                        if([0,-26,26].every(dx=>[0,-26,26].every(dy=>clear(x+dx,y+dy))))return {x,y};
                    }
                }
            });
            assert(point,'No empty space on stage for the mouse fallback');
            await a.mouse.click(point.x,point.y);
        };
        const back=()=>a.mouse.click(720,400,{button:'right'});
        await empty();await sync('8c');
        await a.waitForTimeout(1100);
        await a.locator('.current .hero .lens').click();
        await b.locator('#return').waitFor();
        assert(a.url().endsWith('8c/clip-9'));
        await back();await sync('8c');await b.locator('#return').waitFor({state:'hidden'});
        await back();await sync('8b');
        await phone.setOffline(true);
        await b.waitForSelector('body[data-status="offline"]');
        assert(await b.locator('#next').isDisabled());
        await empty();await a.waitForURL(slide+'8c');
        await phone.setOffline(false);await sync('8c');await waitPictures();await expectNext('slide-3-step-8d');
        await b.waitForTimeout(500);
        assert.equal(a.url(),slide+'8c');
        await tap('next');await sync('8d');await waitPictures();
        for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024]]){
            await b.setViewportSize({width,height});await b.waitForTimeout(120);
            assert(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#next').getBoundingClientRect().bottom<=innerHeight+1),'controls clipped at '+width);
            await shot('remote-'+width);
        }
        await b.setViewportSize({width:390,height:844});
        if(!online&&!external&&!dev){
            await a.setViewportSize({width:768,height:1024});
            await b.locator('#clips button:nth-child(2)[data-clip="3"]').waitFor();
            assert.deepEqual(await clipOrder(),[10,3,4,9,5,6,7,8]);
            await a.setViewportSize({width:1440,height:810});
            await b.locator('#clips button:nth-child(2)[data-clip="5"]').waitFor();
            assert.deepEqual(await clipOrder(),[10,5,3,9,8,6,7,4]);
        }
        await a.goto(root+'#slide-9-step-5a');await b.getByText('Step 5a',{exact:false}).first().waitFor();await waitPictures();await shot('landing');
        await a.goto(root+'#slide-9-step-11');await b.getByRole('heading',{name:/Step 11/}).waitFor();await waitPictures();
        await b.locator('[data-clip="6"]').tap();
        await a.waitForURL(root+'#slide-9-step-11/clip-6');
        await b.locator('#return').waitFor();await waitPictures();await tap('return');
        await a.waitForURL(root+'#slide-9-step-11');
        console.log('Mouse, reconnect without advance, portrait/landscape, deep links and timeline passed.');
        await a.goto(root+'#slide-1-step-1');await b.getByRole('heading',{name:/Slide 1.*Step 1$/}).waitFor();
        await expectNext('slide-1-step-2');
        await b.getByRole('button',{name:'Physical X2',exact:true}).tap();
        await a.waitForURL(root+'#slide-1-step-1/clip-1');
        await expectNext('slide-1-step-1');await tap('return');await expectNext('slide-1-step-2');
        await tap('next');await a.waitForURL(root+'#slide-1-step-2');await expectNext('slide-1-step-3');
        await tap('next');await a.waitForURL(root+'#slide-1-step-3');await expectNext('slide-2-step-1');
        const lab=root+'#slide-5-step-';
        await a.goto(lab+'2');await expectNext('slide-5-step-3');
        await tap('next');
        const times=[];
        for(const step of [3,4,5,6]){
            await a.waitForURL(lab+step);
            times.push(Date.now());
            await b.getByRole('heading',{name:new RegExp('Slide 5.*Step '+step+'$')}).waitFor();
        }
        const holds=times.slice(1).map((t,i)=>t-times[i]);
        for(const [i,ms] of [4000,3000,3000].entries())assert(Math.abs(holds[i]-ms)<500,holds);
        await a.waitForTimeout(3300);
        assert.equal(a.url(),lab+'6');
        await expectNext('slide-6-step-1');
        console.log('One phone tap on 5.2, holds (ms)',holds,'and stop at 5.6 passed.');
        await a.goto(root+'#slide-9-step-17');await expectNext(null);await shot('end');
        await tap('back');await a.waitForURL(root+'#slide-9-step-16');await expectNext('slide-9-step-17');
        console.log('Opening walk, preview across slide boundaries and final cue passed.');
        if(!external&&!online){
            const notes=await desktop.newPage();
            await notes.goto(root+'notes.html');
            const links=await notes.locator('article b a').evaluateAll(els=>els.map(el=>el.href));
            await notes.close();
            await a.bringToFront();
            // Don't make the third-party penguin player a condition of this offline test.
            await a.context().setOffline(false);
            await a.route('https://**',r=>r.abort());
            for(const [i,url] of links.entries()){
                await a.goto(url,{waitUntil:'commit'});
                const hash=url.split('#')[1];
                const id=hash.replace(/^slide-(\d+)-step-/,'Slide $1/Step ');
                await b.waitForFunction(id=>document.querySelector('#position').textContent===id,id);
                await waitPictures();
                await expectNext(links[i+1]?.split('#')[1]||null);
                const live=await a.locator('section.current .plane').evaluateAll(planes=>
                    planes.map((p,i)=>({id:i+1,hero:p.matches('.hero'),on:p.matches('.on')})).filter(p=>p.on));
                const order=await clipOrder(),hero=live.find(p=>p.hero);
                if(hero)assert.equal(order[0],hero.id,hash);
                assert.deepEqual([...order].sort((a,b)=>a-b),live.map(p=>p.id),hash);
                if(hash==='slide-9-step-9')assert.deepEqual(order,[5,6,3,8,7,1,2,4]);
                if(hash==='slide-1-step-1')await shot('opening');
                if(hash==='slide-6-step-1'){
                    await a.keyboard.press('c');await b.locator('#return').waitFor();await waitPictures();
                    await expectNext('slide-6-step-2');
                    await tap('return');await b.locator('#return').waitFor({state:'hidden'});
                }
            }
            console.log('Synced all',links.length,'steps, next previews, actual selectable clips and the training graph.');
        }
        await a.goto(slide+'8b');await sync('8b');
        await phone.setOffline(true);
        await b.waitForSelector('body[data-status="offline"]');
        for(const s of ['8c','8d',9,10,11]){await empty();await a.waitForURL(slide+s)}
        await back();await a.waitForURL(slide+'10');
        await phone.setOffline(false);await sync(10);
        await a.keyboard.press('q');await a.locator('#pairEnd').click();
        await b.waitForSelector('body[data-status="ended"]');
        await empty();await a.waitForURL(slide+'11');
        await a.keyboard.press('ArrowRight');await a.waitForURL(root+'#slide-4-step-1');
        if(!external&&!online&&!dev){
            service.offline();
            await a.keyboard.press('q');
            await a.getByText('Relay unavailable',{exact:true}).waitFor();
            await a.keyboard.press('q');
            await a.goto(slide+'6');
            await a.keyboard.press('ArrowRight');await a.waitForURL(slide+'7');
            await empty();await a.waitForURL(slide+'8');
            await back();await a.waitForURL(slide+'7');
            console.log('Keyboard and mouse work with the relay unavailable.');
        }
        assert.deepEqual(errors,[]);
        console.log('Finished Slide 3 by mouse with phone offline. Ended the session. PASS.');
    }catch(e){
        if(browser)for(const [i,ctx] of browser.contexts().entries()){
            try{const p=ctx.pages()[0];if(!p)continue;
                console.error('context',i,await p.evaluate(()=>[document.title,document.body?.innerText?.slice(0,185)]));
                if(i===1)await p.screenshot({path:path.join(out,'error.png'),timeout:1500});
            }catch{}
        }
        throw e;
    }finally{cloud?.kill();await browser?.close();service?.close()}
}
main().catch(e=>{console.error(String(e.stack).replace(/#(?:[a-f0-9]{64}\.)?[\w-]{32}\b/g,'#…'));process.exitCode=1});
