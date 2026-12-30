// Keep complete files in this tab. The browser can discard ordinary video buffers
// between slides, and preloading all the video elements would start many decoders.
function x2Warmup(videos,curves,sync) {
    'use strict';
    const panel=document.getElementById('pair'), button=document.getElementById('warmAction');
    const status=document.getElementById('warmStatus'), info=document.getElementById('warmInfo');
    const progress=document.getElementById('warmProgress');
    const path=file=>file.includes('/')?file:'media/'+file+'.mp4';
    const files=new Set(videos.map(v=>v.dataset.src)), saved=new Map();
    let controller;

    async function pictures(signal){
        await Promise.all(Array.from(document.querySelectorAll('#show img'),img=>{
            if(img.complete&&!img.naturalWidth)img.src=img.src;
            return img.decode();
        }));
        await document.fonts.ready;
        // Edge and Chrome can request the tab icon again on every cue URL change.
        const icon=document.querySelector('link[rel="icon"]');
        if(icon&&!icon.href.startsWith('blob:')){
            try{
                const response=await fetch(icon.href,{signal});
                if(response.ok)icon.href=URL.createObjectURL(await response.blob());
            }catch{ /* A missing tab icon doesn't affect playback. */ }
        }
    }
    const pending=new Set([curves.warm,pictures]);
    for(const file of files){
        pending.add(async signal=>{
            const response=await fetch(path(file),{signal,priority:'low'});
            if(!response.ok)throw Error('Video unavailable');
            const blob=await response.blob();
            if(!blob.size||!blob.type.startsWith('video/'))throw Error('Invalid video');
            // A cached range may contain the entire file. Never pin a fragment.
            if(response.status===206&&response.headers.get('Content-Range')!=='bytes 0-'+(blob.size-1)+'/'+blob.size)
                throw Error('Incomplete video');
            // Each URL stays available to every copy of the clip until tab unload.
            if(!signal.aborted)saved.set(file,URL.createObjectURL(blob));
        });
    }
    progress.max=pending.size;
    function update(state,title,action){
        panel.dataset.warm=state;
        status.textContent=title;
        button.textContent=action;
        button.hidden=!action;
        progress.hidden=state==='ready';
        progress.value=progress.max-pending.size;
        info.textContent=state==='ready'?'Keep this tab open. YouTube needs internet.':
            progress.value+' of '+progress.max+' loaded';
    }
    button.onclick=async()=>{
        if(controller){
            controller.abort();
            controller=null;
            update('stopped','Warm-up stopped','Resume');
            return;
        }
        controller=new AbortController();
        const {signal}=controller, queue=[...pending];
        update('loading','Warming up…','Stop');
        async function worker(){
            while(!signal.aborted&&queue.length){
                const load=queue.shift();
                try{await load(signal)}catch{
                    if(!navigator.onLine)return;
                    continue;
                }
                if(signal.aborted)return;
                pending.delete(load);
                progress.value=progress.max-pending.size;
                info.textContent=progress.value+' of '+progress.max+' loaded';
            }
        }
        // Leave bandwidth for the opening clip, pairing and the phone previews.
        await Promise.all([worker(),worker(),worker()]);
        if(signal.aborted)return;
        controller=null;
        if(pending.size)update('partial','Warm-up incomplete','Retry');
        else{
            update('ready','Videos and graphs ready','');
            panel.dispatchEvent(new Event('warmready'));
        }
        if(panel.open)sync();
    };
    return file=>saved.get(file)||path(file);
}
