const VALID_PAGES = [
    'home',
    'swarm-tracking',
    'task-scheduling',
    'co2-prediction',
    'ai-robot',
    'portable-vacuum-chamber',
    'thermal-vacuum-control',
    'search-and-rescue',
    'go2-sar-phase-2',
    'pick-and-place',
    'pid-processor-hackathon'
];

const LEGACY_PAGE_ALIASES = {
    project1: 'swarm-tracking',
    project2: 'task-scheduling',
    project3: 'co2-prediction',
    project4: 'ai-robot'
};

const DARK_PAGES = new Set(['swarm-tracking', 'ai-robot']);
// Draft projects remain editable on local previews but are hidden and
// unroutable on the published site until removed from this set.
const DRAFT_PAGES = new Set();
const SHOW_DRAFT_PAGES = (
    window.location.protocol === 'file:' ||
    ['localhost', '127.0.0.1', '0.0.0.0'].includes(window.location.hostname)
);
let updateTvacArchitectureScroll = function() {};

function canonicalPageId(pageId) {
    return LEGACY_PAGE_ALIASES[pageId] || pageId;
}

function isPageAvailable(pageId) {
    return VALID_PAGES.includes(pageId) && (
        SHOW_DRAFT_PAGES || !DRAFT_PAGES.has(pageId)
    );
}

function syncDraftProjectVisibility() {
    document.querySelectorAll('[data-draft-project]').forEach(element => {
        const pageId = element.getAttribute('data-draft-project');
        const isLocalPreviewEntry = element.hasAttribute('data-draft-local-preview');
        element.hidden = DRAFT_PAGES.has(pageId) && (
            !SHOW_DRAFT_PAGES || !isLocalPreviewEntry
        );
    });
}

// Only play media on the visible page so duplicate project previews do not
// download and decode at the same time.
function syncPageVideos(activePage) {
    if (typeof syncVideoPreloads === 'function') syncVideoPreloads(activePage);
    document.querySelectorAll('.page video, .page audio').forEach(video => {
        if (video.closest('.page') !== activePage) {
            video.pause();
            return;
        }

        if (video.hasAttribute('data-page-video') && !(
            video.hasAttribute('data-respect-reduced-motion') &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        )) {
            const playRequest = video.play();
            if (playRequest) playRequest.catch(() => {});
        }
    });
}

// Some local static servers ignore HTTP range requests, which prevents the
// browser from seeking through an otherwise valid MP4. Probe range support
// first; if it is unavailable, use the downloaded file as a Blob so the
// native player can scrub freely.
async function loadSeekableMediaBlob(source, signal) {
    const response = await fetch(source, { signal, headers: { Range: 'bytes=0-1' } });
    if (response.status === 206) {
        await response.body?.cancel();
        return null;
    }
    if (!response.ok) throw new Error('Unable to prepare seekable media.');
    return response.blob();
}

const seekableVideoLoads = new Map();

function prepareSeekableVideo(video) {
    if (video.dataset.seekState) return;

    const source = video.querySelector('source');
    if (!source) return;

    const controller = new AbortController();
    seekableVideoLoads.set(video, controller);
    video.dataset.seekState = 'loading';
    loadSeekableMediaBlob(source.src, controller.signal)
        .then(blob => {
            if (controller.signal.aborted) return;
            if (!blob) {
                video.dataset.seekState = 'native';
                return;
            }

            const wasPlaying = !video.paused;
            const position = video.currentTime;
            video.src = URL.createObjectURL(blob);
            if (position > 0) video.currentTime = position;
            if (wasPlaying) video.play().catch(() => {});
            video.dataset.seekState = 'blob';
        })
        .catch(() => {
            if (controller.signal.aborted) return;
            video.dataset.seekState = 'fallback';
        })
        .finally(() => {
            if (seekableVideoLoads.get(video) === controller) {
                seekableVideoLoads.delete(video);
                if (controller.signal.aborted) delete video.dataset.seekState;
            }
        });
}

function observeSeekableVideos() {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
        entries.forEach(({ target, isIntersecting }) => {
            if (isIntersecting && target.closest('.page.active')) prepareSeekableVideo(target);
        });
    }, { rootMargin: '100px' });
    document.querySelectorAll('video[data-seekable-video]').forEach(video => observer.observe(video));
}

function prepareSeekableVideos(activePage) {
    seekableVideoLoads.forEach((controller, video) => {
        if (activePage.contains(video)) return;
        controller.abort();
        seekableVideoLoads.delete(video);
        delete video.dataset.seekState;
    });
    if (!('IntersectionObserver' in window)) {
        activePage.querySelectorAll('video[data-seekable-video]').forEach(prepareSeekableVideo);
    }
}

// Easter egg: Click logo 5 times to go to LEGO
(function() {
    let clickCount = 0;
    let clickTimer = null;
    const logo = document.getElementById('logo-easter-egg');
    
    logo.addEventListener('click', function(e) {
        clickCount++;
        
        // Reset timer on each click
        clearTimeout(clickTimer);
        clickTimer = setTimeout(function() {
            clickCount = 0;
        }, 1500); // Reset after 1.5 seconds of no clicks
        
        if (clickCount >= 5) {
            e.preventDefault();
            window.location.href = 'https://www.lego.com';
        }
    });
})();

const projectsToggle = document.getElementById('nav-projects');
const projectsDropdown = projectsToggle.closest('.nav-dropdown');

function closeProjectsMenu() {
    projectsToggle.setAttribute('aria-expanded', 'false');
}

projectsToggle.addEventListener('click', () => {
    const isOpen = projectsToggle.getAttribute('aria-expanded') === 'true';
    projectsToggle.setAttribute('aria-expanded', String(!isOpen));
});

document.addEventListener('click', event => {
    if (!projectsDropdown.contains(event.target)) closeProjectsMenu();
});

projectsDropdown.addEventListener('focusout', event => {
    if (!projectsDropdown.contains(event.relatedTarget)) closeProjectsMenu();
});

projectsDropdown.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || projectsToggle.getAttribute('aria-expanded') !== 'true') return;
    projectsToggle.focus();
    closeProjectsMenu();
});

// The sensor anchors match the final overhead frame of the rendered orbit.
const syncRoverShowcase = (() => {
    const showcase = document.querySelector('.sar-showcase');
    const video = showcase.querySelector('.sar-entrance');
    const entrancePoster = video.poster;
    const robot = showcase.querySelector('.sar-robot');
    const runs = showcase.querySelector('.sar-runs');
    const [sensorButton, runButton] = showcase.querySelectorAll('.sar-views button');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let active = false;
    let automatic = false;
    let timer;

    // A map enters the carousel the same way via swipe, buttons or keyboard.
    // Start its cue only when the map is in view and its footage is ready.
    const mapObserver = window.IntersectionObserver && new IntersectionObserver(entries => {
        for (const entry of entries) {
            entry.target.classList.toggle('sar-in-view', entry.intersectionRatio >= .65);
        }
    }, { root: runs, threshold: .65 });
    runs.querySelectorAll('figure').forEach(figure => {
        if (!mapObserver) {
            figure.classList.add('sar-in-view');
            return;
        }
        const image = figure.querySelector('img');
        if (image.naturalWidth) mapObserver.observe(figure);
        else image.addEventListener('load', () => mapObserver.observe(figure), { once: true });
    });

    function loadRuns() {
        runs.querySelectorAll('img[data-run]').forEach(image => {
            if (!image.hasAttribute('src')) image.src = 'Pictures/SAR/' + image.dataset.run + '_world.gif';
        });
    }

    function selectView(showRuns) {
        clearTimeout(timer);
        automatic = false;
        if (showRuns) {
            loadRuns();
            if (runs.inert) runs.scrollLeft = 0;
        }
        showcase.classList.toggle('show-runs', showRuns);
        robot.inert = showRuns;
        runs.inert = !showRuns;
        sensorButton.setAttribute('aria-pressed', String(!showRuns));
        runButton.setAttribute('aria-pressed', String(showRuns));
    }

    function labelRover() {
        showcase.classList.add('sar-labelled');
    }

    function showSensors() {
        selectView(false);
        // Keep the labels aligned when skipping, including halfway through the orbit.
        if (!video.ended) {
            video.poster = video.dataset.overhead;
            video.load();
        }
        labelRover();
    }

    sensorButton.addEventListener('click', showSensors);
    runButton.addEventListener('click', () => {
        video.pause();
        selectView(true);
    });
    function moveRun(step) {
        const items = runs.children;
        const stride = items[1].offsetLeft - items[0].offsetLeft;
        const index = Math.round(runs.scrollLeft / stride);
        const next = (index + step + items.length) % items.length;
        runs.scrollTo({ left: next * stride, behavior: reduced.matches ? 'instant' : 'smooth' });
    }
    showcase.querySelector('.sar-prev').addEventListener('click', () => moveRun(-1));
    showcase.querySelector('.sar-forward').addEventListener('click', () => moveRun(1));
    function settleRover() {
        if (!automatic || showcase.classList.contains('sar-labelled')) return;
        labelRover();
        loadRuns();
        timer = setTimeout(() => selectView(true), 2150);
    }
    video.addEventListener('ended', settleRover);
    function useStill() {
        if (!active || !automatic) return;
        showSensors();
    }
    // Failed sources report a non-bubbling error on the source element.
    video.addEventListener('error', useStill, true);
    reduced.addEventListener?.('change', () => {
        if (active && reduced.matches && runs.inert) showSensors();
    });

    return page => {
        const entering = page.contains(showcase);
        if (entering === active) return;
        active = entering;
        selectView(false);
        if (!active) {
            video.pause();
            return;
        }
        runs.scrollLeft = 0;
        showcase.classList.remove('sar-labelled');
        if (reduced.matches) {
            showSensors();
            return;
        }
        video.poster = entrancePoster;
        video.load();
        automatic = true;
        video.play().catch(() => {
            if (video.paused) useStill();
        });
    };
})();

// Show page function - handles navigation between pages
function showPage(pageId, updateHash = true) {
    // Resolve old numbered links before validating the canonical route.
    pageId = canonicalPageId(pageId);
    if (!isPageAvailable(pageId)) {
        pageId = 'home';
    }
    
    const targetPage = document.getElementById(pageId);

    // Hide all pages and reset animations
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
        page.classList.remove('animate');
    });
    
    if (projectsDropdown.contains(document.activeElement)) projectsToggle.focus();
    closeProjectsMenu();

    // Remove active from all nav items
    document.querySelectorAll('.nav-links .active').forEach(link => {
        link.classList.remove('active');
    });
    
    targetPage.classList.add('active');
    syncRoverShowcase(targetPage);
    syncPageVideos(targetPage);
    prepareSeekableVideos(targetPage);
    
    // Trigger animation restart with a tiny delay
    requestAnimationFrame(() => {
        targetPage.classList.add('animate');
        updateTvacArchitectureScroll();
    });
    
    // Set active nav link
    if (pageId === 'home') {
        document.getElementById('nav-home').classList.add('active');
    } else {
        // For project pages, mark both the dropdown trigger and the specific project
        document.getElementById('nav-projects').classList.add('active');
        document.getElementById('nav-' + pageId).classList.add('active');
    }
    
    // Toggle dark mode for body based on page
    if (DARK_PAGES.has(pageId)) {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }

    // Update URL hash (so users can share/bookmark direct links)
    if (updateHash) {
        window.location.hash = pageId;
    }
    
    // Start at the destination's top without exposing lower media mid-transition.
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
}

// Handle direct links via URL hash
function handleHashChange() {
    // Back from a project can return to the original homepage without a hash.
    const requestedHash = window.location.hash.slice(1) || 'home';
    const pageId = canonicalPageId(requestedHash);

    // Ignore section-level hashes and only handle known page routes.
    if (requestedHash && isPageAvailable(pageId)) {
        showPage(pageId, false);

        // Keep legacy bookmarks working while exposing the descriptive URL.
        if (requestedHash !== pageId) {
            window.history.replaceState(null, '', '#' + pageId);
        }
    } else if (requestedHash && DRAFT_PAGES.has(pageId)) {
        showPage('home', false);
        window.history.replaceState(null, '', '#home');
    }
}

// Check for hash on page load
window.addEventListener('DOMContentLoaded', function() {
    const contact = document.querySelector('#portable-vacuum-chamber .project-footer .container');
    if (contact) document.querySelectorAll('[data-project-contact-footer]').forEach(footer => {
        footer.append(contact.cloneNode(true));
    });
    syncDraftProjectVisibility();
    handleHashChange();
    observeSeekableVideos();

    const activePage = document.querySelector('.page.active');
    if (activePage) syncPageVideos(activePage);
});

// Handle browser back/forward buttons
window.addEventListener('hashchange', handleHashChange);

// Separate the TVAC architecture states as the comparison enters the viewport.
document.addEventListener('DOMContentLoaded', function() {
    const architecture = document.querySelector('.tvac-architecture-grid');
    if (!architecture) return;

    const projectPage = architecture.closest('.page');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animationFrame = null;

    function clamp(value, minimum, maximum) {
        return Math.min(Math.max(value, minimum), maximum);
    }

    function easeInOut(value) {
        return value * value * (3 - (2 * value));
    }

    updateTvacArchitectureScroll = function() {
        if (!projectPage.classList.contains('active')) return;

        if (reducedMotion.matches) {
            architecture.style.setProperty('--tvac-card-left-shift', '0px');
            architecture.style.setProperty('--tvac-card-right-shift', '0px');
            architecture.style.setProperty('--tvac-arrow-opacity', '1');
            architecture.style.setProperty('--tvac-arrow-scale', '1');
            return;
        }

        const bounds = architecture.getBoundingClientRect();
        const animationStart = window.innerHeight * 0.88;
        const animationEnd = window.innerHeight * 0.38;
        const rawProgress = clamp(
            (animationStart - bounds.top) / (animationStart - animationEnd),
            0,
            1
        );
        const separationProgress = easeInOut(rawProgress);
        const arrowProgress = easeInOut(clamp((rawProgress - 0.18) / 0.52, 0, 1));
        const narrowLayout = window.innerWidth <= 700;

        if (narrowLayout) {
            architecture.style.setProperty('--tvac-card-left-shift', '0px');
            architecture.style.setProperty('--tvac-card-right-shift', '0px');
        } else {
            const leftShift = 22 + ((-34 - 22) * separationProgress);
            const rightShift = -22 + ((34 + 22) * separationProgress);
            architecture.style.setProperty('--tvac-card-left-shift', leftShift.toFixed(2) + 'px');
            architecture.style.setProperty('--tvac-card-right-shift', rightShift.toFixed(2) + 'px');
        }

        architecture.style.setProperty('--tvac-arrow-opacity', arrowProgress.toFixed(3));
        architecture.style.setProperty('--tvac-arrow-scale', (0.72 + (0.28 * arrowProgress)).toFixed(3));
    };

    function requestArchitectureUpdate() {
        if (animationFrame !== null) return;

        animationFrame = window.requestAnimationFrame(function() {
            updateTvacArchitectureScroll();
            animationFrame = null;
        });
    }

    window.addEventListener('scroll', requestArchitectureUpdate, { passive: true });
    window.addEventListener('resize', requestArchitectureUpdate);
    reducedMotion.addEventListener('change', requestArchitectureUpdate);
    updateTvacArchitectureScroll();
});

// Scroll indicator click handler
document.addEventListener('DOMContentLoaded', function() {
    const scrollIndicator = document.querySelector('.scroll-indicator');
    if (scrollIndicator) {
        scrollIndicator.addEventListener('click', function() {
            const projectsSection = document.querySelector('.home-projects');
            if (projectsSection) {
                projectsSection.scrollIntoView({ behavior: 'smooth' });
            }
        });
    }

    const jump = document.querySelector('.hackathon-jump');
    if (!jump) return;
    jump.addEventListener('click', () => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        document.getElementById('hackathon-wins-heading').focus({ preventScroll: true });
        jump.closest('section').scrollIntoView({ behavior: reduce ? 'instant' : 'smooth' });
    });

    if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver(([entry]) => {
            jump.classList.toggle('in-view', entry.intersectionRatio >= 0.5);
        }, { threshold: 0.5 });
        observer.observe(jump);
    }
});

// Project sidebar navigation
document.addEventListener('DOMContentLoaded', function() {
    // Smooth scroll for sidebar links
    document.querySelectorAll('.project-nav-item').forEach(link => {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            const targetId = this.getAttribute('data-section');
            const targetElement = document.getElementById(targetId);
            if (targetElement) {
                if (targetElement.matches('details')) {
                    targetElement.open = true;
                    targetElement.querySelector('summary').focus({ preventScroll: true });
                }
                const navHeight = 48; // Height of top nav
                const targetPosition = targetElement.getBoundingClientRect().top + window.pageYOffset - navHeight;
                window.scrollTo({
                    top: targetPosition,
                    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
                });
            }
        });
    });

    // Scroll spy for sidebar
    function updateSidebarActive() {
        const activePage = document.querySelector('.page.active');
        if (!activePage) return;

        const nav = activePage.querySelector('.project-nav');
        if (!nav) return;

        const navItems = nav.querySelectorAll('.project-nav-item');
        const sections = [];
        
        navItems.forEach(item => {
            const sectionId = item.getAttribute('data-section');
            const section = document.getElementById(sectionId);
            if (section) {
                sections.push({ id: sectionId, element: section, navItem: item });
            }
        });

        if (sections.length === 0) return;

        const scrollPosition = window.scrollY + 150; // Offset for better detection
        const windowHeight = window.innerHeight;
        const documentHeight = document.documentElement.scrollHeight;
        
        // Check if we're at the bottom of the page
        const isAtBottom = (window.scrollY + windowHeight) >= (documentHeight - 100);

        // If at bottom, activate the last section
        if (isAtBottom && sections.length > 0) {
            navItems.forEach(item => item.classList.remove('active'));
            sections[sections.length - 1].navItem.classList.add('active');
            return;
        }

        // Find the current section
        let currentSection = sections[0];
        for (let i = sections.length - 1; i >= 0; i--) {
            if (sections[i].element.offsetTop <= scrollPosition) {
                currentSection = sections[i];
                break;
            }
        }

        // Update active states
        navItems.forEach(item => item.classList.remove('active'));
        currentSection.navItem.classList.add('active');
    }

    // Throttled scroll listener
    let scrollTimeout;
    window.addEventListener('scroll', function() {
        if (scrollTimeout) return;
        scrollTimeout = setTimeout(function() {
            updateSidebarActive();
            scrollTimeout = null;
        }, 50);
    });

    // Initial update
    updateSidebarActive();
});

// Reveal the vacuum-chamber workflow in sequence as it enters the viewport.
document.addEventListener('DOMContentLoaded', function() {
    const workflow = document.querySelector('.vacuum-workflow');
    if (!workflow || !('IntersectionObserver' in window)) return;

    const stages = workflow.querySelectorAll('.vacuum-workflow-stage');
    workflow.classList.add('reveal-ready');

    const observer = new IntersectionObserver(function(entries) {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
        });
    }, {
        threshold: 0.15,
        rootMargin: '0px 0px -8% 0px'
    });

    stages.forEach((stage, index) => {
        stage.style.setProperty('--stage-index', index);
        observer.observe(stage);
    });
});

// Cycle the two hackathon photographs without adding extra gallery sections.
document.addEventListener('DOMContentLoaded', function() {
    const image = document.getElementById('hackathon-hero-image');
    const caption = document.getElementById('hackathon-hero-caption');
    if (!image || !caption || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const projectPage = image.closest('.page');
    const slides = [
        {
            src: image.dataset.primarySrc,
            alt: image.dataset.primaryAlt,
            caption: image.dataset.primaryCaption,
            isGroupPhoto: false
        },
        {
            src: image.dataset.secondarySrc,
            alt: image.dataset.secondaryAlt,
            caption: image.dataset.secondaryCaption,
            isGroupPhoto: true
        }
    ];
    let currentSlide = 0;

    window.setInterval(function() {
        if (!projectPage.classList.contains('active') || document.hidden) return;

        image.classList.add('is-changing');
        window.setTimeout(function() {
            currentSlide = (currentSlide + 1) % slides.length;
            const nextSlide = slides[currentSlide];
            image.src = nextSlide.src;
            image.alt = nextSlide.alt;
            caption.textContent = nextSlide.caption;
            image.classList.toggle('is-group-photo', nextSlide.isGroupPhoto);
            image.classList.remove('is-changing');
        }, 280);
    }, 6000);
});

// Load the model and animate the handoff only when the project comes into view.
document.addEventListener('DOMContentLoaded', function() {
    const handoff = document.querySelector('.go2-handoff');
    if (!handoff) return;

    const observer = new IntersectionObserver(function([entry]) {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        import('./go2-handoff.js?v=20261210-2').then(({ initGo2Handoff }) => initGo2Handoff(handoff)).catch(() => {});
    });
    observer.observe(handoff);
});

// Shared full-screen viewer for images on every project detail page.
document.addEventListener('DOMContentLoaded', function() {
    const lightbox = document.getElementById('image-lightbox');
    if (!lightbox) return;

    const lightboxImage = document.getElementById('image-lightbox-image');
    const lightboxCaption = document.getElementById('image-lightbox-caption');
    const closeButton = lightbox.querySelector('.image-lightbox-close');
    const projectImages = document.querySelectorAll('.project-page img');
    let lastTrigger = null;

    function getImageCaption(sourceImage) {
        const imageContainer = sourceImage.closest('.project-media, figure');
        const caption = imageContainer?.querySelector('.project-caption, figcaption');

        return sourceImage.dataset.lightboxCaption ?? (caption?.textContent.trim() || sourceImage.alt);
    }

    function openLightbox(sourceImage) {
        // Keep the victim locations registered to the same map in the shared viewer.
        lightbox.querySelector('.sar-targets')?.remove();
        const targets = sourceImage.closest('.sar-map')?.querySelector('.sar-targets');
        if (targets) lightboxImage.after(targets.cloneNode(true));
        const imageSource = sourceImage.currentSrc || sourceImage.src;
        if (lightboxImage.src !== imageSource) lightboxImage.src = imageSource;
        lightboxImage.alt = sourceImage.alt;
        const caption = getImageCaption(sourceImage);
        lightboxCaption.textContent = caption;
        lightboxCaption.hidden = !caption;
        lastTrigger = sourceImage;
        lightbox.showModal();
    }

    projectImages.forEach(image => {
        image.tabIndex = image.getAttribute('aria-hidden') === 'true' ? -1 : 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-haspopup', 'dialog');
        image.setAttribute('aria-label', `View ${image.alt} full screen`);

        image.addEventListener('click', function() {
            openLightbox(image);
        });

        image.addEventListener('keydown', function(event) {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            openLightbox(image);
        });
    });

    closeButton.addEventListener('click', function() {
        lightbox.close();
    });

    lightbox.addEventListener('click', function(event) {
        if (event.target === lightbox) lightbox.close();
    });

    lightbox.addEventListener('close', function() {
        if (lastTrigger?.isConnected) lastTrigger.focus({ preventScroll: true });
        lastTrigger = null;
    });
});
