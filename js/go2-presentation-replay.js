(() => {
    const player = document.querySelector('[data-go2-replay]');
    if (!player) return;

    const frame = player.querySelector('iframe');
    const audio = player.querySelector('audio');
    const presentation = new URL('go2-sar-presentation/', document.baseURI);
    const trim = 57;
    // Times are on the recording clock so they can be checked against the practice footage.
    const cues = [
        ['0:57', ''],
        ['1:05', 'why'],
        ['1:17', 'overview', 0],
        ['1:30', 'overview', 1],
        ['1:31.35', 'overview', 1, 'zoom'],
        ['1:32', 'mission', 1],
        ['1:45', 'mission', 2],
        ['2:01', 'mission', 3],
        ['2:08', 'mission', 4],
        ['2:14', 'mission', 5],
        ['2:23.4', 'mission', 6],
        ['2:28.85', 'mission', 6, 'depart'],
        ['2:30', 'overview', 2],
        ['2:43', 'odometry', 0],
        ['2:54', 'odometry', 1],
        ['3:12.5', 'odometry', 2],
        ['3:33', 'odometry', 3],
        ['3:41', 'odometry', 4],
        ['4:13', 'odometry', 5],
        ['4:41', 'odometry', 6],
        ['5:23', 'slam', 0],
        ['5:42.75', 'slam', 1],
        ['5:43.85', 'slam', 2],
        ['5:48.7', 'slam', 3],
        ['5:50.1', 'slam', 4],
        ['5:59.35', 'slam', 5],
        ['5:59.8', 'slam', 6],
        ['6:02.7', 'slam', 7],
        ['6:13.8', 'slam', 8],
        ['6:21.5', 'nav', 0],
        ['6:34.7', 'nav', 1],
        ['6:53.1', 'nav', 1, 'smooth'],
        ['6:56', 'nav', 2],
        ['7:13', 'nav', 2, 'mppi'],
        ['7:55', 'nav', 3],
        ['8:07', 'nav', 4],
        ['8:21.25', 'nav', 4, 'tune'],
        ['8:46', 'nav', 5],
        ['9:20', 'nav', 6],
        ['9:47', 'nav', 7],
        ['10:07', 'exploration', 0],
        ['10:27', 'exploration', 1],
        ['10:35', 'exploration', 2],
        ['10:40', 'mission-plan', 0],
        ['11:00', 'mission-plan', 1],
        ['11:26', 'mission-plan', 2],
        ['11:34', 'mission-plan', 3],
        ['11:49', 'mission-plan', 4],
        ['11:51', 'mission-plan', 5],
        ['12:04', 'mission-plan', 5, 1],
        ['12:15', 'mission-plan', 5, 2],
        ['12:36', 'mission-plan', 5, 3],
        ['12:53', 'thanks']
    ].map(([sourceTime, page, step = 0, action = null]) => {
        const [minutes, seconds] = sourceTime.split(':').map(Number);
        return { time: minutes * 60 + seconds - trim, page, step, action };
    });
    let stepCue = cues[0];
    for (const cue of cues) {
        if (cue.action === null) stepCue = cue;
        cue.stepStart = stepCue.time;
    }

    let chapter = '';
    let applied = -1;
    let revision = 0;
    const warmed = new Set();

    function urlFor(cue) {
        const url = new URL(cue.page ? cue.page + '/index.html' : 'index.html', presentation);
        url.searchParams.set('replay', '1');
        if (cue.page === 'why') url.searchParams.set('v', '2d');
        return url;
    }

    function warmNextChapter(index) {
        const next = cues.slice(index + 1).find(cue => cue.page !== chapter);
        if (!next || warmed.has(next.page)) return;
        warmed.add(next.page);
        fetch(urlFor(next), { cache: 'force-cache', priority: 'low' }).catch(() => {});
    }

    function followPlayhead(rebuild = false) {
        if (audio.seeking) return;
        const index = Math.max(0, cues.findLastIndex(cue => cue.time <= audio.currentTime));
        const cue = cues[index];
        const view = frame.contentWindow;
        if (!view) return;

        if (cue.page !== chapter || rebuild) {
            chapter = cue.page;
            applied = -1;
            const url = urlFor(cue);
            if (rebuild) url.searchParams.set('seek', ++revision);
            if (chapter && chapter !== 'why' && chapter !== 'thanks') url.hash = String(cue.step);
            view.location.replace(url);
        } else if (applied !== index && view.location.pathname === urlFor(cue).pathname && view.go2ReplayApply) {
            view.go2ReplayApply(cue.step, cue.action, audio.currentTime - cue.time, audio.currentTime - cue.stepStart);
            applied = index;
        }
        if (!audio.paused) warmNextChapter(index);
    }

    frame.addEventListener('load', () => followPlayhead());
    window.addEventListener('message', event => {
        if (event.origin === location.origin && event.source === frame.contentWindow && event.data === 'go2-replay-ready') {
            followPlayhead();
        }
    });
    audio.addEventListener('timeupdate', () => followPlayhead());
    audio.addEventListener('play', () => followPlayhead());
    audio.addEventListener('pause', () => followPlayhead());
    audio.addEventListener('seeked', () => followPlayhead(true));
    audio.addEventListener('ended', () => followPlayhead());

})();
