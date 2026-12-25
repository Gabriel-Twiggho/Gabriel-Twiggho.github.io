// Optional. The slides never open a connection until the presenter presses Q.
window.x2Pair=function(snapshot,control){
    'use strict';
    const panel=document.getElementById('pair');
    const [title,hint,qr,end,action,dismiss]=['pairTitle','pairHint','pairQR','pairEnd','pairAction','pairDismiss']
        .map(id=>document.getElementById(id));
    let socket,paired=false,connected=false,revision=0,clock,confirmation;
    function sync(){
        if(socket?.readyState!==WebSocket.OPEN)return;
        socket.send(JSON.stringify({type:'state',revision:++revision,...snapshot()}));
    }
    function blank(){
        clearInterval(clock);clearTimeout(confirmation);
        qr.hidden=true;qr.removeAttribute('src');
        end.hidden=!paired;
        panel.toggleAttribute('data-online',connected);
        action.textContent='Close';
    }
    function status(){
        blank();
        title.textContent=connected?'Phone connected':'Waiting for your phone';
        hint.textContent=connected?'You can dismiss this window. Press Q again to end the session.':
            'Reopen the remote tab to reconnect, or end this session to pair a new phone.';
        action.textContent='Done';
    }
    function stop(){
        const old=socket;
        socket=null;paired=false;connected=false;
        blank();
        old?.close();
    }
    function hide(){
        clearTimeout(confirmation);
        if(!paired)stop();
        panel.close();
    }
    function fail(expired=false){
        stop();
        title.textContent=expired?'Code expired':'Relay unavailable';
        hint.textContent=expired?'Create a new code to pair your phone.':
            'Start the X2 remote on the laptop and open the local deck. You can still present with the keyboard or mouse.';
        action.textContent=expired?'New code':'Try again';
    }
    function invite({qr:src,expires,local}){
        title.textContent=local?'Local rehearsal':'Scan to pair';
        qr.src=src;qr.hidden=false;
        function countdown(){
            const n=Math.ceil((expires-Date.now())/1000);
            if(n<=0){fail(true);return}
            hint.textContent=(local?'This code only works on this laptop. Use npm run present for your phone. ':
                'Scan with your phone camera. ')+ 'Expires in '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+'.';
        }
        clock=setInterval(countdown,500);countdown();
    }
    function start(){
        stop();
        title.textContent='Phone remote';
        hint.textContent='Getting a pairing code…';
        if(!['localhost','127.0.0.1'].includes(location.hostname)){fail();return;}
        let ws;
        try { ws=new WebSocket('ws://127.0.0.1:8831/stage'); } catch {fail();return}
        socket=ws;
        clock=setTimeout(()=>fail(),7000);
        ws.onopen=()=>{if(socket===ws)sync()};
        ws.onclose=e=>{if(socket===ws)fail(e.reason==='expired')};
        ws.onmessage=e=>{
            if(socket!==ws)return;
            const msg=JSON.parse(e.data);
            if(msg.type==='invite'){
                clearTimeout(clock);invite(msg);
            }else if(msg.type==='connected'){
                const first=!paired;
                paired=connected=true;status();
                if(first&&panel.open)confirmation=setTimeout(hide,2300);
            }else if(msg.type==='disconnected'){
                connected=false;status();
            }else if(msg.type==='control'){
                // An old tap that lost the race to the keyboard must not advance again.
                const before=revision;
                if(connected&&msg.revision===revision)control(msg);
                queueMicrotask(()=>{if(before===revision)sync()});
            }
        };
    }
    function toggle(){
        if(panel.open){hide();return}
        if(paired)status();else start();
        panel.showModal();
        action.focus();
    }
    panel.addEventListener('cancel',e=>{e.preventDefault();hide()});
    dismiss.onclick=hide;
    action.onclick=()=>{if(socket)hide();else start()};
    end.onclick=()=>{stop();hide()};
    window.addEventListener('pagehide',()=>{stop();panel.close()});
    return {toggle,sync,get open(){return panel.open}};
};
