// Warm only small, opt-in previews, one at a time.
const syncVideoPreloads = (() => {
    if (!window.IntersectionObserver || !window.AbortController || !window.fetch ||
        !['http:', 'https:'].includes(location.protocol)) return () => {};

    const media = [...document.querySelectorAll('.page video, .page audio')];
    const visible = new Set();
    const waiting = new WeakSet();
    const completed = new Set();
    const presenters = new Set();
    const suspended = new Map();
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const reducedData = matchMedia('(prefers-reduced-data: reduce)');
    const connection = navigator.connection;
    const maxPreviewBytes = 2 * 1024 * 1024;
    let activePage;
    let activeSources = new Set();
    let timer;
    let request;

    function sourceUrl(video) {
        const source = video.querySelector('source')?.src || suspended.get(video)?.source?.src || video.dataset.src;
        return source && new URL(source, document.baseURI).href;
    }

    const candidates = media.filter(video => video.hasAttribute('data-prefetch-video'))
        .map(sourceUrl).filter(url => url && new URL(url).origin === location.origin);

    function hasPlaybackBuffer(element) {
        if (element.seeking || waiting.has(element) || element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
            return false;
        }
        const position = element.currentTime;
        const required = Math.min(8 * element.playbackRate, element.duration - position);
        for (let index = 0; index < element.buffered.length; index++) {
            if (element.buffered.start(index) <= position && element.buffered.end(index) - position + .05 >= required) {
                return true;
            }
        }
        return false;
    }

    function canPrefetch() {
        if (presenters.size || !activePage || document.hidden || !navigator.onLine || connection?.saveData ||
            reducedMotion.matches || reducedData.matches) return false;

        return !media.some(element => activePage.contains(element) &&
            (visible.has(element) || element.tagName === 'AUDIO') &&
            !element.error && (element.seeking || (!element.paused && !element.ended)) &&
            !hasPlaybackBuffer(element));
    }

    function stop() {
        clearTimeout(timer);
        timer = undefined;
        request?.abort();
    }

    function nextPreview() {
        return candidates.find(url => !completed.has(url) && !activeSources.has(url));
    }

    function schedule() {
        if (!canPrefetch()) {
            stop();
        } else if (!timer && !request && nextPreview()) {
            timer = setTimeout(prefetch, 1200);
        }
    }

    async function prefetch() {
        timer = undefined;
        if (!canPrefetch()) return;
        const url = nextPreview();
        if (!url) return;

        const controller = new AbortController();
        request = controller;
        try {
            const response = await fetch(url, {
                cache: 'force-cache',
                priority: 'low',
                signal: controller.signal
            });
            const size = Number(response.headers.get('Content-Length'));
            if (response.ok && size > 0 && size <= maxPreviewBytes) {
                await response.arrayBuffer();
            } else {
                await response.body?.cancel();
            }
            completed.add(url);
        } catch {
            // A cancelled preview can be tried again when foreground media has caught up.
            if (!controller.signal.aborted) completed.add(url);
        } finally {
            request = undefined;
            schedule();
        }
    }

    // A separate X2 window can be visible alongside the homepage on a laptop.
    // Suspend automatic previews only. Never start a video that was already paused.
    function syncPresentation() {
        if (presenters.size) {
            for (const video of media) {
                if (!video.hasAttribute('data-page-video') || video.paused || video.ended) continue;
                const entry = suspended.get(video) || { time: video.currentTime };
                suspended.set(video, entry);
                video.pause();
                // Even preload="none" may keep buffering after play(). Detach the
                // source before resetting a pending request so it cannot restart.
                const source = video.querySelector('source');
                if (source && video.networkState === video.NETWORK_LOADING) {
                    entry.source = source;
                    source.remove();
                    video.load();
                }
            }
        } else if (!document.hidden) {
            for (const [video, { time, source }] of suspended) {
                if (source) video.prepend(source);
                if (!activePage?.contains(video) || !video.paused) continue;
                if (time && source) video.currentTime = time;
                video.play().catch(() => {});
            }
            suspended.clear();
        }
        schedule();
    }
    if (window.BroadcastChannel) {
        const channel = new BroadcastChannel('x2-live-cues');
        channel.onmessage = ({ data }) => {
            if (!Number.isFinite(data?.stage) || typeof data.presenting !== 'boolean') return;
            if (data.presenting) presenters.add(data.stage);
            else presenters.delete(data.stage);
            syncPresentation();
        };
        window.addEventListener('pageshow', () => channel.postMessage('stage-status'));
        channel.postMessage('stage-status');
    }
    const observer = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
            if (isIntersecting) visible.add(target);
            else visible.delete(target);
        }
        schedule();
    });
    for (const element of media) {
        if (element.tagName === 'VIDEO') observer.observe(element);
        element.addEventListener('waiting', () => {
            waiting.add(element);
            schedule();
        });
        for (const event of ['playing', 'pause', 'ended', 'emptied']) {
            element.addEventListener(event, () => {
                waiting.delete(element);
                schedule();
            });
        }
        element.addEventListener('play', syncPresentation);
        for (const event of ['progress', 'timeupdate', 'seeking', 'seeked', 'ratechange', 'error']) {
            element.addEventListener(event, schedule, true);
        }
    }
    document.addEventListener('visibilitychange', syncPresentation);
    window.addEventListener('online', schedule);
    window.addEventListener('offline', schedule);
    connection?.addEventListener?.('change', schedule);
    reducedMotion.addEventListener?.('change', schedule);
    reducedData.addEventListener?.('change', schedule);

    return page => {
        if (activePage === page) return;
        stop();
        activePage = page;
        activeSources = new Set(media.filter(element => page.contains(element)).map(sourceUrl));
        schedule();
    };
})();
