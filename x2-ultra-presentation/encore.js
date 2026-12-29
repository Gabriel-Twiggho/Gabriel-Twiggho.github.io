/* Only One's Short is the comparison. A slow connection must never change the walk. */
function makePenguinScene(scene){
    const id='yRUcU43q5YY';
    const wrap=document.createElement('div');
    wrap.className='shore';
    scene.append(wrap);
    const caption=scene.querySelector('.punchline span:last-child');
    const link=document.createElement('a');
    link.href='https://www.youtube.com/shorts/'+id;
    link.target='_blank';link.rel='noopener';
    link.textContent='Open original ↗';
    let step=-1,playing=false,player,ready=false,requested=false,failed=false;
    let deadline,timer;
    const allowed=()=>step===6 && playing && !failed;
    function clearTimers(){
        clearTimeout(deadline);
        clearInterval(timer);
    }
    function offerLink(){
        // Keep waiting for a slow player. A late start still takes over automatically.
        if(step===6)caption.replaceChildren(link);
    }
    function miss(){
        failed=true;
        clearTimers();
        scene.classList.remove('live-short');
        offerLink();
    }
    function onChange(e){
        if(!allowed())return;
        if(e.data===1){
            clearTimeout(deadline);
            caption.textContent='Penguin';
            scene.classList.add('live-short');
            clearInterval(timer);
            // The group of rocks at ~5.4 s cuts to a very distant angle.
            timer=setInterval(()=>{
                if(player.getCurrentTime()>5.27)player.seekTo(.15,true);
            },140);
        }else if(e.data===0){
            player.seekTo(.15,true);
            player.playVideo();
        }else if(e.data===3){
            clearTimeout(deadline);
            deadline=setTimeout(offerLink,8000);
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
    function retry(){
        if(step!==6||!playing)return;
        clearTimers();
        player?.destroy();
        player=undefined;
        ready=requested=failed=false;
        scene.classList.remove('live-short');
        caption.textContent='Penguin';
        prepare();
        if(navigator.onLine)deadline=setTimeout(offerLink,8000);
        else offerLink();
    }
    window.addEventListener('online',retry);
    return {
        sync(next,play){
            const old=step;
            step=next;playing=play;
            if(step===6 && playing && failed && old!==6){retry();return;}
            if(step>=3 && playing)prepare();
            if(step!==6){
                if(old===6){
                    clearTimers();
                    scene.classList.remove('live-short');
                    caption.textContent='Penguin';
                    if(ready)player.pauseVideo();
                }
                return;
            }
            if(!playing){
                clearTimers();
                if(ready)player.pauseVideo();
                return;
            }
            if(!requested||failed){offerLink();return;}
            clearTimeout(deadline);
            deadline=setTimeout(offerLink,8000);
            if(ready){
                if(old!==6)player.seekTo(.15,true);
                player.playVideo();
            }
        },
        restart(){
            if(allowed()&&ready){player.seekTo(.15,true);player.playVideo();}
            else retry();
        }
    };
}
