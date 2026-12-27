// The Windows version shows this page in its own window (desktop/game/Game.cs).
// These are the few things only that window can do; in a browser, desktop is null.
const host = location.hostname === 'seas-of-calamity.example' ? (window as any).chrome?.webview : null;

export const desktop = host ? {
  quit: () => host.postMessage('quit'),
  fullscreen: () => host.postMessage('fullscreen'),
} : null;

if (desktop) addEventListener('keydown', e => {
  if (e.key === 'F11' || (e.key === 'Enter' && e.altKey)) { e.preventDefault(); if (!e.repeat) desktop.fullscreen(); }
});
