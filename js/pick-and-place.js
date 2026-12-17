(() => {
    const page = document.getElementById('pick-and-place');
    const buttons = page.querySelectorAll('.pick-order button');
    const routes = page.querySelectorAll('.pick-route');

    function selectCup(colour) {
        buttons.forEach(button => button.setAttribute('aria-pressed', button.dataset.cup === colour));
        routes.forEach(route => route.classList.toggle('is-selected', route.dataset.cup === colour));
    }
    buttons.forEach(button => button.addEventListener('click', () => selectCup(button.dataset.cup)));
    selectCup('blue');

    // Timings relative to the 24 s cut in the original lab recording.
    const recovery = page.querySelector('.pick-recovery video');
    const caption = page.querySelector('.pick-recovery figcaption');
    const cues = [
        [0, caption.textContent],
        [5.83, 'We pause the routine and move the cup by hand.'],
        [8.17, 'The green cup is now in the middle slot.'],
        [15, 'The UR5 moves to the middle slot.'],
        [18.33, 'It picks up the cup from its new position.'],
        [25.5, 'It moves the cup back to the first slot.'],
        [29.17, 'The green cup is back where it belongs.']
    ];
    recovery.addEventListener('timeupdate', () => {
        const cue = cues.findLast(([time]) => recovery.currentTime >= time);
        if (cue && cue[1] !== caption.textContent) caption.textContent = cue[1];
    });

    // Wait for the example to come into view. A manual pause stays paused.
    if ('IntersectionObserver' in window) {
        const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
        let resume = true;
        const observer = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) {
                if (!recovery.paused) {
                    recovery.pause();
                    resume = true;
                }
            } else if (entry.intersectionRatio >= .55 && resume && !reduceMotion.matches) {
                resume = false;
                recovery.play().catch(() => {});
            }
        }, { threshold: [0, .55] });
        observer.observe(recovery);
    }
})();
