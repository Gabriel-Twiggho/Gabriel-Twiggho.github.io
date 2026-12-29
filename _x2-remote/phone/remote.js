(() => {
'use strict';
const $=id=>document.getElementById(id);
const store='x2-controller';
const code=location.hash.slice(1);
if(code)history.replaceState(null,'',location.pathname);
let auth,ws,state,ready=false,busy=false,lastSeen,retry,heartbeat,ack,attempt=0,ended=false;
function save(){
    try {
        if(auth)sessionStorage.setItem(store,JSON.stringify(auth));
        else sessionStorage.removeItem(store);
    } catch {} // A tab without storage can still pair for its lifetime.
}
const pairing=/^(?:([a-f0-9]{64})\.)?([\w-]{32})$/.exec(code);
if(pairing){
    const [,room,ticket]=pairing;
    const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
    auth={room,ticket,secret};
    save();
}else if(!code){
    try {auth=JSON.parse(sessionStorage.getItem(store))} catch {}
}
function controls(){
    for(const b of document.querySelectorAll('button')){
        const action=b.dataset.action;
        const disabled=!ready||!state||
            (action==='open'?state.focus===Number(b.dataset.clip):
            action==='return'?!state.focus&&!state.chart:!state[action]);
        b.disabled=disabled||busy;
        b.toggleAttribute('data-busy',busy&&!disabled);
    }
}
function status(mode,label){
    ready=mode==='ready';
    document.body.dataset.status=mode;
    $('status').textContent=label;
    controls();
}
function finish(){
    ended=true;auth=null;save();
    clearTimeout(retry);clearInterval(heartbeat);clearTimeout(ack);
    status('ended',state?'Session ended':'Not paired');
    $('current').hidden=$('frame').hidden=$('label').hidden=true;
    $('caption').textContent='Press Q on the laptop, then scan the new code with your camera.';
    $('preview').hidden=true;$('paused').hidden=true;
    $('choices').hidden=true;$('return').hidden=true;
    $('clips').replaceChildren();
    for(const url of images.values())URL.revokeObjectURL(url);
    images.clear();
}
const images=new Map(), pending=new Map();
function image(el,key){
    if(el.dataset.key===key&&!el.hidden)return;
    el.dataset.key=key;
    function display(url){
        if(el.dataset.key===key&&!ended){el.src=url;el.hidden=false}
    }
    if(images.has(key)){display(images.get(key));return;}
    el.hidden=true;
    if(!pending.has(key)){
        const headers={Authorization:'Bearer '+auth.secret};
        if(auth.room)headers['X-X2-Room']=auth.room;
        pending.set(key,fetch('/stills/'+key+'.jpg',{headers})
            .then(r=>{if(!r.ok)throw Error('Still unavailable');return r.blob()})
            .then(blob=>{
                if(ended)return;
                const url=URL.createObjectURL(blob);
                images.set(key,url);
                return url;
            }).finally(()=>pending.delete(key)));
    }
    pending.get(key).then(display).catch(()=>{if(el.dataset.key===key)delete el.dataset.key});
}
function position(el,slide,step){
    const slash=document.createElement('span');slash.textContent='/';
    el.replaceChildren('Slide '+slide,slash,'Step '+step);
}
function render(next){
    const different=!state||state.slide!==next.slide||state.step!==next.step||
        state.clips.length!==next.clips.length||next.clips.some((clip,i)=>clip.id!==state.clips[i].id);
    state=next;
    if(different)position($('position'),state.slide,state.step);
    $('current').hidden=false;
    $('paused').hidden=!state.paused;
    const returnLabel=state.chart||state.clips.length===1?'Return to slide':'Return to collage';
    $('return').hidden=!state.focus&&!state.chart;
    $('return').querySelector('span').textContent=returnLabel;

    const nextView=state.upcoming;
    $('frame').hidden=$('label').hidden=nextView===null;
    if(nextView===null){
        $('caption').textContent='End of presentation';
        $('preview').hidden=true;
        delete $('preview').dataset.key;
    }else if(nextView){
        $('label').textContent='Next';
        if(nextView.returning)$('caption').textContent=returnLabel;
        else position($('caption'),nextView.slide,nextView.step);
        image($('preview'),nextView.preview);
    }else{
        // Presenting tabs opened before this update only send a current still.
        $('label').textContent='On screen';
        $('caption').textContent=state.title;
        image($('preview'),state.preview);
    }
    $('heading').hidden=!state.clips.length;
    $('count').textContent=state.clips.length;
    $('notice').textContent=state.clips.length||state.back?'':'Press Next to start the presentation.';
    if(different){
        $('choices').scrollTop=0;
        $('clips').replaceChildren(...state.clips.map(clip=>{
            const b=document.createElement('button'), thumb=document.createElement('span');
            b.type='button';b.dataset.action='open';b.dataset.clip=clip.id;
            b.setAttribute('aria-label',clip.label);
            thumb.className='thumb';
            const img=new Image();img.alt='';img.hidden=true;thumb.appendChild(img);
            const label=document.createElement('span');
            label.textContent=clip.label.replace(/ · (Step [\d,]+|0.50 m\/s|Isaac Sim|Original test)$/,'')
                .replace(/^4,700 · /,'').replace(/ · (4,096 X2s|Commanded)$/,'');
            b.append(thumb,label);return b;
        }));
    }
    for(const b of $('clips').children){
        const id=Number(b.dataset.clip);
        b.setAttribute('aria-pressed',String(state.focus===id));
        image(b.querySelector('img'),state.clips.find(c=>c.id===id).image);
    }
    controls();
}
// A dropped connection is a request for the current screen, never a retry of a tap.
function disconnect(wait=true){
    clearTimeout(retry);clearInterval(heartbeat);clearTimeout(ack);
    const prev=ws;ws=null;prev?.close();
    if(ended)return;
    busy=false;
    status('offline',navigator.onLine?'Reconnecting…':'Offline');
    if(wait&&navigator.onLine&&!document.hidden){
        retry=setTimeout(connect,Math.min(5000,400*2**attempt++));
    }
}
function connect(){
    if(!auth||ended||ws||document.hidden)return;
    clearTimeout(retry);
    if(!navigator.onLine){disconnect(false);return}
    status('offline',state?'Reconnecting…':'Connecting…');
    const route=auth.room?'/phone/'+auth.room:'/phone';
    const socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+route);
    ws=socket;lastSeen=Date.now();
    socket.onopen=()=>{if(ws===socket)socket.send(JSON.stringify({type:'join',...auth}))};
    socket.onclose=e=>{
        if(ws!==socket)return;
        ws=null;
        if(e.code===4001)finish();else disconnect();
    };
    socket.onmessage=e=>{
        if(ws!==socket)return;
        lastSeen=Date.now();
        const msg=JSON.parse(e.data);
        if(msg.type!=='state')return;
        if(auth.ticket){delete auth.ticket;save()}
        attempt=0;busy=false;clearTimeout(ack);
        render(msg);
        status('ready','Connected');
    };
    heartbeat=setInterval(()=>{
        if(Date.now()-lastSeen>10500){disconnect();return}
        if(ws?.readyState===WebSocket.OPEN)ws.send('{"type":"ping"}');
    },3500);
}
document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled||!ready||busy||ws?.readyState!==WebSocket.OPEN)return;
    ws.send(JSON.stringify({type:'control',revision:state.revision,action:b.dataset.action,
        clip:b.dataset.clip?Number(b.dataset.clip):undefined}));
    busy=true;controls();
    ack=setTimeout(()=>disconnect(),4500);
});
window.addEventListener('offline',()=>disconnect(false));
window.addEventListener('online',connect);
window.addEventListener('pagehide',()=>disconnect(false));
window.addEventListener('pageshow',connect);
document.addEventListener('visibilitychange',()=>document.hidden?disconnect(false):connect());
if(!auth?.secret)finish();else connect();
})();
