// One strip follows the featured recording through the question and its reveal.
function x2RunCharts(setOpen,calm) {
    'use strict';
    const strip=document.getElementById('runStrip'), detail=document.getElementById('runDetail');
    const face=strip.querySelector('.trace-face'), plot=face.querySelector('.trace-plot');
    const label=document.getElementById('traceLabel'), value=document.getElementById('traceValue');
    const graph=document.getElementById('traceGraph'), grid=graph.querySelector('.trace-grid');
    const detailPlot=graph.querySelector('.trace-plot');
    const slider=document.getElementById('traceTime');
    const choices=document.getElementById('traceMetrics'), select=document.getElementById('traceSelect');
    const runs=typeof x2TrainingRuns==='undefined'?{}:x2TrainingRuns;
    const cache=new WeakMap();
    const integer=n=>n.toLocaleString('en-US');
    const windowSize=3, cycleSeconds=3.5;
    const averageLabel=windowSize+'-update average';
    document.getElementById('traceAverageLabel').textContent=averageLabel;
    let film, run, metric=0, elapsed=0, point=0, loading=null, pendingOpen=false;

    // The optional warm-up and Slide 9 share one request for the long run.
    function prepare() {
        if(runs.control)return Promise.resolve(true);
        if(loading)return loading;
        loading=new Promise(resolve=>{
            const script=document.createElement('script');
            script.src='media/control-curves.js';
            script.onload=script.onerror=()=>{
                loading=null;
                resolve(!!runs.control);
                if(!runs.control){
                    script.remove();
                    if(pendingOpen)setOpen(false);
                }else if(film==='control'){
                    controlAt(point);
                    if(pendingOpen)open(true);
                }
            };
            document.head.appendChild(script);
        });
        return loading;
    }
    async function warm(signal) {
        if(!await prepare())throw Error('Training history unavailable');
        // Build the same cached paths used by both chart sizes, without changing
        // the active film, metric or rotation clock. Yield between batches.
        let start=performance.now();
        for(const data of Object.values(runs)){
            for(const entry of data.metrics){
                if(signal.aborted)return;
                trace(entry);
                if(performance.now()-start>8){
                    await new Promise(resolve=>setTimeout(resolve,0));
                    start=performance.now();
                }
            }
        }
    }
    function samples(encoded) {
        const buf=new DataView(Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0)).buffer);
        return Array.from({length:buf.byteLength/4},(_,i)=>buf.getFloat32(i*4,true));
    }
    // Keep extrema in chronological order at display resolution. The cursor and
    // moving average always use the full set of samples, including all 30,000 updates.
    function path(data,y) {
        const last=data.length-1, stride=data.length>5000?Math.ceil(data.length/1800):1;
        const xy=i=>(1000*i/last).toFixed(3)+' '+y(data[i]).toFixed(2);
        let d='M'+xy(0);
        for(let i=1;i<last;i+=stride){
            const end=Math.min(last,i+stride);
            let low=i,high=i;
            for(let j=i+1;j<end;j++){
                if(data[j]<data[low])low=j;
                if(data[j]>data[high])high=j;
            }
            d+='L'+xy(Math.min(low,high));
            if(low!==high)d+='L'+xy(Math.max(low,high));
        }
        return d+'L'+xy(last);
    }

    function trace(entry=run.metrics[metric]) {
        if(cache.has(entry))return cache.get(entry);
        const {name,tag}=entry, raw=entry.values||samples(entry.f32);
        const tint=!tag.startsWith('Episode_Reward/')?'var(--ice)':/(penalty|cost)$/.test(name)?'#ffb488':'#8ceac7';
        let sum=0;
        const mean=raw.map((n,i)=>{
            sum+=n-(raw[i-windowSize]||0);
            return sum/Math.min(i+1,windowSize);
        });
        let ticks,scale=n=>n,scaleNote='';
        // The first loss samples are orders of magnitude above later ones.
        // Give the signed surrogate loss a linear neighbourhood around zero.
        if(tag==='Loss/value'){
            scale=Math.log10;
            ticks=[.0001,.001,.01,.1,1,10];
            scaleNote=' · Log scale';
        }else if(tag==='Loss/surrogate'){
            scale=n=>Math.sign(n)*Math.log1p(Math.abs(n)/.001);
            ticks=[-.01,-.003,0,.003,.01,.03,.1,.3];
            scaleNote=' · Symmetric log scale';
        }else{
            const min=Math.min(...raw), max=Math.max(...raw);
            const rough=(max-min)/4, power=10**Math.floor(Math.log10(rough));
            const tick=power*[1,2,2.5,5,10].find(n=>power*n>=rough);
            const first=Math.floor(min/tick), last=Math.ceil(max/tick);
            ticks=Array.from({length:last-first+1},(_,i)=>(first+i)*tick);
        }
        const lo=scale(ticks[0]),hi=scale(ticks.at(-1));
        const precision=Math.max(2,Math.ceil(-Math.log10(hi-lo))+2);
        const format=n=>{
            // Retain two significant digits even for tiny single-support scores.
            const digits=Math.min(7,1-Math.floor(Math.log10(Math.abs(n)||1)));
            return n.toFixed(Math.max(precision,digits)).replace(/^-0\.(0+)$/,'0.$1').replace('-','−');
        };
        const y=n=>100*(hi-scale(n))/(hi-lo);
        const result={name,tint,raw,mean,format,ticks,scaleNote,y,signal:path(mean,y),samples:path(raw,y)};
        cache.set(entry,result);
        return result;
    }

    function draw(target,t) {
        const expanded=target!==plot;
        const fill=expanded?'<defs><linearGradient id="runDetailFill" x1="0" x2="0" y1="0" y2="1">'+
            '<stop stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/>'+
            '</linearGradient></defs><path fill="url(#runDetailFill)" d="'+t.signal+'L1000 100H0Z"/>':'';
        target.innerHTML='<svg viewBox="0 0 1000 100" preserveAspectRatio="none">'+fill+
            '<path class="trace-raw" d="'+t.samples+'"/><path class="trace-line" d="'+t.signal+'"/></svg>'+
            (expanded||film==='control'?'<i></i>':'');
    }
    // Sweep in time order so jagged and smooth curves take the same time to draw.
    function drawIn(target) {
        if(calm())return;
        const compact=target===plot;
        target.animate([
            {clipPath:'inset(-1em 100% -1em -1em)',opacity:0},
            {offset:.18,opacity:1},
            {clipPath:'inset(-1em)',opacity:1}
        ],{duration:compact?1120:850,delay:compact?260:0,easing:'cubic-bezier(.32,.12,.48,1)',fill:'backwards'});
    }
    function read(i) {
        // A presenter can inspect any point immediately, even during the sweep.
        detailPlot.getAnimations().forEach(a=>a.cancel());
        const t=trace();
        slider.value=i;
        graph.style.setProperty('--x',100*i/(t.mean.length-1)+'%');
        graph.style.setProperty('--y',t.y(t.mean[i])+'%');
        const iteration=integer(run.start+i), average=t.format(t.mean[i]), sample=t.format(t.raw[i]);
        document.getElementById('traceIteration').textContent=iteration;
        document.getElementById('traceMean').textContent=average;
        document.getElementById('traceRaw').textContent=sample;
        slider.setAttribute('aria-valuetext','Iteration '+iteration+', '+t.name+', '+averageLabel+' '+average+', raw '+sample);
    }
    function axis(vertical,proportion,text) {
        const tick=document.createElement('span');
        tick.className=vertical?'trace-v':'trace-h';
        tick.style[vertical?'left':'top']=proportion+'%';
        const caption=document.createElement('span');
        caption.textContent=text;
        tick.appendChild(caption);
        grid.appendChild(tick);
    }
    function large() {
        const t=trace();
        Array.from(choices.children).forEach((button,i)=>button.setAttribute('aria-pressed',String(i===metric)));
        select.selectedIndex=metric;
        document.getElementById('traceSource').textContent=(run.source.startsWith('Step')?'Training ':'')+run.source+t.scaleNote;
        grid.replaceChildren();
        for(const n of t.ticks)axis(false,t.y(n),Number(n.toFixed(7)).toString().replace('-','−'));
        for(let i=0;i<=4;i++)axis(true,25*i,integer(run.start+Math.round(i*(t.raw.length-1)/4)));
        detail.style.setProperty('--signal',t.tint);
        draw(detailPlot,t);
        read(Number(slider.value));
        drawIn(detailPlot);
    }
    function settle() {
        strip.querySelector('[data-outgoing]')?.remove();
        face.getAnimations({subtree:true}).forEach(a=>a.cancel());
        detailPlot.getAnimations().forEach(a=>a.cancel());
    }
    function mark() {
        const t=trace(),sample=t.mean[point];
        value.textContent=t.format(sample);
        let checkpoint='';
        if(film==='control'){
            checkpoint='Checkpoint '+integer(point);
            document.getElementById('traceTitle').textContent=checkpoint;
            plot.style.setProperty('--x',100*point/(t.raw.length-1)+'%');
            plot.style.setProperty('--y',t.y(sample)+'%');
        }
        strip.setAttribute('aria-label','Expand training graph, '+t.name+', '+averageLabel+' '+value.textContent+
            (checkpoint?', '+checkpoint:''));
    }
    function choose(i) {
        settle();
        metric=i;elapsed=0;
        const t=trace();
        label.textContent=t.name;
        mark();
        draw(plot,t);
        if(detail.open)large();
        else if(!strip.hidden)drawIn(plot);
    }

    function rotate() {
        // Move the readout and curve together, like a single row on a departures board.
        const old=face.cloneNode(true);
        old.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
        old.setAttribute('aria-hidden','true');
        old.dataset.outgoing='';
        choose((metric+1)%run.metrics.length);
        face.after(old);
        const timing={duration:780,easing:'cubic-bezier(.42,0,.24,1)'};
        old.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-56%)'}],
            {...timing,fill:'forwards'}).onfinish=()=>old.remove();
        face.animate([{opacity:0,transform:'translateY(56%)'},{opacity:1,transform:'none'}],timing);
    }
    function startRun(data,index) {
        run=data;
        point=index;
        choices.replaceChildren();
        select.replaceChildren();
        run.metrics.forEach(({name},i)=>{
            const button=document.createElement('button');
            button.type='button';
            button.textContent=name;
            button.onclick=()=>{if(i!==metric)choose(i);};
            choices.append(button);
            select.add(new Option(name,String(i)));
        });
        metric=0;
        slider.max=trace().raw.length-1;
        slider.value=point;
        choose(0);
        if(!strip.hidden&&!calm())face.querySelector('.trace-stat').animate(
            [{opacity:0},{opacity:1}],{duration:650,delay:220,fill:'backwards'});
    }
    function controlAt(checkpoint) {
        // One continuous rotation through the Control run, even when the speaker
        // moves the timeline back or opens another checkpoint's front view.
        if(film!=='control'){
            settle();
            film='control';run=null;
            strip.removeAttribute('style');
        }
        strip.hidden=!runs.control;
        point=checkpoint;
        if(!runs.control){prepare();return;}
        if(!run)startRun(runs.control,point);
        else{
            if(calm())settle();
            mark();
            if(!detail.open)slider.value=point;
        }
    }
    function place(plane,slot,inspecting) {
        strip.hidden=!plane||inspecting;
        if(strip.hidden||calm())settle();
        if(!plane){film=null;run=null;return;}
        const [x,y,width]=slot;
        strip.style.left=x+'vw';
        strip.style.width=width+'vw';
        strip.style.top='calc('+y+'vh + '+width/(2*plane.aspect)+'vw)';
        if(film===plane)return;
        const data=runs[plane.src];
        if(!data){strip.hidden=true;film=null;return;}
        film=plane;
        document.getElementById('traceTitle').textContent=plane.label.replace(/ · (Step [\d,]+|0\.50 m\/s)$/,'');
        startRun(data,data.metrics[0].values.length-1);
    }
    function open(on) {
        pendingOpen=on&&film==='control'&&!run;
        if(pendingOpen)return;
        if(!on){
            detail.close();
            // A mouse click should return Space to playback. Preserve keyboard focus after Tab.
            if(!strip.closest('.keyboard'))strip.blur();
            elapsed=0;
            return;
        }
        if(strip.hidden)return;
        settle();
        large();
        detail.showModal();
    }
    function tick(dt,canRotate) {
        if(strip.hidden||detail.open||strip.matches('#show:not(.idle) #runStrip:hover,:focus-visible'))return;
        elapsed+=dt;
        if(canRotate&&elapsed>=cycleSeconds)rotate();
    }
    strip.onclick=()=>setOpen(true);
    document.getElementById('traceClose').onclick=()=>setOpen(false);
    detail.oncancel=e=>{e.preventDefault();setOpen(false);};
    select.onchange=()=>choose(select.selectedIndex);
    slider.oninput=()=>read(Number(slider.value));
    slider.onpointermove=e=>{
        if(e.pointerType!=='mouse'||e.buttons)return;
        const r=slider.getBoundingClientRect();
        read(Math.round(Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*Number(slider.max)));
    };
    return {place,controlAt,prepare,warm,open,tick,
        get available(){return !strip.hidden||(film==='control'&&!!loading);},
        get expanded(){return detail.open||pendingOpen;}};
}
