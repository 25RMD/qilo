/** Work that pauses at every `yield`: either done in short slices between frames, or finished at once if it is needed now. */
export class Job<T> {
  private steps: Generator<void, T>;
  private result: { value: T } | null = null;
  constructor(steps: Generator<void, T>) { this.steps = steps; }
  private step() { const r = this.steps.next(); if (r.done) this.result = { value: r.value }; }
  now(): T { while (!this.result) this.step(); return this.result.value; }
  async soon(slice = 5): Promise<T> {
    while (!this.result) {
      const until = performance.now() + slice;
      while (!this.result && performance.now() < until) this.step();
      if (!this.result) await new Promise<void>((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0))));
    }
    return this.result.value;
  }
}
