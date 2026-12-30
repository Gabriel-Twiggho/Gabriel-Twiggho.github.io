/* Cues are manual except for the calibration sequence started from Slide 5, Step 2.
   A take stays mounted, including its clock and focal point, throughout a move. */
(() => {
'use strict';
const $=(s,root=document)=>root.querySelector(s);
const many=(s,root=document)=>Array.from(root.querySelectorAll(s));
const show=$('#show'), motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion=motionQuery.matches;
const cues=[
    ['open','open','studio'],
    [...Array(4).fill('learning'), ...Array(4).fill('parallel')],
    Array(16).fill('pure'),
    [...Array(10).fill('imitation'),'groups','duet'],
    ['duet','duet','lab','lab','lab','lab'],
    ['gains','assist'],
    ['assist','assist','free'],
    ['pace','pace','velocities'],
    [...Array(9).fill('smooth'),'multiply',
        ...Array(7).fill('history'),'finale']
];
const seq=[],count={lab:1};
cues.forEach((list,index)=>list.forEach((id,position)=>{
    const step=count[id]||0;
    const slide=index+1;
    const number=x2CueNumber(slide,position);
    seq.push({slide,number,hash:'#slide-'+slide+'-step-'+number,id,step,node:document.getElementById(id)});
    count[id]=step+1;
}));
const jumps=n=>seq.findIndex(t=>t.slide===n);
const broadcast=window.BroadcastChannel ? new BroadcastChannel('x2-live-cues') : null;
let index=-1,current,age=0,t=0,prevTime=performance.now();
const labHolds={3:4,4:3,5:3}; // Slide 5 step number → seconds before the next cue
let labSecondsLeft=0;
let paused=reducedMotion,visible=!document.hidden,selected=null;
let chartOn=false;
const calm=()=>reducedMotion||paused||!visible;
const curves=x2RunCharts(showChart,calm);
let mx=0,my=0,dx=0,dy=0,lastMouse=0,holdPointer=false;
const clamp=(n,min=0,max=1)=>Math.max(min,Math.min(max,n));
const opening=$('#open'), orbit=$('#reel video');
const parade=makePenguinScene($('#history'));
const stageFields={};
function note() {
    if(current) broadcast?.postMessage({slide:current.slide,beat:current.id+'-'+current.step});
}
if(broadcast){
    // A portfolio tab may still be showing previews on the other display.
    const stage=performance.timeOrigin;
    const report=()=>broadcast.postMessage({stage,presenting:!document.hidden});
    broadcast.onmessage=e=>{
        if(e.data==='ready')note();
        if(e.data==='stage-status')report();
    };
    document.addEventListener('visibilitychange',report);
    window.addEventListener('pagehide',()=>broadcast.postMessage({stage,presenting:false}));
    window.addEventListener('pageshow',report);
    report();
}

const pageTitle=document.title;
function saveAddress(replace=false) {
    const view=(selected?'/clip-'+(selected.n+1):'')+(chartOn?'/chart':'');
    const hash=current.hash+view;
    document.title='Slide '+current.slide+' · Step '+current.number+' · '+pageTitle;
    phone?.sync();
    if(location.hash===hash)return;
    if(replace)history.replaceState(null,'',hash);
    else history.pushState(null,'',hash);
}
function restoreAddress() {
    let [hash,view,overlay]=location.hash.split('/');
    // Old Mimic links still work. A link explicitly requesting a later experiment
    // opens at its new outcome cue rather than revealing it during the question.
    if(hash==='#slide-3-step-12')hash='#slide-3-step-11';
    if(/^#slide-3-step-[67]$/.test(hash)&&view==='clip-2')hash='#slide-3-step-8';
    if(/^#slide-4-step-[45]$/.test(hash)&&view==='clip-5')hash='#slide-4-step-6';
    if(/^#slide-4-step-[456]$/.test(hash)&&['clip-6','clip-11'].includes(view)){
        hash='#slide-4-step-7';view=view==='clip-6'?'clip-3':'clip-2';
    }
    // Keep expanded clips addressable without putting a future result on stage.
    if(/^#slide-3-step-(?:[678]|8[abc])$/.test(hash)&&view==='clip-10')hash='#slide-3-step-8d';
    if(/^#slide-4-step-(?:[456]|6[abc])$/.test(hash)&&view==='clip-10')hash='#slide-4-step-6d';
    const smoothCue=seq.find(cue=>cue.id==='smooth'&&cue.hash===hash);
    if(smoothCue&&/^clip-[1-8]$/.test(view)){
        const requested=Number(view.slice(5))-1;
        if(!positions('smooth',smoothCue.step)[requested])hash='#slide-9-step-'+[1,3,5,6,6,6,6,8][requested];
    }
    if(view==='penguin' && hash.startsWith('#slide-9-')){
        hash=seq.find(s=>s.id==='history'&&s.step===6).hash;view='';
    }
    const to=Math.max(0,seq.findIndex(cue=>cue.hash===hash));
    if(to!==index)go(to);
    else{
        if(chartOn)showChart(false);
        if(selected)focusTake(null);
    }
    const clip=/^clip-([1-9]\d*)$/.exec(view);
    const plane=clip && fieldAt()?.planes[Number(clip[1])-1];
    if(plane?.enabled)focusTake(plane);
    if((view==='chart'||(selected&&overlay==='chart'))&&(current.id==='gains'||curves.available))showChart(true);
    saveAddress(true);
}

// Each media plane is specified by its centre and width as a proportion of the
// stage. Depth is independent of scale so a close-up can live behind small bodies.
function take(id,src,label,aspect,kind='') {
    const section=document.getElementById(id);
    if(!stageFields[id]) {
        const space=document.createElement('div');
        space.className='space';
        const text=document.createElement('div');
        text.className='caption';
        section.append(space,text);
        stageFields[id]={section,space,text,planes:[]};
    }
    const field=stageFields[id];
    const n=field.planes.length;
    const b=document.createElement('button');
    b.className='plane '+kind;
    b.setAttribute('aria-label',label);
    b.setAttribute('aria-expanded','false');
    b.style.aspectRatio=aspect;
    const lens=document.createElement('div');lens.className='lens';
    const screen=document.createElement('div');screen.className='screening';
    lens.appendChild(screen);
    let video;
    if(kind==='short'){
        // A frame from the same Short stays visible until the YouTube player is ready.
        const poster=new Image();
        poster.src='media/'+src+'.jpg';poster.alt=label;
        screen.appendChild(poster);
    } else if(kind==='paper'){
        const paper=document.createElement('img');
        paper.src='media/'+src+'.png';paper.alt=label;
        screen.appendChild(paper);
    } else if(src==='geometry'){
        screen.innerHTML='<canvas id="gait" width="1320" height="840" aria-label="Pendulum model and inverse kinematics"></canvas>';
    } else {
        video=document.createElement('video');
        video.dataset.src=src;
        video.defaultMuted=video.playsInline=video.loop=video.muted=true;
        video.setAttribute('aria-hidden','true');
        video.preload='none';
        screen.appendChild(video);
    }
    const mark=document.createElement('span');mark.className='mark';
    b.append(lens,mark);field.space.appendChild(b);
    const plane={b,lens,video,src,label,aspect,n,mark,field,enabled:false,depth:0,delay:0,
        offset:(id==='pure'||id==='imitation' && n>=3&&video)?((n*1.53)%3.92):0};
    field.planes.push(plane);
    b.addEventListener('click',()=>focusTake(selected===plane ? null : plane));
    return plane;
}
const fill=(id,items)=>items.map(([s,text,a=16/9,kind])=>take(id,s,text,a,kind));
fill('studio',[
    ['white-fingers','OmniHand · Isaac Sim'],['white-standing','X2 Ultra · Isaac Sim'],
    ['white-joints','Joint assembly · Isaac Sim'],['white-wrist','Wrist · Isaac Sim']
]);
fill('parallel',[['pure-5','First attempts · Step 0']]);
for(let i=0;i<24;i++){
    const mark=document.createElement('i');
    mark.style.setProperty('--beat',i);
    $('#parallel .ticks').appendChild(mark);
}
const failures=['Time on one foot · Step 27,000','Double the reward for time on one foot · Step 27,000','Target 0.15–0.50 m/s','Target 1.2–1.8 m/s','First attempts',
    'Staying upright','Hip and ankle posture','Matching the speed','Foot slip penalty','Double the slip penalty'];
const follows=['Copying a G1 walk','G1 · Stronger tracking','X2 · Scoring each limb','G1 · Example on the X2',
    'X2 · Recorded walk replay','X2 · Lighter arm tracking','X2 · Tighter arm tracking',
    'X2 · Early grouped run','Synthetic · Timed steps','Synthetic · Different starts'];
fill('pure',failures.map((title,i)=>[({8:'slip-light',9:'slip-strong'})[i]||'pure-'+(i+1),title]));
fill('imitation',[
    ['g1-study','G1 policy · MuJoCo',424/300,'source'],
    ['x2-study','Recorded X2 · Replay',424/300,'source'],
    ['geometry','A walk made with maths',1320/840,'source'],
    ...follows.map((title,i)=>[({5:'upper-light',6:'upper-strong'})[i]||'imitation-'+(i+1),title]),
    ['gait-paper','A Gait Driven Reinforcement Learning Framework for Humanoid Robots · Li et al.',1082/1400,'paper']
]);
fill('groups',[
    ['fld-paper','Related research · Separate arm and leg tracking rewards.',1082/1400,'paper'],
    ['imitation-8','Grouped tracking · Step 9,600'],
    ['imitation-3','Grouped tracking · Step 168,000']
]);
const liveLab=fill('lab',[
    ['recorded','Real X2 joint angles · Isaac Sim replay',748/384],
    ['supported','Left knee · Supported pelvis · Force drive',572/568],
    ['turn-wrist','Wrist sweep · Isaac Sim'],['thumb-first','Original thumb pose · Isaac Sim',960/674],
    ['thumb-now','Thumb flexion · Isaac Sim'],['../Pictures/x2/film/drives.mp4','Original and fitted drives · Same commands',1280/532],
    ['fit-side','Previous and fitted gains · Same commands',1280/530],
    ['../Pictures/x2/film/roll.mp4','Shoulder roll · 18.3°, 9.2°, 4.6°, 0.9°',1280/530]
]);
// Stable clip numbers let the presenter open a shot directly from the notes.
fill('multiply',[
    ['traffic-air','4,700 · Flyover · 4,096 X2s'],
    ['sun-headon','4,700 · Front · Fixed centre line'],
    ['sun-shoulder','4,700 · Arm swing'],
    ['sun-steps','4,700 · Footwork',16/9,'footwork'],
    ['traffic-five','4,700 · Five target speeds · 0.20–0.80 m/s',16/9,'five-lanes'],
    ['traffic-street','4,700 · Ground level · 4,096 X2s',16/9,'street'],
    ['traffic-cross','4,700 · 4,096 X2s · Four directions',16/9,'crossing'],
    ['sun-walk','4,700 · Full stride · 0.50 m/s',16/9,'full-stride']
]);

const realWalk=['lab-walk','Physical X2',864/896,'physical'];
const openingWalk=take('open',...realWalk);
const paired=fill('duet',[
    ['group-124800','Grouped imitation · Step 124,800',16/9,'trained'],
    realWalk
]);
fill('assist',[
    ['guided','Open hands · Checkpoint 199',16/9,'main-walk'],
    ['hands-room','Open hands · Training view',1060/596],
    ['hands-left','Open hands · Left of frame',446/376],
    ['hands-centre','Open hands · Centre of frame',470/390],
    ['hands-right','Open hands · Right of frame',494/436],
    ['hands-far','Open hands · Far group',426/412],
    ['hands-trio','Open hands · Middle group',660/408]
]);
const speeds=['0.20','0.35','0.50','0.65','0.80'];
fill('velocities',[
    ['speed-field','Variable-speed training · Mixed commands'],
    ...speeds.map((v,i)=>['speed-'+['020','035','050','065','080'][i],v+' m/s · Commanded']),
    ['trial-0','0.20 m/s · Original test',928/548],['trial-4','0.80 m/s · Original test',928/548]
]);
const changes=[
    'Smooth the joint targets','Steady the torso','Loosen the shoulder limits',
    'Reduce twisting','Swing the opposite arm','Aim for 20 cm between feet','Double the width penalty'
];
fill('smooth',[
    ['speed-050','Before smoothing · 0.50 m/s',16/9],
    ...changes.map((name,i)=>['smooth-'+(i+1),name+' · 0.50 m/s',748/384])
]);

const checkpoints=[100,200,300,700,1400,4700,10000,20000,24000,29999];
const stops=[5,1,4,5,7,9,9];
const formatter=new Intl.NumberFormat('en-US');
// Control saved after each update, beginning at zero. No prior training is counted.
const robotHours=n=>formatter.format(Math.round((n+1)*4096*24*(.005*4)/3600));
const films=fill('history',[
    ...checkpoints.map(n=>['control-'+n,'Checkpoint '+formatter.format(n)+' · 0.50 m/s']),
    ['penguin-short','Penguin Walks 30 Miles · Only One',9/16,'short']
]);
// Only run exports tied to the highlighted Control checkpoint can enter the wings.
const sideReels=new Map();
for(const n of [700,1400,4700,29999]){
    const row=document.createElement('div');
    row.className='wings';
    row.setAttribute('aria-hidden','true');
    for(const side of ['west','east']){
        const video=document.createElement('video');
        video.dataset.src=(n===4700?'traffic-':'')+side+'-'+n;
        video.defaultMuted=video.muted=video.loop=video.playsInline=true;
        video.preload='none';
        row.appendChild(video);
    }
    $('#history').prepend(row);
    sideReels.set(n,row);
}
function wingNumber(){
    if(current.id!=='history'||current.step<1||current.step>5)return;
    return checkpoints[selected?.n??stops[current.step]];
}
function matchReels(){
    const active=wingNumber();
    sideReels.forEach((row,n)=>row.classList.toggle('in-view',n===active));
}
const ticks=checkpoints.map((n,i)=>{
    const film=films[i];
    const front=film.video.cloneNode(false);
    front.className='frontal';
    front.dataset.src='front-'+n;
    front.defaultMuted=front.muted=front.loop=front.playsInline=true;
    film.video.after(front);
    film.front=front;
    film.b.setAttribute('aria-label','Open front view of '+film.label);
    const el=document.createElement('span');
    const label=document.createElement('label');
    film.b.id='control-'+n;
    label.htmlFor=film.b.id;
    label.textContent=formatter.format(n);
    const hours=document.createElement('small');
    hours.textContent=robotHours(n)+' h';
    label.appendChild(hours);
    el.appendChild(label);
    if(n===4700)el.className='chosen';
    $('#history .ruler').appendChild(el);return el;
});
function primary(id,step) {
    const round=exerciseAt(id,step);
    if(round)return round.pair[step>=round.start+2?1:0];
    if(id==='imitation')return step;
    if(id==='duet')return step<2?0:-1;
    if(id==='assist')return 0;
    if(id==='multiply')return 4;
    if(id==='history')return stops[step];
    if(id==='velocities')return 3;
    return -1;
}
function filmstrip(step,tall,r) {
    const active=stops[step],slots=[];
    if(step===0) {
        slots[active]=[50,42,widthOf(16/9,100,81),10];
    } else if(step===6) {
        // Crop only the empty wings. Both subjects now share a floor line.
        const size=tall?Math.min(79,34/r):Math.min(49,78/r);
        slots[active]=[tall?50:25,tall?20:43,size*16/9,12];
        slots[10]=[tall?50:75,tall?62:43,size*9/16,12];
    } else checkpoints.forEach((n,i)=>{
        slots[i]=i===active?[50,tall?28:34,widthOf(16/9,tall?97:70,tall?36:60),12]:
            tall?[12+(i%5)*19,52.5+Math.floor(i/5)*17.5,widthOf(16/9,17.9,8.35),4]:
            [6.8+i*9.6,71.8,widthOf(16/9,8.96,10.5),4];
    });
    return slots;
}

const muted=many('video');
const videoSource=x2Warmup(muted,curves,sync);
const shutters=$('#open .shutter');
const planeFor=new Map();
Object.values(stageFields).forEach(f=>f.planes.forEach(p=>{
    if(p.video)planeFor.set(p.video,p);
    if(p.front)planeFor.set(p.front,p);
}));
const fieldAt=()=>stageFields[current.id];
const labelAt=(p,s)=>{p.mark.textContent=s||'';};
const widthOf=(aspect,cap=94,h=84)=>Math.min(cap,h*aspect*innerHeight/innerWidth);

// Absolute horizontal planes, with a projected approach from different depths.
// No absolute clock changes their order. Changing cues moves the camera.
const busy=[
    [24,57,43,9],[89,27,39,6],[63,10,29,5],[86,86,43,7],[51,48,49,8],
    [6,10,30,4],[49,95,24,3],[2,89,41,5],[64,72,17,10],[31,16,17,12]
];
// A bridge changes the score while the previous outcome keeps playing.
// Only the next press starts the new pair of recordings.
const rounds={
    pure:[
        {start:6,card:'balance',bridge:'grip',pair:[0,1],edges:[2,3,4,5,6,7]},
        {start:10,card:'slip',pair:[8,9],edges:[2,3,4,5,6,7],previous:1}
    ],
    imitation:[
        {start:3,card:'copy',bridge:'relax',pair:[3,4],edges:[0,1,6,7,11,12]},
        {start:7,card:'arms',pair:[8,9],edges:[0,1,6,7,11,12],previous:4}
    ],
    smooth:[
        {start:0,card:'targets',pair:[0,1],edges:[]},
        // The first result doubles as the question for the next comparison.
        {start:2,card:'sway',bridge:'landing',pair:[1,2],edges:[],previous:0},
        {start:6,card:'touch',pair:[6,7],edges:[3,4,5,1,0],previous:2}
    ]
};
function exerciseAt(id,step){
    return rounds[id]?.find(round=>step>=round.start&&step<=round.start+(round.bridge?3:2));
}
function scoreWall(id,step,tall,r){
    const {start,pair:[before,after],edges,previous}=exerciseAt(id,step);
    const result=step>=start+2,slots=[];
    const ratio=stageFields[id].planes[result?after:before].aspect;
    // Leave a strip below the active walk, above the next row of films or rewards.
    const featured=tall?[50,Math.min(29,40.5-Math.min(29.5,92*r/ratio)/2),widthOf(ratio,92,29.5),14]:
        [69.3,46.5,widthOf(ratio,55.2,55),14];
    const corner=tall?[71,5.7,widthOf(16/9,37,10),11]:[70,9,widthOf(16/9,22,17),11];
    const rim=tall?
        [[9,7,30,5],[40,4,29,4],[97,10,26,4],[2,48,16,7],
         [98,51,17,4],[17,98,32,9],[50,97,22,4],[86,97,29,6]]:
        [[47,4,25,5],[91,95,24,9],[12,3,34,3],[4,96,22,3],
         [51,95,23,4],[94,5,24,4],[70,97,24,6],[28,96,25,4]];
    edges.forEach((i,n)=>slots[i]=rim[n]);
    slots[before]=result?corner:featured;
    if(result)slots[after]=featured;
    else if(previous!=null)slots[previous]=corner;
    if(id==='smooth'&&step<6){
        // Other shoulder tests can be inspected without revealing either outcome.
        slots[3]=tall?[18,7,36,7]:[20,8,26,8];
        slots[4]=tall?[21,95,35,7]:[48,95,26,8];
        slots[5]=tall?[78,95,35,7]:[85,95,26,8];
    }
    return slots;
}

const portrait=[
    [22,26,64,6],[74,81,65,8],[79,12,42,8],[24,92,57,7],[47,53,83,9],
    [9,4,53,5],[73,35,58,7],[11,70,46,5],[90,62,40,10],[42,11,42,10],
    [77,97,48,4],[10,44,33,10],[46,71,37,11]
];
const labLand=[
    [[65,49,64,4]],
    [[21,24,29,4],[73,50,43,7]],
    [[15,83,25,6],[75,46,38,7],[26,17,45,3],[86,86,19,8],[53,80,20,4]],
    [[14,14,20,4],[88,25,22,6],[21,83,34,6],[76,92,14,7],[53,11,17,4],[47,50,55,7]],
    [[8,87,24,6],[85,16,21,8],[50,4,30,3],[68,84,17,7],[93,75,24,7],[54,36,42,6],[37,66,29,8],[72,59,29,9]]
];
function positions(id,step) {
    const tall=innerWidth/innerHeight<1.07;
    const r=innerWidth/innerHeight;
    if(id==='open'){
        if(step)return [];
        // Keep the full stride visible beside the portrait, or below it on a phone.
        return r<=1.07 ? [[50,75,widthOf(openingWalk.aspect,110,50),10]]
            : [[50+Math.min(25,42/r),50,widthOf(openingWalk.aspect,100,100),10]];
    }
    if(id==='duet') {
        if(step===0)return [[50,47,widthOf(16/9,98,89),10]];
        if(step===1)return [[50,50,widthOf(16/9,tall?158:100,100),10]];
        // Both walks occupy the same height. The simulation uses the middle of its frame.
        const size=tall?Math.min(90,40/r):Math.min(48,80/r);
        return [[tall?50:75,tall?72:47,size*16/9,10],[tall?50:25,tall?23:47,size*864/896,9]];
    }
    if(id==='assist'){
        if(step)return [[50,50,tall?Math.min(205,152/r):widthOf(16/9,100,100),10]];
        return tall?
            [[50,46,97,14],[70,10,87,4],[19,81,56,8],[9,22,45,6],[82,72,54,9],[50,96,51,3],[90,27,49,7]]:
            [[48,50,widthOf(16/9,58,65),15],[77,9,47,4],[8,55,28,7],[19,6,33,6],[93,47,29,8],[24,93,34,5],[77,91,42,9]];
    }
    if(id==='velocities')return tall?
        [[27,12,90,2],[81,23,57,7],[18,35,55,6],[51,50,86,9],[72,67,63,5],[27,82,66,7],[88,93,43,8],[46,9,35,8]]:
        [[24,8,60,2],[16,38,39,7],[77,10,39,5],[52,49,47,10],[23,81,43,6],[89,56,41,8],[48,96,28,8],[75,88,28,6]];
    if(id==='history')return filmstrip(step,tall,r);
    if(id==='parallel')return [[50,50,Math.max(107,181/r),1]];
    if(id==='studio')return tall ? [[50,26,117,1],[34,53,71,6],[68,82,73,8],[89,57,42,4]]:
        [[66,43,Math.max(132,187/r),1],[23,51,45,7],[59,88,36,6],[90,74,29,8]];
    if(id==='multiply'){
        // The fifth value crops a supporting view to a window height in vh.
        // The five lanes always keep their native frame, including the speed key.
        if(tall){
            const w=widthOf(16/9,100,32), h=w*r*9/16, edge=50-h;
            const wing=Math.max(32,105-w);
            return [
                [79,100-edge/2,53,7,edge+7],[101-wing/2,24,wing,8,56],
                [wing/2-1,77,wing,7,56],[43,101-edge/2,39,8,edge+8],
                [w/2,50-h/2,w,15],[20,edge/2,50,7,edge+7],
                [100-w/2,50+h/2,w+1,14,h+1],[74-wing*.58,edge/2,38,10,edge+3]
            ];
        }
        const h=Math.min(70,52*r*9/16), y=Math.max(44,13+h/2);
        const top=y-h/2, bottom=100-y-h/2, cross=Math.min(54,49*r*9/16);
        const head=57-cross/2, foot=43-cross/2, body=clamp(head*16/9/r,25,44);
        return [
            [20,100-bottom/2,48,7,bottom+8],
            [45,100-bottom/2,23,8,bottom+3],[56,head/2,46,6,head+7],
            [79,100-foot/2,51,7,foot+6],
            [26,y,52,15,h],[19,top/2,47,8,top+6],
            [76,57,49,14,cross],
            [100-body/2,head/2,body,9,head+1]
        ];
    }
    if(id==='groups')return tall?
        [[28,23,widthOf(1082/1400,39,35),12],[80,13,44,6],[82,33,46,7]]:
        [[18.4,44,widthOf(1082/1400,24.5,65),12],[92,17,24,6],[92,79,23,7]];
    if(id==='lab') {
        if(!tall)return labLand[step];
        return [
            [[50,62,95,4]],
            [[24,16,50,5],[66,48,66,7]],
            [[16,24,45,5],[76,48,52,7],[67,15,67,1],[78,81,39,6],[29,84,49,4]],
            [[23,16,46,4],[81,24,45,7],[20,78,46,2],[79,85,35,6],[49,67,27,8],[50,47,94,8]],
            [[20,10,40,6],[82,13,34,8],[17,78,55,4],[66,87,34,6],[91,76,35,9],[51,33,75,8],[26,52,47,7],[75,48,50,9]]
        ][step];
    }
    if(id==='imitation' && step<3) {
        if(tall)return [
            [[51,46,92,5]],[[41,26,74,6],[61,67,75,5]],
            [[14,13,40,4],[85,27,42,6],[50,71,widthOf(1320/840,96,44),9],...Array(10),[47,26,widthOf(1082/1400,46,41),10]]
        ][step];
        return [
            [[50,47,widthOf(424/300,72,76),5]],
            [[28,38,39,5],[70,57,43,7]],
            [[8,24,26,5],[11,76,25,7],[71,46,widthOf(1320/840,53,74),10],...Array(10),[28,48,widthOf(1082/1400,29,72),11]]
        ][step];
    }
    if(id==='pure'&&step<6)return [];
    if(id==='pure'&&step>=13)return tall?portrait.slice(0,10):busy;
    return scoreWall(id,step,tall,r);
}

// Use the projector's resting layout, so drift and zoom never move a phone button.
// Keep the original plane numbers for taps, direct links and the presenter notes.
function phoneOrder(planes,slots,main) {
    const {id,step}=current;
    // These collages have a visual lead without the stage's hero styling.
    if(id==='studio')main=0;
    if(id==='lab')main=step<3?1:5;
    if(id==='pure'&&step>=13)main=4;
    const result=slots[main]?[planes[main]]:[];
    const rest=planes.filter(p=>slots[p.n]&&p.n!==main);
    const x=p=>slots[p.n][0],y=p=>slots[p.n][1];
    rest.sort((a,b)=>y(a)-y(b));
    // Staggered neighbours read as one row. Anchor each band to its topmost centre.
    for(let i=0;i<rest.length;){
        let end=i+1;
        while(end<rest.length&&y(rest[end])-y(rest[i])<=15)end++;
        result.push(...rest.slice(i,end).sort((a,b)=>x(a)-x(b)));
        i=end;
    }
    return result;
}

// Move one continuous collection of footage, including focus and the return trip.
function arrange() {
    const field=fieldAt();if(!field)return;
    const {id,step,node}=current, list=positions(id,step);
    if(id==='history')matchReels();
    node.classList.toggle('inspect',!!selected);
    field.text.textContent=selected?.front&&step<6
        ? 'Front view · '+formatter.format(checkpoints[selected.n])+' · '+robotHours(checkpoints[selected.n])+' h'
        : selected?.label||'';
    const main=primary(id,step);
    field.phonePlanes=phoneOrder(field.planes,list,main);
    if(node.classList.contains('scoring'))curves.place(field.planes[main],list[main],!!selected);
    if(id==='history')curves.controlAt(checkpoints[selected?.n]??checkpoints[main]);
    if(id==='multiply')curves.controlAt(4700);
    field.planes.forEach((p,i)=>{
        const place=list[i],live=!!place,front=selected===p;
        const b=p.b;
        p.enabled=live;
        b.inert=!live||!!selected&&!front;
        b.setAttribute('aria-expanded',String(front));
        b.classList.toggle('hero',i===main);
        b.classList.toggle('large',front);
        b.classList.toggle('on',live);
        const reveal=live && !p.last;
        p.last=live;
        if(!live) {
            // Let the lab walk fade in place as the camera moves into the photo.
            if(id!=='open')b.style.transform='translate(-50%,-50%) scale(.015)';
            b.style.opacity=0;
            b.style.transitionDelay='0s';
            return;
        }
        let [x,y,w,depth,windowHeight]=place;
        if(id==='multiply')b.style.height=!front&&windowHeight ? (100*windowHeight/w)+'vh' : '';
        const zoom=widthOf(p.aspect,id==='duet'?100:94,id==='duet'?94:83);
        const backstage=selected && !front;
        const far=depth<=4;
        p.depth=depth;
        if(front&&id==='open'){x=y=50;w=widthOf(p.aspect,100,100);}
        else if(front&&show.classList.contains('control-run')){x=50;y=42;w=widthOf(p.aspect,94,76);}
        else if(front) {x=50;y=47.8;w=zoom;}
        else if(backstage){x=50+(x-50)*1.27;y=50+(y-50)*1.23;w*=.8;}
        b.style.zIndex=front?90:depth;
        b.style.transitionDelay=(!reducedMotion&&reveal)?((i*7)%6)*.038+'s':'0s';
        b.style.transform='translate(-50%,-50%) translate3d('+(x-50)+'vw,'+(y-50)+'vh,0) scale('+w/100+')';
        b.style.opacity=backstage?.085:front||i===main?1:far?.76:.98;
        const named=id==='imitation'&&step<3 || id==='groups'&&i===0;
        labelAt(p,named&&!front?p.label:'');
        b.classList.toggle('rear',!front&&far);
        b.classList.toggle('prior',node.classList.contains('scoring')&&depth===11);
        if(reveal && !reducedMotion && !paused && !['open','history','duet','smooth'].includes(id)) {
            const start=id==='multiply'
                ? 'translate(-50%,-50%) translate3d('+((x-50)*1.43)+'vw,'+((y-50)*1.45)+'vh,0) scale('+(w*.005)+')'
                : 'translate(-50%,-50%) translate3d('+((x-50)*.18)+'vw,'+((y-50)*.18)+'vh,0) scale(.008)';
            b.animate([{opacity:0,transform:start},{opacity:b.style.opacity,transform:b.style.transform}],{
                duration:720+(13-depth)*18,delay:((i*7)%6)*38,easing:'cubic-bezier(.18,.82,.21,1)',fill:'backwards'});
        }
    });
    poseField();
}
function poseField() {
    const f=fieldAt();if(!f)return;
    const {id,step}=current;
    const motion=['open','parallel','duet','history'].includes(id)?0:
        id==='pure'||id==='velocities'||(id==='imitation'&&step>=3)?1:.37;
    f.planes.forEach(p=>{
        if(!p.enabled)return;
        const held=selected===p;
        if(held||reducedMotion||motion===0||(id==='multiply'&&p.depth>=14)||
            (p.b.classList.contains('hero')&&f.section.classList.contains('scoring'))){
            p.lens.style.transform='none';return;
        }
        if(selected||paused)return;
        const i=p.n,d=p.depth/10;
        const m=(p.b.classList.contains('hero')?.44:1)*motion;
        const sway=Math.sin(t*(.21+.028*(i%5))+i*3.7);
        const heave=Math.cos(t*(.27+.038*(i%3))+i*1.8);
        const travel=(1.1+d*3.1)*m;
        const px=(sway+dx*.8)*travel,py=(heave+dy*.54)*travel;
        const z=1+.068*m*Math.sin(t*.32+i*6.94);
        p.lens.style.transform='translate3d('+px+'vw,'+py+'vh,0) scale('+z+')';
    });
}
function activeFilm(p){
    return p.front&&selected===p&&current.step<6 ? p.front : p.video;
}
function focusTake(p) {
    labSecondsLeft=0;
    if(chartOn)showChart(false);
    const before=selected;
    // Both views share the identical six seconds of motion.
    if(before?.front&&current.step<6)before.video.currentTime=before.front.currentTime;
    selected=p;
    if(p?.front&&current.step<6){
        load(p.front);
        p.front.currentTime=p.video.currentTime;
    }
    if(before&&!p&&!show.classList.contains('keyboard'))before.b.blur();
    arrange();sync();
    if(p)$('#status').textContent=p.label;
    queueMicrotask(saveAddress);
}
function load(v) {
    const src=videoSource(v.dataset.src);
    if(v.getAttribute('src')===src)return;
    const offset=v.hasAttribute('src')?v.currentTime:planeFor.get(v)?.offset;
    v.muted=true;v.preload='auto';
    v.src=src;
    if(offset)v.currentTime=offset;
}
function used(v) {
    if(!current.node.contains(v))return false;
    if(current.id==='open' && v!==openingWalk.video && !current.step)return false;
    if(v.parentNode.classList.contains('wings'))return v.parentNode.classList.contains('in-view');
    const plane=planeFor.get(v);
    if(plane)return plane.enabled && v===activeFilm(plane);
    return true;
}
function wanted(v) {
    if(!used(v))return false;
    if(current.id==='open' && current.step) return opening.classList.contains('revealed') &&
        ((v===orbit)!==opening.classList.contains('standing'));

    if(chartOn)return false;
    if(current.id==='assist' && current.step===2 && age>=3.6)return false;
    if(v.parentNode.classList.contains('wings'))return true;
    if(selected)return activeFilm(selected)===v;
    return true;
}
function sync() {
    show.classList.toggle('paused',paused||!visible);
    parade.sync(current.id==='history'?current.step:-1,visible&&!paused&&(!selected||selected===films[10])&&!chartOn);
    for(const v of muted) {
        if(wanted(v)) {
            load(v);
            if(visible&&!paused){
                if(v.paused)v.play().catch(e=>{
                    if(e.name==='NotAllowedError')setPause(true);
                    else if(e.name!=='AbortError')console.warn(v.dataset.src,e.message);
                });
                continue;
            }
        }
        if(!v.paused)v.pause();
    }
}
let warmer;
function warmNext() {
    clearTimeout(warmer);
    const {id,step,slide}=current;
    const next=seq[index+1];
    const candidates=new Set();
    const add=vs=>vs.forEach(v=>candidates.add(v));
    if(id==='open')add(many('#reel video'));
    if(next){
        if(stageFields[next.id]) {
            const pts=positions(next.id,next.step);
            add(stageFields[next.id].planes.filter(p=>pts[p.n] && p.video).map(p=>p.video));
        }else add(many('video',next.node));
    }
    if(id==='parallel'||id==='pure'&&step<=5)add(many('#pure video'));
    if(id==='imitation'&&step===1)add(many('#imitation video'));
    if(id==='history' && step===0)add(films.filter(p=>p.video).map(p=>p.video));
    if(id==='history' && step<5){
        const nextReels=sideReels.get(checkpoints[stops[step+1]]);
        if(nextReels)add(many('video',nextReels));
    }
    if(id==='history' && step<6)add([films[stops[step]].front]);
    const list=[...candidates].filter(v=>!v.hasAttribute('src'));
    function chunk(){
        if(!list.length)return;
        load(list.shift());
        warmer=setTimeout(chunk,140);
    }
    warmer=setTimeout(chunk,180);
}
function setPause(value) {
    paused=value;
    sync();
    $('#status').textContent=paused?'Paused':'Playing';
    phone?.sync();
}
function portraitPush() {
    const a=Math.min(1,age/1.42);
    const z=a*a*(2.1-1.1*a);
    const photo=$('#photo');
    photo.style.left='calc(var(--face-x) * '+(1-z)+' + '+(50.3*z)+'%)';
    photo.style.top='calc(var(--face-y) * '+(1-z)+' + '+(52.3*z)+'%)';
    photo.style.transform='translate(-40.5%,-38.8%) scale('+Math.pow(innerWidth/innerHeight<=1.07?15.6:6.4,z)+')';
    $('#open .shade').style.opacity=clamp(1-a*1.52);
    shutters.style.opacity=clamp(1-Math.abs(age-1.42)*6.2);
    if(a===1 && !opening.classList.contains('revealed')) {
        opening.classList.add('revealed');sync();
    }
}
orbit.addEventListener('ended',()=>{
    if(current.id==='open'&&current.step===1){opening.classList.add('standing');sync();}
});

function showChart(value) {
    chartOn=value;
    if(current.id==='gains'){
        $('#gains').classList.toggle('plot',value);
        $('#chart').setAttribute('aria-hidden',String(!value));
    }else curves.open(value);
    sync();
    queueMicrotask(saveAddress);
}
function gauge() {
    const level=current.step===2?Math.max(0,1-age/3.6):1;
    $('.fade-cue strong').textContent=Math.round(level*100)+'%';
    $('.gauge i').style.transform='scaleX('+level+')';
    if(!level&&!$('#assist .main-walk video').paused)sync();
}
function redraw() {
    if(current.id==='imitation' && current.step>=2) drawGait(t);
    if(current.id==='lab') drawTelemetry(current.step,t,liveLab[1].video.currentTime,liveLab[5].video.currentTime);
    if(current.id==='learning')drawNetwork(current.step,t,age,calm());
    if(current.id==='duet'){
        // Follow the same walker starting near the upper middle of the original frame.
        const v=paired[0].video,s=Math.min(v.currentTime,4);
        v.style.transformOrigin=(50.8-3.46*s)+'% '+(20.55+1.8*s)+'%';
    }
}
function go(to,replay=false) {
    if(to<0||to>=seq.length)return;
    labSecondsLeft=0;
    const old=current, dest=seq[to];
    const changed=old?.id!==dest.id;
    if(selected){selected.b.blur();selected=null;}
    if(chartOn)showChart(false);
    if(changed&&old){
        if(stageFields[old.id])stageFields[old.id].planes.forEach(p=>p.last=false);
        old.node.classList.remove('inspect');
        if(old.node.contains(document.activeElement))document.activeElement.blur();
    }
    index=to;current=dest;age=0;
    const {node,id,step,slide}=dest;
    node.dataset.step=step;
    show.dataset.slide=slide;
    show.dataset.beat=id+'-'+step;
    show.classList.toggle('back',!!old && seq.indexOf(old)>to);
    document.body.style.backgroundColor=id==='studio'?'#020506':'#000';
    many('.shot').forEach(el=>{
        el.inert=el!==node;el.setAttribute('aria-hidden',String(el!==node));el.classList.toggle('current',el===node);
    });
    if(id==='open') {
        opening.setAttribute('aria-label',step?'Digital twin · Isaac Sim':'The real X2 Ultra');
        opening.classList.remove('revealed','standing');
        if(step && (calm()||(!replay && old?.id==='studio'))) {
            opening.classList.add('standing');age=2;
        }
        portraitPush();
    }

    const exercise=exerciseAt(id,step);
    const controlRun=id==='multiply'||id==='history'||id==='finale';
    show.classList.toggle('control-run',controlRun);
    if(slide===9)curves.prepare();
    if(!exercise&&!controlRun)curves.place(null);
    if(id==='finale')curves.controlAt(4700);
    if(rounds[id]){
        const beat=exercise?step-exercise.start:-1;
        const bridge=beat===3;
        const activeCard=bridge?exercise.bridge:exercise?.card;
        // Slide the two tracking scores up to make room for the joint breakdown.
        const shifting=activeCard==='arms'&&beat===0&&!changed&&!reducedMotion&&
            $('.points[data-round="relax"]:not([hidden])',node);
        const tops=shifting&&many('dt',shifting).map(dt=>dt.getBoundingClientRect().top);
        node.classList.toggle('scoring',!!exercise);
        node.classList.toggle('adjusting',beat===1||bridge);
        node.classList.toggle('raised',beat>=1);
        for(const card of many('.points',node)){
            const display=card.dataset.round===activeCard;
            card.hidden=!display;
            card.setAttribute('aria-hidden',String(!display));
            many('.adjust span+span',card).forEach(s=>s.setAttribute('aria-hidden',String(!display||beat<1)));
        }
        if(shifting){
            const panel=$('.points[data-round="arms"]',node);
            const move={duration:540,easing:'cubic-bezier(.18,.82,.21,1)'};
            const rows=many('dl:first-child>div',panel);
            const from=[tops[0],...tops.slice(-2)];
            rows.forEach((row,i)=>{
                const dy=from[i]-$('dt',row).getBoundingClientRect().top;
                row.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],move);
            });
            many('.eyebrow,dl:last-child',panel).forEach(el=>el.animate(
                [{opacity:0,transform:'translateY(.5em)'},{opacity:1,transform:'none'}],
                {...move,delay:270,fill:'backwards'}));
        }
        if(exercise){
            // Keep one playback clock between the audience question and the reveal.
            // A new focal shot always starts on frame one, even after preloading.
            const main=primary(id,step);
            if(changed||replay||primary(id,old.step)!==main){
                const v=stageFields[id].planes[main].video;
                load(v);v.currentTime=0;
            }
        }
    }
    if(id==='multiply'&&(changed||replay)){
        stageFields.multiply.planes.forEach(p=>{if(p.video.hasAttribute('src'))p.video.currentTime=0;});
    }
    if(id==='pure') {
        many('.words p',node).forEach((line,i)=>{
            const on=step>i && step<6;
            line.classList.toggle('said',on);
            line.setAttribute('aria-hidden',String(!on));
        });
        $('.words',node).classList.toggle('out',step>=6);
        const lesson=step-13;
        node.classList.toggle('teaching',lesson>=0);
        node.dataset.lesson=lesson;
        $('.lesson',node).setAttribute('aria-hidden',String(lesson<0));
        $('.rules',node).setAttribute('aria-hidden',String(lesson<1));
        $('.mimic',node).setAttribute('aria-hidden',String(lesson<2));
    }

    if(id==='history'){
        const focus=stops[step];
        $('.timeline-title b',node).textContent=formatter.format(checkpoints[focus]);
        $('.timeline-title strong',node).textContent=robotHours(checkpoints[focus]);
        ticks.forEach((el,i)=>el.classList.toggle('now',i===focus));
        $('.ruler').style.setProperty('--cursor', (focus+.5)*10+'%');
    }
    if(id==='lab')$('.lab-tag').textContent=[
        'Real X2 · Joint recording replayed in Isaac Sim',
        'Left knee · Feet clear of the floor',
        '31 joints · Recorded responses',
        'Same commands · Original vs fitted',
        'Force drive · 431 calibration trials'
    ][step];

    if(id==='assist'&&calm()&&step===2)age=4;
    if(id==='learning')$('#network').setAttribute('aria-label',[
        'X2 point cloud', 'Actor. 830 inputs, 23 outputs.',
        'Actor. 830 inputs, then 512, 256 and 128 hidden units, then 23 outputs.',
        'The critic gives one estimate to help train the actor. Both have 830 inputs and hidden layers of 512, 256 and 128.'
    ][step]);
    if(fieldAt())arrange();
    many('video',node).filter(used).forEach(v=>{
        load(v);
        if(changed||replay||id==='open'){
            const plane=planeFor.get(v);
            v.currentTime=exercise&&primary(id,step)===plane?.n?0:plane?.offset||0;
        }
    });
    if(id==='assist')gauge();
    redraw(); sync();warmNext();note();
    $('#status').textContent='Slide '+slide+', step '+dest.number+', '+node.getAttribute('aria-label');
    // Stage and optional view changes must settle into a single history entry.
    queueMicrotask(saveAddress);
}
function escape() {
    if(chartOn){showChart(false);return true;}
    if(selected){focusTake(null);return true;}
    if(current.id==='history'&&current.step===6){go(index-1);return true;}
    return false;
}
// Use the same destination for playback and the phone's next-frame preview.
// An enlarged supporting clip returns to its cue. Featured trials continue the story.
function nextCue() {
    if(curves.expanded)return current;
    if(selected&&!chartOn){
        const {id,step,node}=current;
        const continues=(node.classList.contains('scoring')&&selected.n===primary(id,step)) ||
            id==='duet'||(id==='history'&&step===5)||(id==='assist'&&step===0&&selected.n===0);
        if(!continues)return current;
    }
    return seq[index+1];
}
// Only a forward press on 5.2 starts the sequence. Direct links and Back stay manual.
function advanceLab() {
    go(index+1);
    labSecondsLeft=labHolds[current.number]??0;
}
function advance(sign) {
    if(sign>0){
        const next=nextCue();
        if(next===current)escape();
        else if(current.slide===5&&current.number===2)advanceLab();
        else if(next)go(index+1);
    }else if(selected||chartOn)escape();
    else go(index-1);
}
function replay() {
    if(paused)setPause(false);
    if(current.id==='history'&&current.step===6)parade.restart();
    if(selected) {
        if(selected.video)activeFilm(selected).currentTime=0;
        else t=0;
        return;
    }
    go(index,true);
}
async function fullscreen() {
    try {
        if(document.fullscreenElement)return await document.exitFullscreen();
        await document.documentElement.requestFullscreen();
        try {await navigator.keyboard?.lock(['Escape']);}catch{}
    }catch{$('#status').textContent='Fullscreen unavailable';}
}
document.addEventListener('fullscreenchange',()=>{
    if(!document.fullscreenElement){navigator.keyboard?.unlock();if(selected||chartOn)escape();}
});
// Both controllers use the same cue, visible planes and focus logic as the keys.
// No remote action can choose an arbitrary URL or reveal a future experiment.
const phone=window.x2Pair?.(function snapshot(){
    const {id,slide,number,hash,node,step}=current;
    const clips=(fieldAt()?.phonePlanes||[]).map(p=>({
        id:p.n+1, label:p.label, image:id+'-'+(p.n+1)
    }));
    const focus=selected ? selected.n+1 : null;
    const preview=chartOn&&id==='gains'?'chart':selected?.front&&step<6?'front-'+focus:
        selected?id+'-'+focus:hash.slice(1);
    const target=nextCue();
    const upcoming=target?{slide:target.slide,step:target.number,preview:target.hash.slice(1),returning:target===current}:null;
    return {slide,step:number,preview,upcoming,clips,focus,chart:chartOn,paused,
        title:id==='pure'&&step===0?'Blackout':node.getAttribute('aria-label'),
        back:index>0||!!selected||chartOn,next:!!target};
},function command({action,clip}){
    if(action==='next')advance(1);
    if(action==='back')advance(-1);
    if(action==='return'&&(selected||chartOn))escape();
    if(action==='open'&&Number.isInteger(clip)){
        const plane=fieldAt()?.planes[clip-1];
        if(plane?.enabled&&plane!==selected)focusTake(plane);
    }
});
show.addEventListener('click',e=>{
    if(e.button!==0||e.defaultPrevented||e.target.closest('dialog,button,label,a,input,select,textarea'))return;
    if(e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents)return;
    advance(1);
});
show.addEventListener('contextmenu',e=>{
    if(e.pointerType==='touch')return;
    e.preventDefault();
    advance(-1);
});
window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
    const k=e.key.toLowerCase();
    if(k==='q'&&phone){e.preventDefault();phone.toggle();return;}
    if(phone?.open){
        if(k==='escape'){e.preventDefault();phone.toggle();}
        return;
    }
    if(e.target.id==='traceSelect'&&k!=='escape')return;
    if(e.target.id==='traceTime'&&['arrowleft','arrowright','home','end','pagedown','pageup'].includes(k))return;
    if((k===' '||k==='enter')&&e.target.closest?.('#runDetail button,#runStrip'))return;
    if(k==='tab')show.classList.add('keyboard');
    if(k!=='tab'&&!show.classList.contains('keyboard')&&document.activeElement.matches('button'))document.activeElement.blur();
    if(k==='arrowright'||k==='pagedown')advance(1);
    else if(k==='arrowleft'||k==='pageup')advance(-1);
    else if(k==='escape'){if(!escape()&&document.fullscreenElement)document.exitFullscreen();}
    else if(k==='f')fullscreen();
    else if(k===' ')setPause(!paused);
    else if(k==='r')replay();
    else if(k==='home')go(0);
    else if(k==='end')go(seq.length-1);
    else if(k==='p'&&current.id==='history'&&current.step>=5)advance(current.step===5?1:-1);
    else if(k==='s'&&current.id==='lab'&&current.step===4)focusTake(selected?null:liveLab[7]);
    else if(k==='c'&&(current.id==='gains'||curves.available))showChart(!chartOn);
    else if(/^[1-9]$/.test(k))go(jumps(+k));
    else return;
    show.classList.add('idle');e.preventDefault();
});
function pointer(e) {
    mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5;
    lastMouse=performance.now();show.classList.remove('idle','keyboard');
}
window.addEventListener('pointermove',pointer);
window.addEventListener('pointerdown',e=>{pointer(e);holdPointer=true;});
window.addEventListener('pointerup',()=>holdPointer=false);
window.addEventListener('pointercancel',()=>holdPointer=false);
let touch;
show.addEventListener('touchstart',e=>{touch=e.touches.length===1?e.touches[0]:null;},{passive:true});
show.addEventListener('touchend',e=>{
    if(!touch)return;
    const dx=e.changedTouches[0].clientX-touch.clientX;
    if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-touch.clientY)*1.5) {
        e.preventDefault();advance(dx<0?1:-1);
    }
    touch=null;
},{passive:false});
document.addEventListener('visibilitychange',()=>{
    visible=!document.hidden;prevTime=performance.now();sync();
});
motionQuery.addEventListener('change',e=>{
    reducedMotion=e.matches;
    if(reducedMotion)setPause(true);
    arrange();redraw();
});
addEventListener('resize',()=>{
    const before=fieldAt()?.phonePlanes;
    arrange();redraw();
    const after=fieldAt()?.phonePlanes;
    if(before&&(before.length!==after.length||before.some((p,i)=>p!==after[i])))phone?.sync();
});
function frame(now) {
    const dt=clamp((now-prevTime)/1000,0,.2);prevTime=now;
    if(!paused&&visible) {
        age+=dt;t+=dt;
        if(labSecondsLeft>0&&!phone?.open){
            labSecondsLeft-=dt;
            if(labSecondsLeft<=0)advanceLab();
        }
        // Count the full interval, but keep metric changes clear of the cue reveal.
        if(!reducedMotion)curves.tick(dt,age>1.5);
        dx+=(mx-dx)*dt*3.9;dy+=(my-dy)*dt*3.9;
        if(current.id==='open'&&current.step===1&&age<2)portraitPush();
        if(current.id==='assist'&&current.step===2&&age<4)gauge();
        if(!holdPointer&&fieldAt())poseField();
        redraw();
    }
    if(now-lastMouse>2100&&!show.classList.contains('idle'))show.classList.add('idle');
    requestAnimationFrame(frame);
}
window.addEventListener('hashchange',restoreAddress);
restoreAddress();requestAnimationFrame(frame);
})();
