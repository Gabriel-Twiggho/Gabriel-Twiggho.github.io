const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {start}=require('./relay.cjs');

function tunnel(phoneURL){
    const local=path.join(__dirname,'.tools',process.platform==='win32'?'cloudflared.exe':'cloudflared');
    const exe=fs.existsSync(local)?local:'cloudflared';
    const child=spawn(exe,['tunnel','--no-autoupdate','--protocol','http2','--url',phoneURL],
        {windowsHide:true,stdio:['ignore','pipe','pipe']});
    const ready=new Promise((resolve,reject)=>{
        let buffer='';
        const fail=()=>reject(Error('Could not start a temporary phone relay. Check cloudflared and your internet access.'));
        const timeout=setTimeout(()=>{child.kill();fail()},35000);
        child.once('error',()=>{clearTimeout(timeout);fail()});
        child.once('exit',()=>{clearTimeout(timeout);fail()});
        const read=chunk=>{
            buffer=(buffer+chunk).slice(-4096);
            const address=buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/);
            if(address){clearTimeout(timeout);resolve(address[0])}
        };
        child.stderr.on('data',read);child.stdout.on('data',read);
    });
    return {child,ready};
}
// Quick Tunnel prints a name before the first edge has necessarily connected.
// Probe the empty phone shell only. No pairing link is created during startup.
async function waitForPhone(origin){
    for(let i=0;i<10;i++){
        try{
            const page=await fetch(origin,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(2000)});
            if(page.ok)return true;
        }catch{}
        await new Promise(resolve=>setTimeout(resolve,900));
    }
    return false;
}
function openBrave(address){
    const brave=[process.env.BRAVE_PATH, ...[process.env.ProgramFiles, process.env.LOCALAPPDATA].map(d=>
        path.join(d||'','BraveSoftware','Brave-Browser','Application','brave.exe'))].find(f=>f&&fs.existsSync(f));
    if(!brave)return;
    const window=spawn(brave,['--new-window',address],{stdio:'ignore',detached:true});
    window.once('error',()=>console.warn('Open the link above in Brave.'));
    window.unref();
}
async function main(){
    const app=await start();
    let tunnelProcess,stopping=false;
    const stop=()=>{stopping=true;app.close();tunnelProcess?.kill()};
    process.once('SIGINT',stop);process.once('SIGTERM',stop);
    try{
        if(process.argv.includes('--tunnel')){
            console.log('Connecting the phone relay only…');
            const service=tunnel(app.phoneURL);tunnelProcess=service.child;
            const origin=await service.ready;
            app.setOrigin(origin);
            tunnelProcess.once('exit',()=>{
                if(stopping)return;
                app.offline();
                console.error('Phone tunnel stopped. Keyboard and mouse still work.');
            });
            if(!await waitForPhone(origin))console.warn('The phone link is taking longer than usual. Wait a moment before scanning.');
        }else if(process.env.X2_PHONE_ORIGIN){
            app.setOrigin(process.env.X2_PHONE_ORIGIN);
        }else{
            console.log('Same-computer rehearsal only. Use npm run present for phone pairing.');
        }
    }catch(err){
        if(stopping)return;
        app.offline();
        console.error(err.message,'You can still present locally with the keyboard and mouse.');
    }
    if(stopping)return;
    const address=app.stageURL+'/x2-ultra-presentation/';
    console.log('Open '+address+' in Brave. Press Q to pair. Ctrl+C to stop.');
    if(process.argv.includes('--open'))openBrave(address);
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={tunnel,waitForPhone};
