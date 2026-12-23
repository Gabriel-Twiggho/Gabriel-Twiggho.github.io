/* YouTube hosts the Short. Keep the local penguin ready in case the venue is offline. */
function makePenguinScene(scene){
    const id='yRUcU43q5YY';
    const wrap=document.createElement('div');
    wrap.className='shore';
    wrap.innerHTML='<div></div>';
    scene.append(wrap);
    let step=-1,playing=false,player,ready=false,requested=false,failed=false,active=false;
    let deadline,timer;
    const allowed=()=>step===6 && playing && !failed;
    function clearTimers(){
        clearTimeout(deadline);
        clearInterval(timer);
    }
    function useLocal(){
        active=false;
        clearTimers();
        scene.classList.remove('live-short','waiting-short');
        if(ready)player.pauseVideo();
    }
    function miss(){
        failed=true;
        useLocal();
    }
    function onChange(e){
        if(!allowed())return;
        if(e.data===1){
            clearTimeout(deadline);
            scene.classList.remove('waiting-short');
            scene.classList.add('live-short');
            active=true;
            clearInterval(timer);
            // The group of rocks at ~5.4 s cuts to a very distant angle.
            timer=setInterval(()=>{
                if(player.getCurrentTime()>5.27)player.seekTo(.15,true);
            },140);
        }else if(e.data===0){
            player.seekTo(.15,true);
            player.playVideo();
        }else if(e.data===3&&active){
            clearTimeout(deadline);
            deadline=setTimeout(miss,2000);
        }
    }
    function prepare(){
        if(requested||failed||!navigator.onLine)return;
        requested=true;
        // Wait for the actual embed to load before the API starts messaging it.
        let api=!!window.YT?.Player, loaded=false;
        const frame=document.createElement('iframe');
        const params=new URLSearchParams({
            playsinline:1,controls:0,disablekb:1,rel:0,enablejsapi:1,mute:1,origin:location.origin
        });
        frame.src='https://www.youtube-nocookie.com/embed/'+id+'?'+params;
        frame.title='Penguin Walks 30 Miles · Only One';
        frame.allow='autoplay; encrypted-media';
        frame.referrerPolicy='strict-origin-when-cross-origin';
        const create=()=>{
            if(!loaded||!api||player||failed)return;
            player=new YT.Player(frame,{
                events:{
                    onReady(){
                        ready=true;
                        player.getIframe().title='Penguin Walks 30 Miles · Only One';
                        player.mute();
                        if(allowed())player.playVideo();
                    },
                    onStateChange:onChange,onError:miss,onAutoplayBlocked:miss
                }
            });
        };
        frame.onload=()=>{loaded=true;create()};
        frame.onerror=miss;
        wrap.replaceChildren(frame);
        if(api)return;
        window.onYouTubeIframeAPIReady=()=>{api=true;create()};
        const s=document.createElement('script');
        s.src='https://www.youtube.com/iframe_api';
        s.onerror=miss;
        document.head.appendChild(s);
    }
    return {
        sync(next,play){
            const old=step;
            step=next;playing=play;
            if(step>=3 && playing)prepare();
            if(step!==6){
                if(old===6)useLocal();
                return;
            }
            if(!playing){
                clearTimers();
                scene.classList.remove('waiting-short');
                if(ready)player.pauseVideo();
                return;
            }
            if(!requested||failed)return;
            if(!active)scene.classList.add('waiting-short');
            clearTimeout(deadline);
            deadline=setTimeout(miss,1650);
            if(ready){
                if(old!==6)player.seekTo(.15,true);
                player.playVideo();
            }
        },
        restart(){if(allowed()&&ready){player.seekTo(.15,true);player.playVideo();}}
    };
}
