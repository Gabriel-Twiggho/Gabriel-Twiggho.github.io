const HANDOFF_KEY = 'sar-slam-to-navigation';
export const ARROW_SCALE = 2.65;

export function createHandoff(heading) {
  const cover = document.createElement('div');
  cover.className = 'nav-handoff';
  cover.setAttribute('aria-hidden', 'true');
  cover.style.setProperty('--heading', `${heading}rad`);
  cover.style.setProperty('--arrow-scale', ARROW_SCALE);

  const anchor = document.createElement('div');
  anchor.className = 'nav-handoff-anchor';
  const arrow = document.createElement('div');
  arrow.className = 'nav-handoff-arrow';
  anchor.append(arrow);
  cover.append(anchor);
  document.body.append(cover);
  return { cover, anchor, arrow };
}

export function saveHandoff(heading) {
  try {
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ heading, time: Date.now() }));
  } catch {
    // Navigation works even when the browser blocks session storage.
  }
}

export function takeHandoff() {
  try {
    const handoff = JSON.parse(sessionStorage.getItem(HANDOFF_KEY));
    sessionStorage.removeItem(HANDOFF_KEY);
    if (!handoff || !document.referrer || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const from = new URL(document.referrer);
    const age = Date.now() - handoff.time;
    if (from.origin === location.origin && from.pathname.endsWith('/slam/index.html') &&
        age >= 0 && age < 5000 && Number.isFinite(handoff.heading)) return handoff.heading;
  } catch {
    // A direct visit or blocked storage simply opens on the full map.
  }
  return null;
}
