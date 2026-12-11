(() => {
    if (!new URLSearchParams(location.search).has('replay')) return;
    const audio = window.parent.document.getElementById('go2-voiceover');
    if (!audio) return;

    // The embedded deck's canvas and WebGL timelines follow the recording's playhead.
    const audioTime = () => 1000 * (1 + audio.currentTime);
    const browserFrame = window.requestAnimationFrame.bind(window);
    const pendingFrames = new Map();
    let nextFrame = 0;
    let requestedFrame = 0;
    let lastDraw = -Infinity;

    // Limit redraws on cached or paused slides without advancing their audio-based clock.
    function draw(realTime) {
        requestedFrame = 0;
        if (realTime - lastDraw >= (audio.paused ? 160 : 32)) {
            const callbacks = [...pendingFrames.values()];
            pendingFrames.clear();
            lastDraw = realTime;
            callbacks.forEach(callback => callback(audioTime()));
        }
        if (pendingFrames.size && !requestedFrame) requestedFrame = browserFrame(draw);
    }

    performance.now = audioTime;
    window.requestAnimationFrame = callback => {
        const id = ++nextFrame;
        pendingFrames.set(id, callback);
        if (!requestedFrame) requestedFrame = browserFrame(draw);
        return id;
    };
    window.cancelAnimationFrame = id => { pendingFrames.delete(id); };

    document.documentElement.classList.add('go2-replay-mode');
    const style = document.createElement('style');
    style.textContent = `
        .go2-replay-mode :is(.keys, .navbtns, #next, #back) { display: none !important; }
        .go2-replay-mode.go2-replay-paused * { animation-play-state: paused !important; }
    `;
    document.head.append(style);

    function updateAnimations() {
        document.documentElement.classList.toggle('go2-replay-paused', audio.paused);
        for (const animation of document.getAnimations()) {
            if (animation.playState === 'finished') continue;
            if (animation.playbackRate !== audio.playbackRate) animation.updatePlaybackRate(audio.playbackRate);
            if (audio.paused && animation.playState === 'running') animation.pause();
            else if (!audio.paused && animation.playState === 'paused') animation.play();
        }
    }

    const listeners = new AbortController();
    audio.addEventListener('play', updateAnimations, { signal: listeners.signal });
    audio.addEventListener('pause', updateAnimations, { signal: listeners.signal });
    audio.addEventListener('ratechange', updateAnimations, { signal: listeners.signal });
    addEventListener('pagehide', () => listeners.abort(), { once: true });
    window.go2ReplayStage = apply => {
        window.go2ReplayApply = (...args) => {
            apply(...args);
            updateAnimations();
        };
        window.parent.postMessage('go2-replay-ready', location.origin);
    };
    updateAnimations();
})();
