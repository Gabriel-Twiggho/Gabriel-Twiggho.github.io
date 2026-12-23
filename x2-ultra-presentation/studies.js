/* Visual studies. Positions and gains are exported from the project, not randomised.
   Geometry uses metres, gain tables use the recorded Kp and Kd fields as stored. */
const {drawGait,drawTelemetry}=(()=>{
    const cyan='#8eeaff', ice='#f4fcff', blue='#4f9fcb', amber='#ffc18a';
    const tau=Math.PI*2;
    const radToDeg=r=>r*180/Math.PI;
    const scope=document.getElementById('scope'),c=scope.getContext('2d');
    let g,previous=-1;
    function write(ctx,x,y,value,size,ink=ice,align='left',title=false) {
        ctx.fillStyle=ink;ctx.textAlign=align;
        ctx.font=title?'600 '+size+'px Inter, Arial':'500 '+size+'px "JetBrains Mono",monospace';
        ctx.fillText(value,x,y);
    }
    function stroke(ctx,points,ink,size=1) {
        ctx.strokeStyle=ink;ctx.lineWidth=size;ctx.lineJoin='round';ctx.lineCap='round';
        ctx.beginPath();
        points.forEach(([x,y],i)=>{if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
        ctx.stroke();
    }
    function shine(ctx,p,r,ink) {
        const [x,y]=p;
        const light=ctx.createRadialGradient(x,y,0,x,y,r*4);
        light.addColorStop(0,ink+'b0');light.addColorStop(1,ink+'00');
        ctx.fillStyle=light;ctx.fillRect(x-r*4,y-r*4,r*8,r*8);
        ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fillStyle=ink;ctx.fill();
        ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();
    }
    function drawGait(t) {
        if(!g)g=document.getElementById('gait').getContext('2d');
        // Quarter speed. The viewer follows the centre of mass along the floor.
        const a=gaitStudy;
        const i=Math.floor((t*.25%a.period)/a.dt);
        if(i===previous)return;
        previous=i;
        const p=a.samples[i],left=p.support==='left',moving=left?'right':'left';
        const map=pt=>[441+(pt[0]-p.com[0])*856,729-pt[2]*856];
        const mass=map(p.com),pivot=map(p[p.support].target);
        g.clearRect(0,0,1320,840);
        const gradient=g.createRadialGradient(456,441,10,456,441,510);
        gradient.addColorStop(0,'#0c3249');gradient.addColorStop(1,'#01091000');
        g.fillStyle=gradient;g.fillRect(0,0,1320,840);
        for(let j=-4;j<=6;j++) {
            const xx=map([j*a.step,0,0])[0];
            if(xx<9||xx>886)continue;
            stroke(g,[[xx,135],[xx,758]],'#7acae021',1);
            stroke(g,[[xx,730],[xx,748]],'#7da8b7',2);
        }
        stroke(g,[[10,729],[870,729]],'#88ddf7b0',2);
        for(let j=1;j<=7;j++)stroke(g,[[35,729-j*86],[851,729-j*86]],'#7acae01a');
        g.setLineDash([8,9]);stroke(g,[mass,[mass[0],729]],'#b8cfdf77',2);
        g.setLineDash([]);
        const support=p[p.support];
        const arc=a.samples.slice(left?0:42,left?43:85).map(s=>map(s[moving].target));
        stroke(g,arc,'#ffa5559e',4);
        for(const name of ['right','left']){
            const leg=p[name],hot=name==='left';
            const pts=[leg.hip,leg.knee,leg.ankle,leg.foot].map(map);
            const rgb=hot?cyan:blue;
            stroke(g,pts,rgb+'25',35);stroke(g,pts,rgb,hot?10:6);
            stroke(g,[map(leg.heel),map(leg.toe)],rgb,10);
            pts.slice(0,3).forEach(v=>shine(g,v,hot?8:5,rgb));
        }
        stroke(g,[mass,pivot],amber,4);shine(g,pivot,6,amber);shine(g,mass,14,amber);
        stroke(g,[mass,[565,mass[1]-50],[846,mass[1]-50]],amber,2);
        write(g,591,mass[1]-66,'Centre of mass',29,amber);
        const knee=map(p.left.knee);
        stroke(g,[knee,[756,knee[1]-57],[856,knee[1]-57]],cyan,2);
        write(g,892,239,'INVERTED PENDULUM',25,amber);
        write(g,892,298,'x″ = (g / h) x',39,ice);
        write(g,892,345,'h = 0.67 m',27,amber);
        write(g,892,456,'LEFT LEG · IK',25,cyan);
        ['Hip','Knee','Ankle'].forEach((label,j)=>{
            const angle=p.left.q[[0,3,4][j]];
            write(g,892,512+j*52,label,29,cyan);write(g,1245,512+j*52,radToDeg(angle).toFixed(1)+'°',32,ice,'right');
        });
        const x=map(support.target)[0];
        stroke(g,[[x,773],[x+180,773]],amber,2);
        write(g,x+88,813,'0.21 m',28,amber,'center');
    }
    function chart(ctx,x,y,w,h,series,keys,i,split=false) {
        const all=keys.flatMap(([key])=>series[key]);
        const min=Math.min(...all),span=Math.max(...all)-min;
        const pos=(n,value)=>[x+n*w/(series.command.length-1),y+h-(value-min)*h/span];
        for(let j=0;j<5;j++)stroke(ctx,[[x,y+h*j/4],[x+w,y+h*j/4]],'#a3dbe633');
        stroke(ctx,[[pos(i,0)[0],y-10],[pos(i,0)[0],y+h+10]],'#fafbff99',1.2);
        keys.forEach(([key,colour],k)=>{
            const pts=series[key].map((v,j)=>pos(j,v));
            if(split) {stroke(ctx,pts.slice(0,50),colour,2.35);stroke(ctx,pts.slice(50),colour,2.35);}
            else stroke(ctx,pts,colour,2.8);
            shine(ctx,pts[i],k?4.8:3,colour);
        });
    }
    function ledger(ctx,x,y,w,h,clock) {
        const gain=jointStudy.joints;
        const row=h/18.5;
        const shift=clock*1.5;
        const index=Math.floor(shift);
        const col1=x+w*.7,col2=x+w;
        ctx.save();ctx.beginPath();ctx.rect(x-5,y-5,w+15,h);ctx.clip();
        for(let j=0;j<20;j++) {
            const r=(j+index)%gain.length;
            const joint=gain[r],yy=y+row*(j+1-(shift%1));
            const intensity=Math.max(.03,Math.min((yy-y)/74,(y+h-yy)/80,1));
            ctx.globalAlpha=intensity;
            const ink=r===3?amber:cyan;
            write(ctx,x,yy,joint.label,17.5,ink);
            write(ctx,col1,yy,joint.force[0].toFixed(2),19,ice,'right');
            write(ctx,col2,yy,joint.force[1].toFixed(2),19,ink,'right');
        }
        ctx.restore();
        write(ctx,x,y-26,'FORCE FIT',21,ice);
        write(ctx,col1,y-26,'Kp',21,ice,'right');write(ctx,col2,y-26,'Kd',21,ice,'right');
    }
    const shade=(x,y,w,h)=>{
        const grad=c.createLinearGradient(x,0,x+w,0);
        grad.addColorStop(0,'#00070ef3');grad.addColorStop(.67,'#000811e0');grad.addColorStop(1,'#00081000');
        c.fillStyle=grad;c.fillRect(x,y,w,h);
    };
    function drawTelemetry(step,t,fixedTime,fitTime) {
        const tall=innerWidth/innerHeight<1.07;
        const w=tall?900:1760,h=tall?1520:990;
        if(scope.width!==w){scope.width=w;scope.height=h;}
        c.clearRect(0,0,w,h);
        if(step===0)return;
        const measured=jointStudy.fixed,fit=jointStudy.a2;
        const j=Math.min(measured.time.length-1,Math.floor(fixedTime*25));
        const k=Math.floor(fitTime*25)%fit.time.length;
        if(step===1) {
            const y=tall?1030:475;
            const line=measured.traces[0],span=tall?737:620;
            if(tall)shade(0,y-76,w,410);
            write(c,81,y,'Left knee',42,ice,'left',true);
            write(c,75+span,y,line.measured[j].toFixed(1)+'°',70,cyan,'right');
            chart(c,79,y+48,span,201,line,[['command','#f2f3ff'],['measured',cyan],['force',amber]],j);
            ['Command','Measured','Simulated'].forEach((v,i)=>write(c,80+i*span/3,y+310,v,24,[ice,cyan,amber][i]));
        } else if(step===2) {
            const x=tall?30:77, y=tall?496:340, rw=tall?380:711, rh=tall?169:128;
            shade(0,y-80,tall?600:1020,4*rh+100);
            for(const [i,line] of measured.traces.entries()) {
                const yy=y+i*rh;
                write(c,x,yy,line.label,22,cyan);write(c,x+rw,yy,line.measured[j].toFixed(1)+'°',23,ice,'right');
                chart(c,x,yy+18,rw,68,line,[['measured',cyan],['force',amber]],j);
            }
        } else if(step===3) {
            const xx=tall?85:396,yy=tall?1000:758,width=tall?716:880;
            shade(0,yy-51,w*.87,252);
            const line=fit.traces[0];
            write(c,xx,yy-14,'Original',24,amber);write(c,xx+width*.5,yy-14,'Measured',24,ice,'center');
            write(c,xx+width,yy-14,'Fitted',24,cyan,'right');
            chart(c,xx,yy+7,width,100,line,[['a2Original',amber],['measured',ice],['a2Fit',cyan]],k,true);
        } else {
            const W=tall?408:456;
            if(tall)shade(0,60,632,1170);
            else shade(0,0,798,h);
            c.save();
            c.translate(w,0);c.scale(-1,1);
            shade(0,tall?884:377,tall?607:625,332);
            c.restore();
            ledger(c,tall?29:55,tall?187:143,W,tall?828:655,t);
            // Show actual logged candidates, preserving their recorded order.
            const trials=jointStudy.trials;
            const start=Math.floor(t*4)%trials.length;
            const x=tall?488:1365,y=tall?945:442;
            c.save();c.shadowColor='#000';c.shadowBlur=9;
            write(c,x,y,'TRIAL',22,ice);write(c,x+314,y,'RMS',22,ice,'right');
            for(let i=0;i<7;i++){
                const u=(start+i)%trials.length,v=trials[u];
                const ink=!v.valid?amber:cyan;
                const by=y+39+i*32;
                write(c,x,by,String(u+1).padStart(3,'0'),19,ink);
                write(c,x+314,by,Number.isFinite(v.rmse)?v.rmse.toFixed(3)+'°':'—',22,ink,'right');
            }
            c.restore();
        }
    }
    return {drawGait,drawTelemetry};
})();
