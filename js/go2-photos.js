document.addEventListener('DOMContentLoaded', function () {
    const gallery = document.querySelector('.go2-gallery');
    if (!gallery) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const lightbox = document.getElementById('image-lightbox');
    let galleryVisible = false;
    let animation = 0;
    let previousTime = 0;

    function addPointerDrag(state) {
        const { strip } = state;
        let gesture = null;
        let suppressClick = false;

        function nearEdge(event, image) {
            const bounds = image.getBoundingClientRect();
            const edge = Math.min(32, bounds.width * .14, bounds.height * .2);
            const x = event.clientX - bounds.left;
            const y = event.clientY - bounds.top;
            return x < edge || x > bounds.width - edge || y < edge || y > bounds.height - edge;
        }

        strip.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            suppressClick = false;
            if (event.pointerType === 'touch') return;
            const image = event.target.closest('img');
            if (!image) return;
            gesture = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                scroll: strip.scrollLeft,
                edge: nearEdge(event, image),
                moved: false
            };
            if (gesture.edge) strip.setPointerCapture(event.pointerId);
        });
        strip.addEventListener('pointermove', event => {
            if (event.pointerType === 'touch') return;
            const image = event.target.closest('img');
            strip.classList.toggle('is-drag-edge', Boolean(image && nearEdge(event, image)));
            if (!gesture || gesture.id !== event.pointerId) return;

            const dx = event.clientX - gesture.x;
            gesture.moved ||= Math.hypot(dx, event.clientY - gesture.y) > 5;
            if (!gesture.edge || !gesture.moved) return;
            state.dragging = true;
            state.position = null;
            strip.classList.add('is-dragging');
            const target = gesture.scroll - dx;
            const cycle = state.cycle;
            strip.scrollLeft = cycle && !reducedMotion.matches
                ? (target % cycle + cycle) % cycle
                : target;
        });
        strip.addEventListener('pointerleave', () => strip.classList.remove('is-drag-edge'));

        function finish(event) {
            if (!gesture || gesture.id !== event.pointerId) return;
            suppressClick = gesture.edge || gesture.moved;
            state.dragging = false;
            state.position = null;
            state.resumeAt = performance.now() + 1800;
            strip.classList.remove('is-dragging');
            gesture = null;
        }

        for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
            strip.addEventListener(event, finish);
        }
        strip.addEventListener('click', event => {
            if (!suppressClick || event.detail === 0) return;
            suppressClick = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);
        strip.addEventListener('dragstart', event => event.preventDefault());
    }

    const strips = Array.from(gallery.querySelectorAll('.go2-photo-strip'), strip => {
        const track = strip.querySelector('.go2-photo-track');
        const photos = track.querySelector('.go2-photo-set');
        const originals = photos.querySelectorAll('img');
        const opening = photos.querySelectorAll('[data-go2-start]');
        const state = {
            strip,
            centerOpening,
            speed: strip.dataset.go2Direction === 'right' ? -26 : 26,
            cycle: 0,
            position: null,
            resumeAt: opening.length ? Infinity : 0,
            dragging: false
        };

        function centerOpening() {
            if (!opening.length || !strip.clientWidth) return;
            const left = opening[0].getBoundingClientRect().left;
            const right = opening[opening.length - 1].getBoundingClientRect().right;
            strip.scrollLeft += (left + right - strip.clientWidth) / 2 - strip.getBoundingClientRect().left;
            state.position = null;
        }

        // The upper rows may be visible for a while before this one arrives.
        if (opening.length) {
            const reveal = new IntersectionObserver(([entry]) => {
                if (entry.intersectionRatio >= .5 && state.resumeAt === Infinity) {
                    centerOpening();
                    state.resumeAt = performance.now() + 1800;
                }
            }, { threshold: .5 });
            reveal.observe(strip);
        }

        function repeatPhotos() {
            const repeat = photos.cloneNode(true);
            repeat.classList.add('go2-photo-mirror');
            repeat.setAttribute('aria-hidden', 'true');
            repeat.querySelectorAll('img').forEach((copy, photoIndex) => {
                // Repeat tiles are pointer targets. Keyboard users reach the original photos.
                for (const attribute of ['role', 'aria-label', 'aria-haspopup', 'tabindex']) {
                    copy.removeAttribute(attribute);
                }
                copy.alt = '';
                copy.addEventListener('click', () => {
                    const original = originals[photoIndex];
                    const offset = original.getBoundingClientRect().left - strip.getBoundingClientRect().left;
                    strip.scrollLeft += offset - (strip.clientWidth - original.clientWidth) / 2;
                    state.position = null;
                    original.click();
                });
            });
            track.append(repeat);
        }

        // A complete set must always follow the visible area so the wrap is seamless.
        const resizeObserver = new ResizeObserver(() => {
            const cycle = photos.getBoundingClientRect().width;
            if (!cycle || !strip.clientWidth) {
                if (opening.length) state.resumeAt = Infinity;
                return;
            }
            state.cycle = cycle;
            state.position = null;
            const sets = 1 + Math.ceil(strip.clientWidth / cycle);
            while (track.children.length < sets) repeatPhotos();
            while (track.children.length > sets) track.lastElementChild.remove();
            if (state.resumeAt === Infinity || reducedMotion.matches) centerOpening();
        });
        resizeObserver.observe(photos);
        resizeObserver.observe(strip);

        const hold = () => { state.resumeAt = performance.now() + 1800; };
        for (const event of ['wheel', 'pointerdown', 'pointerup', 'pointercancel']) {
            strip.addEventListener(event, hold, { passive: true });
        }
        addPointerDrag(state);
        return state;
    });

    function animate(time) {
        const seconds = previousTime ? Math.min(time - previousTime, 120) / 1000 : 0;
        previousTime = time;
        for (const state of strips) {
            const { strip, cycle } = state;
            if (!cycle || state.dragging || time < state.resumeAt || strip.matches(':hover, :focus-within')) {
                state.position = null;
                continue;
            }
            const position = state.position ?? strip.scrollLeft;
            state.position = (position + state.speed * seconds + cycle) % cycle;
            strip.scrollLeft = state.position;
        }
        animation = requestAnimationFrame(animate);
    }

    function syncMotion() {
        const playing = !reducedMotion.matches && !document.hidden && !lightbox?.open;
        if (playing && galleryVisible && !animation) {
            animation = requestAnimationFrame(animate);
        } else if ((!playing || !galleryVisible) && animation) {
            cancelAnimationFrame(animation);
            animation = 0;
            previousTime = 0;
            strips.forEach(state => { state.position = null; });
        }
    }

    document.addEventListener('visibilitychange', syncMotion);
    reducedMotion.addEventListener('change', () => {
        if (reducedMotion.matches) strips.forEach(({ strip, centerOpening }) => {
            strip.scrollLeft = 0;
            centerOpening();
        });
        syncMotion();
    });
    if (lightbox) new MutationObserver(syncMotion).observe(lightbox, { attributeFilter: ['open'] });

    const visibilityObserver = new IntersectionObserver(([entry]) => {
        galleryVisible = entry.isIntersecting;
        syncMotion();
    });
    visibilityObserver.observe(gallery);
    syncMotion();
});
