// Fullscreen plus a landscape lock. iPhone Safari offers neither to a web page, so there
// the game goes fullscreen only when opened from the home screen (see the manifest).

const root = document.documentElement;

export function supported() {
  return Boolean(root.requestFullscreen || root.webkitRequestFullscreen);
}

export function active() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

// Opened from the home screen: already fullscreen, nothing to offer.
export function standalone() {
  return window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
}

// Must run inside a tap handler: browsers refuse fullscreen without a user gesture.
export async function enter() {
  if (!supported() || active()) return;
  try {
    if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
    else root.webkitRequestFullscreen();
    await screen.orientation?.lock?.('landscape');
  } catch {
    /* refused or unsupported; the game still works windowed */
  }
}

export async function exit() {
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else document.webkitExitFullscreen?.();
  } catch {
    /* already windowed */
  }
}

export function onChange(fn) {
  document.addEventListener('fullscreenchange', fn);
  document.addEventListener('webkitfullscreenchange', fn);
}
