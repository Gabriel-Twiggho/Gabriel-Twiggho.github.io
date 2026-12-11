(() => {
    const player = document.querySelector('[data-go2-replay]');
    if (!player) return;

    const page = player.closest('.page');
    const audio = player.querySelector('audio');
    const stage = player.querySelector('[data-go2-replay-stage]');
    const inset = stage.querySelector('.go2-presenter-inset');
    const video = inset.querySelector('video');
    const play = player.querySelector('[data-go2-replay-play]');
    const seek = player.querySelector('[data-go2-replay-seek]');
    const time = player.querySelector('[data-go2-replay-time]');
    const mute = player.querySelector('[data-go2-replay-mute]');
    const volume = player.querySelector('[data-go2-replay-volume]');
    const presenters = player.querySelector('[data-go2-replay-presenters]');
    const fullscreen = player.querySelector('[data-go2-replay-fullscreen]');
    const insetPosition = { x: 1, y: 1 };
    let scrubbing = false;
    let buffering = false;
    let drag = null;
    let mediaLoad;

    function formatTime(seconds) {
        const whole = Math.floor(seconds);
        return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
    }

    function updateControls() {
        const ready = Number.isFinite(audio.duration) && audio.duration > 0;
        play.disabled = !ready;
        seek.disabled = !ready;
        if (!ready) return;

        play.textContent = audio.paused ? 'Play' : 'Pause';
        seek.max = String(audio.duration);
        if (!scrubbing) seek.value = String(audio.currentTime);
        const elapsed = formatTime(Number(seek.value));
        const duration = formatTime(audio.duration);
        time.textContent = elapsed + ' / ' + duration;
        seek.setAttribute('aria-valuetext', elapsed + ' of ' + duration);
    }

    function updateVolume() {
        mute.textContent = audio.muted || audio.volume === 0 ? 'Unmute' : 'Mute';
        volume.value = String(audio.muted ? 0 : audio.volume);
    }

    function syncPresenters(force = false) {
        if (inset.hidden || video.readyState === 0) {
            video.pause();
            return;
        }

        if (video.playbackRate !== audio.playbackRate) video.playbackRate = audio.playbackRate;
        const end = Number.isFinite(video.duration) ? video.duration : audio.currentTime;
        const target = Math.min(audio.currentTime, end);
        const drift = Math.abs(video.currentTime - target);
        if (!video.seeking && drift > (force ? .035 : .22)) video.currentTime = target;

        if (audio.paused || audio.seeking || audio.ended || buffering) {
            video.pause();
        } else if (video.paused && !video.seeking) {
            video.play().catch(() => {});
        }
    }

    async function loadMedia(media, signal) {
        if (media.hasAttribute('src')) return;
        const source = media.dataset.replaySrc;
        let blob;
        try {
            blob = await loadSeekableMediaBlob(source, signal);
        } catch {
            // Fall back to native loading when the range probe fails.
        }
        if (signal.aborted || !page.classList.contains('active')) return;
        media.src = blob ? URL.createObjectURL(blob) : source;
        media.dataset.seekState = blob ? 'blob' : 'native';
    }

    const loadObserver = new IntersectionObserver(async ([entry]) => {
        if (!entry.isIntersecting || mediaLoad || !page.classList.contains('active')) return;
        const controller = new AbortController();
        mediaLoad = controller;
        if (!audio.hasAttribute('src')) play.textContent = 'Loading…';
        await Promise.all([loadMedia(audio, controller.signal), loadMedia(video, controller.signal)]);
        if (mediaLoad === controller) mediaLoad = undefined;
        if (audio.hasAttribute('src') && video.hasAttribute('src')) {
            loadObserver.disconnect();
            routeObserver.disconnect();
        }
    }, { rootMargin: '320px' });
    const routeObserver = new MutationObserver(() => {
        if (page.classList.contains('active') || !mediaLoad) return;
        mediaLoad.abort();
        mediaLoad = undefined;
    });
    routeObserver.observe(page, { attributes: true, attributeFilter: ['class'] });
    loadObserver.observe(player);

    play.addEventListener('click', () => {
        if (audio.paused) audio.play().catch(updateControls);
        else audio.pause();
    });
    seek.addEventListener('input', () => {
        scrubbing = true;
        updateControls();
    });
    seek.addEventListener('change', () => {
        scrubbing = false;
        audio.currentTime = Number(seek.value);
        updateControls();
    });
    seek.addEventListener('blur', () => {
        scrubbing = false;
        updateControls();
    });
    mute.addEventListener('click', () => {
        if (audio.volume === 0) audio.volume = 1;
        else audio.muted = !audio.muted;
    });
    volume.addEventListener('input', () => {
        audio.muted = false;
        audio.volume = Number(volume.value);
    });
    presenters.addEventListener('click', () => {
        inset.hidden = !inset.hidden;
        presenters.setAttribute('aria-pressed', String(!inset.hidden));
        if (!inset.hidden) placeInset();
        syncPresenters(true);
    });

    for (const event of ['loadedmetadata', 'durationchange', 'play', 'pause', 'ended', 'timeupdate']) {
        audio.addEventListener(event, updateControls);
    }
    audio.addEventListener('error', () => { play.textContent = 'Audio unavailable'; });
    audio.addEventListener('volumechange', updateVolume);
    audio.addEventListener('waiting', () => {
        buffering = true;
        video.pause();
    });
    audio.addEventListener('playing', () => {
        buffering = false;
        syncPresenters(true);
    });
    for (const event of ['seeking', 'seeked', 'pause', 'ended', 'ratechange']) {
        audio.addEventListener(event, () => syncPresenters(true));
    }
    audio.addEventListener('timeupdate', () => syncPresenters());
    video.addEventListener('loadedmetadata', () => syncPresenters(true));
    video.addEventListener('seeked', () => syncPresenters());

    const options = player.querySelector('.go2-replay-options');
    const optionsButton = options.querySelector('summary');
    const rates = options.querySelectorAll('[data-go2-rate]');

    function closeOptions(returnFocus = false) {
        options.open = false;
        if (returnFocus) optionsButton.focus();
    }

    rates.forEach(button => button.addEventListener('click', () => {
        audio.playbackRate = Number(button.dataset.go2Rate);
        closeOptions(true);
    }));
    audio.addEventListener('ratechange', () => {
        rates.forEach(button => {
            button.setAttribute('aria-pressed', String(audio.playbackRate === Number(button.dataset.go2Rate)));
        });
    });
    document.addEventListener('pointerdown', event => {
        if (options.open && !options.contains(event.target)) closeOptions();
    });
    options.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !options.open) return;
        event.preventDefault();
        event.stopPropagation();
        closeOptions(true);
    });

    const gutter = 10;
    const clamp = value => Math.max(0, Math.min(1, value));

    function travel() {
        return {
            x: Math.max(0, stage.clientWidth - inset.offsetWidth - 2 * gutter),
            y: Math.max(0, stage.clientHeight - inset.offsetHeight - 2 * gutter)
        };
    }

    function placeInset() {
        if (inset.hidden) return;
        const limits = travel();
        inset.style.right = inset.style.bottom = 'auto';
        inset.style.left = gutter + insetPosition.x * limits.x + 'px';
        inset.style.top = gutter + insetPosition.y * limits.y + 'px';
    }

    inset.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        const bounds = inset.getBoundingClientRect();
        drag = { id: event.pointerId, x: event.clientX - bounds.left, y: event.clientY - bounds.top };
        inset.setPointerCapture(event.pointerId);
    });
    inset.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const bounds = stage.getBoundingClientRect();
        const limits = travel();
        insetPosition.x = clamp((event.clientX - bounds.left - drag.x - gutter) / Math.max(1, limits.x));
        insetPosition.y = clamp((event.clientY - bounds.top - drag.y - gutter) / Math.max(1, limits.y));
        placeInset();
    });
    inset.addEventListener('lostpointercapture', () => { drag = null; });
    inset.addEventListener('keydown', event => {
        const movement = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1]
        };

        if (event.key === 'Home') {
            insetPosition.x = insetPosition.y = 1;
        } else if (movement[event.key]) {
            const [x, y] = movement[event.key];
            const limits = travel();
            insetPosition.x = clamp(insetPosition.x + 24 * x / Math.max(1, limits.x));
            insetPosition.y = clamp(insetPosition.y + 24 * y / Math.max(1, limits.y));
        } else {
            return;
        }
        event.preventDefault();
        placeInset();
    });
    new ResizeObserver(placeInset).observe(stage);

    if (player.requestFullscreen && document.fullscreenEnabled) {
        fullscreen.hidden = false;
        fullscreen.addEventListener('click', () => {
            const change = document.fullscreenElement === player ? document.exitFullscreen() : player.requestFullscreen();
            change.catch(() => {});
        });
        document.addEventListener('fullscreenchange', () => {
            fullscreen.textContent = document.fullscreenElement === player ? 'Exit full screen' : 'Full screen';
            placeInset();
        });
    }
})();
