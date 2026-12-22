/**
 * Sound for every page. On unless the visitor has turned it off with the button in the top bar; the choice is
 * remembered between pages. Browsers only let a page make sound after a click, tap or key press, so the sound
 * starts with the first one. The engine (audio.ts) is its own small file, fetched once the page has settled.
 */
import type { Engine } from './audio.ts';

const KEY = 'qilo-sound';
let engine: Engine | null = null, mod: typeof import('./audio.ts') | null = null, fetching: Promise<unknown> | null = null;
let world = 0, woke = navigator.userActivation?.hasBeenActive ?? false;

const fetchEngine = () => (fetching ??= import('./audio.ts').then((m) => (mod = m)));
const stored = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
const store = (v: boolean) => { try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch { /* private mode */ } };
let on = stored();

export type Cue = 'tap' | 'hover' | 'lift' | 'land' | 'read' | 'burst' | 'build' | 'weave' | 'flip';
/** Plays a one-off sound. `arg` is a world index, or the text being woven. */
export function cue(name: Cue, arg?: number | string) { if (on) engine?.cue(name, arg ?? world); }
/** How stirred the sculpture is this frame; drives the rustle of its parts. */
export function stirred(energy: number) { if (on) engine?.stir(energy); }
/** Which sculpture is on the scale; the ambient chord follows it. */
export function setWorld(i: number) { world = i; if (on) engine?.world(i); }

/** Starts the sound. Called inside a gesture when the engine is already here, so every browser allows it. */
function begin(chime: boolean) {
  const go = () => { if (on) (engine ??= mod!.createEngine(world)).start(chime); };
  if (mod) go(); else void fetchEngine().then(go);
}
const button = document.querySelector<HTMLButtonElement>('.sound');
function set(v: boolean, chime: boolean) {
  on = v; store(v); show();
  if (!v) engine?.stop(); else if (woke) begin(chime);
}
function show() {
  button?.setAttribute('aria-pressed', String(on));
  if (button) button.title = on ? 'Turn sound off' : 'Turn sound on';
}
if (button) {
  show();
  // before any gesture the sound is on but not yet playing, so the first press starts it instead of muting it
  button.addEventListener('click', () => { if (on && !woke) { woke = true; begin(true); } else set(!on, true); });
  const GESTURES = ['pointerdown', 'keydown', 'touchend', 'click'] as const;
  const wake = (e: Event) => {
    if (e.target === button || (e.target as Element | null)?.closest?.('.sound')) return; // the button handles itself
    woke = true; GESTURES.forEach((g) => removeEventListener(g, wake, true));
    if (on) begin(false);
  };
  GESTURES.forEach((g) => addEventListener(g, wake, true));
  if (woke && on) begin(false);
  // fetch the engine once the page has loaded and gone quiet, so it is ready for the first gesture
  const soon = () => ('requestIdleCallback' in window ? requestIdleCallback(() => { if (on) void fetchEngine(); }, { timeout: 4000 }) : setTimeout(() => { if (on) void fetchEngine(); }, 1500));
  if (document.readyState === 'complete') soon(); else addEventListener('load', soon, { once: true });
}

// Quiet feedback for controls. Hover ticks only for a real mouse, and never more than one at a time.
let last = 0;
const control = (t: EventTarget | null) => (t as Element | null)?.closest?.('button, .btn, a, summary, select, input[type=submit]');
addEventListener('pointerover', (e) => {
  if (!on || e.pointerType !== 'mouse') return;
  const c = control(e.target), from = control(e.relatedTarget);
  if (!c || c === from || c === button || !c.matches('button, .btn, summary')) return;
  if (e.timeStamp - last > 70) { last = e.timeStamp; cue('hover'); }
}, { passive: true });
addEventListener('click', (e) => { const c = control(e.target); if (c && c !== button) cue('tap'); }, { capture: true, passive: true });
