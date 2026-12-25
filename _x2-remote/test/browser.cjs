const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path');
const executablePath=[process.env.BRAVE_PATH, ...[process.env.ProgramFiles, process.env.LOCALAPPDATA].map(d=>
    path.join(d||'', 'BraveSoftware','Brave-Browser','Application','brave.exe')),
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser','/usr/bin/brave-browser'].find(p=>p&&fs.existsSync(p));
module.exports=async function browser() {
    if (!executablePath) throw Error('Set BRAVE_PATH to your Brave executable.');
    return chromium.launch({executablePath, headless:true, args:['--disable-background-networking','--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
};
