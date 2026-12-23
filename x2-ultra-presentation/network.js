/* A schematic of the saved Control policy. Sampled dots, full layer sizes. */
const drawNetwork=(()=>{
    const canvas=document.getElementById('network'), c=canvas.getContext('2d');
    const robot=document.getElementById('actorRobot');
    const colours=['#97acc3','#58aeff','#4499f7','#3289f0','#40de96'];
    const tau=Math.PI*2;
    const bound=x=>Math.max(0,Math.min(1,x));
    const ease=x=>1-(1-bound(x))**3;
    let w,h,dpr,portrait,diagrams;
    const point=(ctx,x,y,r,colour)=>{
        ctx.fillStyle=colour;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
    };
    const glow=(x,y,r,colour)=>{
        const g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,colour);g.addColorStop(1,colour.slice(0,7)+'00');
        point(c,x,y,r,g);
    };
    function text(s,x,y,size,colour,weight=550) {
        c.font=weight+' '+size+'px Inter,Arial,sans-serif';
        c.textAlign='center';c.textBaseline='middle';c.fillStyle=colour;c.fillText(s,x,y);
    }
    // Draw the dense static wiring just once per size, then animate a few signals on top.
    function diagram(isActor,width,height) {
        const dots=portrait?[33,21,11,5,isActor?3:1]:[45,29,15,7,isActor?3:1];
        const radius=Math.max(1.1,Math.min(height/(portrait?78:107), width/135));
        const nodes=dots.map((n,i)=>Array.from({length:n},(_,j)=>({
            x:width*(i/4-.5),y:height*(j-(n-1)/2)/(dots[0]-1)
        })));
        const image=document.createElement('canvas');
        image.width=Math.ceil((width+26)*dpr);image.height=Math.ceil((height+26)*dpr);
        const cc=image.getContext('2d');
        cc.translate(image.width/2,image.height/2);cc.scale(dpr,dpr);
        cc.lineWidth=Math.max(.48,height/410);
        nodes.slice(1).forEach((col,i)=>{
            const shade=['#65b5fc11','#58b2ff18','#549dec25','#409be43b'][i];
            cc.strokeStyle=shade;
            nodes[i].forEach(a=>{
                cc.beginPath();
                col.forEach(b=>{cc.moveTo(a.x,a.y);cc.lineTo(b.x,b.y);});
                cc.stroke();
            });
        });
        nodes.forEach((col,i)=>col.forEach(p=>{
            point(cc,p.x,p.y,radius*(i===4?1.12:1),colours[i]);
        }));
        return {image,nodes,width,height,isActor};
    }
    function size(){
        const ratio=Math.min(devicePixelRatio||1,2);
        if(innerWidth===w&&innerHeight===h&&ratio===dpr)return;
        w=innerWidth;h=innerHeight;dpr=ratio;portrait=w/h<1.1;
        canvas.width=Math.ceil(w*dpr);canvas.height=Math.ceil(h*dpr);
        c.setTransform(dpr,0,0,dpr,0,0);
        const width=Math.min(w*(portrait?.77:.385),h*.82);
        const height=Math.min(h*(portrait?.163:.30),width*.72);
        diagrams=[diagram(true,width,height),diagram(false,width,height)];
    }
    function board(net,x,y,s,t,spread=1){
        const {image,nodes,height,isActor,width}=net;
        c.save();c.translate(x,y);c.scale(s,s);
        const gap=width*(.43+.57*ease(spread/.56));
        // Move the two visible ends apart, then expose each set of connections once.
        const reveal=bound((spread-.46)/.54);
        if(reveal>0){
            c.save();
            c.beginPath();
            c.rect(-width/2-5,-height/2-6,(width+10)*reveal,height+12);
            c.clip();
            c.drawImage(image,-image.width/(2*dpr),-image.height/(2*dpr),image.width/dpr,image.height/dpr);
            c.restore();
        }
        if(reveal<1){
            [0,4].forEach(i=>{
                const col=nodes[i],x=(i?1:-1)*gap/2;
                const lit=(Math.sin(t*(i?2.4:1.54)-1.4)+1)*.5*(col.length-1);
                col.forEach((p,j)=>{
                    const light=Math.max(0,1-Math.abs(j-lit)/(i?1.4:4));
                    const radius=Math.max(1.23,height/(portrait?78:107))*(i?1.20:1);
                    point(c,x,p.y,radius,light>.73?'#eeffff':colours[i]);
                    if(light)glow(x,p.y,radius*(i?6:4)*light,i?'#44ffc895':'#46baff57');
                });
            });
        }
        const title=Math.min(w*(portrait?.052:.029),h*(portrait?.03:.05));
        const count=Math.min(width*.063,h*(portrait?.023:.038));
        const label=Math.min(width*.044,h*(portrait?.019:.026));
        text(isActor?'Actor':'Critic',0,-height/2-title*.98,title,'#f2f8ff',750);
        const named=['Input','Hidden 1','Hidden 2','Hidden 3','Output'];
        [830,512,256,128,isActor?23:1].forEach((num,i)=>{
            const end=i===0||i===4;
            const p=end?(i?1:-1)*gap/2:nodes[i][0].x;
            c.save();
            if(!end)c.globalAlpha*=ease((reveal-i*.215)/.24);
            text(num,p,height/2+count*.94,count,i===4?'#63f6b3':'#eff6ff',730);
            text(named[i],p,height/2+count*1.62+label*.54,label,'#c0d4e6',460);
            c.restore();
        });
        // Quiet activity within each network, independent of the single teaching pulse.
        if(spread<1){c.restore();return;}
        for(let j=0;j<4;j++){
            const play=t*.38+j*.25+(isActor?0:.08);
            const at=(play%1)*4,i=Math.floor(at),f=at-i;
            const pick=k=>nodes[k][(j*11+k*5+Math.floor(play)*13)%nodes[k].length];
            const a=pick(i),b=pick(i+1);
            const u=a.x+(b.x-a.x)*f,v=a.y+(b.y-a.y)*f;
            glow(u,v,9,'#52cafa80');point(c,u,v,1.6,'#a1eaff');
        }
        c.restore();
    }
    function pulse(x1,y1,x2,y2,progress){
        if(progress<=0||progress>=1)return;
        const vertical=portrait, bend=vertical?w*.06:h*.033;
        const pos=t=>[x1+(x2-x1)*t+(vertical?1:0)*bend*Math.sin(Math.PI*t),
                     y1+(y2-y1)*t-(vertical?0:1)*bend*Math.sin(Math.PI*t)];
        c.save();
        const f=bound(progress*6)*bound((1-progress)*6);
        c.lineCap='round';
        for(let i=0;i<38;i++){
            const j=Math.max(0,progress-.012*i);
            const [x,y]=pos(j),[u,v]=pos(Math.max(0,j-.014));
            c.globalAlpha=f*(1-i/38);c.strokeStyle='#70f9ff';c.lineWidth=3.3*(1-i/39);
            c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
        }
        c.globalAlpha=f;
        const [x,y]=pos(progress);
        glow(x,y,27,'#68f6ffab');point(c,x,y,4.8,'#efffff');
        c.restore();
    }
    return function(step,t,elapsed,still){
        size();c.clearRect(0,0,w,h);
        const box=robot.getBoundingClientRect();
        c.save();
        for(let i=0;i<3;i++){
            const v=(t*.46+i/3)%1;
            c.strokeStyle='rgba(96,194,255,'+(.64*(1-v))+')';
            c.beginPath();c.ellipse(box.left+box.width*.497,box.top+box.height*.936,
                box.width*(.15+v*.39),box.height*(.023+v*.054),0,0,tau);c.stroke();
        }
        c.restore();
        if(!step)return;
        const rise=step>1||still?1:ease((elapsed-.11)/.89);
        const spread=step===1?0:step===3||still?1:bound(elapsed/1.12);
        const split=step<3?0:still?1:ease(elapsed/.93);
        const half=diagrams[0].width/2;
        const x=w*(.5-(portrait?0:.253)*split),xx=w-x;
        const y=h*(portrait?.34-.18*split:.275-.02*split);
        const yy=portrait?h*.458:y;
        const scale=1+(1-split)*.14;
        c.save();
        c.globalAlpha=rise;
        board(diagrams[0],x,y+(1-rise)*h*.34,scale*(.22+.78*rise),t,spread);
        if(step===3) {
            c.globalAlpha=split;
            board(diagrams[1],xx+(portrait?0:w*.21*(1-split)),yy+(portrait?h*.15*(1-split):0),.75+.25*split,t);
            if(!still){
                if(portrait)pulse(xx-half,yy,x-half,y,(elapsed-.87)/1.00);
                else pulse(xx-half,yy,x+half,y,(elapsed-.87)/1.00);
            }
        }
        c.restore();
    };
})();
