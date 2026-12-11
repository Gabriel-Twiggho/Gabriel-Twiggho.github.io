import * as THREE from 'three';
import { loadGo2 } from '../go2-sar-presentation/model/go2.js';

async function createGo2View(canvas) {
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
    if (!context) return null;

    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const camera = new THREE.PerspectiveCamera(29, 1, 0.02, 20);
    camera.up.set(0, 0, 1);
    camera.position.set(1.1, -1.2, .73);
    camera.lookAt(.025, 0, .18);

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#bab0cf', 2.2));
    const key = new THREE.DirectionalLight('#fff7ef', 2.9);
    key.position.set(1, -1.6, 2.4);
    const fill = new THREE.DirectionalLight('#e0d8fc', 1.4);
    fill.position.set(-1.5, 1.5, 1);
    scene.add(key, fill);

    const { dog, legs, standingAngle } = await loadGo2();
    const standingHeight = dog.position.z;
    scene.add(dog);

    function resize() {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    function draw(time) {
        const gait = time * 4.8;
        dog.rotation.z = .32 + .22 * Math.sin(time * .82);
        dog.position.z = standingHeight + .009 * Math.sin(2 * gait);
        for (const { thigh, pair } of legs) {
            thigh.rotation.y = standingAngle + pair * .14 * Math.sin(gait);
        }
        renderer.render(scene, camera);
    }

    return { draw, resize };
}

function setupScrollReveal(section) {
    const workflow = section.querySelector('.go2-workflow');
    const wideMotion = window.matchMedia('(min-width: 701px) and (prefers-reduced-motion: no-preference)');
    let frame = 0;

    // Use the TVAC architecture comparison's viewport thresholds and easing.
    const clamp = value => Math.min(1, Math.max(0, value));
    const ease = value => value * value * (3 - 2 * value);

    function update() {
        frame = 0;
        if (!wideMotion.matches || !section.getClientRects().length) return;

        const bounds = workflow.getBoundingClientRect();
        const start = window.innerHeight * .88;
        const end = window.innerHeight * .38;
        const rawProgress = clamp((start - bounds.top) / (start - end));
        const separation = ease(rawProgress);
        const arrow = ease(clamp((rawProgress - .18) / .52));
        const available = Math.max(0, (document.documentElement.clientWidth - bounds.width) / 2 - 8);
        const outward = Math.min(34, available);
        const shift = 24 - (24 + outward) * separation;

        workflow.style.setProperty('--go2-card-shift', shift.toFixed(2) + 'px');
        workflow.style.setProperty('--go2-arrow-reveal', arrow.toFixed(3));
        workflow.style.setProperty('--go2-arrow-scale', (.72 + .28 * arrow).toFixed(3));
    }

    function requestUpdate() {
        if (!frame) frame = requestAnimationFrame(update);
    }

    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate);
    wideMotion.addEventListener('change', requestUpdate);
    update();
}

export function initGo2Handoff(section) {
    setupScrollReveal(section);
    const canvas = section.querySelector('[data-go2-model]');
    const video = section.querySelector('video');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let view;
    let visible = false;
    let elapsed = 0;
    let lastFrame = 0;
    let frameId = 0;

    function render(now) {
        if (lastFrame) elapsed += Math.min(now - lastFrame, 50) / 1000;
        lastFrame = now;
        view.draw(elapsed);
        frameId = requestAnimationFrame(render);
    }

    function updateMotion() {
        const playing = visible && !document.hidden && !reducedMotion.matches && !video.paused;
        section.classList.toggle('is-playing', playing);

        if (view && playing && !frameId) {
            frameId = requestAnimationFrame(render);
        } else if (!playing && frameId) {
            cancelAnimationFrame(frameId);
            frameId = 0;
            lastFrame = 0;
        }
    }

    function updatePlayback() {
        const shouldPlay = visible && !document.hidden && !reducedMotion.matches;
        video.autoplay = shouldPlay;
        if (shouldPlay) {
            video.play().catch(() => {});
        } else {
            video.pause();
        }
        updateMotion();
    }

    video.addEventListener('play', updateMotion);
    video.addEventListener('pause', updateMotion);
    document.addEventListener('visibilitychange', updatePlayback);
    reducedMotion.addEventListener('change', updatePlayback);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        updatePlayback();
    }).observe(section);

    createGo2View(canvas).then(modelView => {
        if (!modelView) return;
        view = modelView;
        function updateSize() {
            if (!view || !canvas.clientWidth || !canvas.clientHeight) return;
            view.resize();
            view.draw(elapsed);
            canvas.parentElement.classList.add('is-ready');
        }
        new ResizeObserver(updateSize).observe(canvas);
        updateSize();
        updateMotion();
    }).catch(() => {
        // Keep the presentation's still model visible if 3D assets fail to load.
    });

    canvas.addEventListener('webglcontextlost', () => {
        cancelAnimationFrame(frameId);
        frameId = 0;
        view = null;
        canvas.parentElement.classList.remove('is-ready');
    });
}
