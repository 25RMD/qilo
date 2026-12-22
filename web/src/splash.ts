/** Talks to the splash, which runs inline from partials/splash.js so it is on screen before this file arrives. */
interface Splash { rolling: Promise<void>; progress(n: number): void; finish(): Promise<void> }
const splash = (window as unknown as { __splash?: Splash }).__splash;

/** True when this visit opened on the splash. */
export const arriving = !!splash;
/** Resolves once the splash is really on screen, so heavy work can start without holding it up. */
export const rolling = splash?.rolling ?? Promise.resolve();
/** Report how far loading has come, 0 to 100. */
export const progress = (n: number) => splash?.progress(n);
/** Complete the count; resolves as the mark's eye opens, so the hero can begin at that moment. */
export const finish = () => splash?.finish() ?? Promise.resolve();
