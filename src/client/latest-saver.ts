const PAUSE_MS = 700;
const TRY_AGAIN_MS = 5000;

/**
 * Saves the latest of something that keeps changing, a moment after it stops. Only one save is on its way at a time, so
 * an older one can never arrive last. When one fails, it tries again.
 */
export class LatestSaver<Value> {
  readonly #save: (value: Value) => Promise<unknown>;
  readonly #onChange: (error: unknown) => void;
  #next: { value: Value } | null = null;
  #running: Promise<void> | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;

  /** `onChange` hears when something starts, is saved, or fails. */
  constructor(save: (value: Value) => Promise<unknown>, onChange: (error: unknown) => void) {
    this.#save = save;
    this.#onChange = onChange;
  }

  get isSaved(): boolean {
    return this.#next === null && this.#running === null;
  }

  change(value: Value): void {
    this.#next = { value };
    this.#later(PAUSE_MS);
    this.#onChange(null);
  }

  /** Saves what is left right now. Fails when that didn't work. */
  async flush(): Promise<void> {
    clearTimeout(this.#timer);
    await this.#running?.catch(() => {});
    while (this.#next) await this.#run();
  }

  #later(wait: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      // The one on its way comes back here for the rest.
      if (!this.#running) this.#run().catch(() => {});
    }, wait);
  }

  async #run(): Promise<void> {
    const { next } = { next: this.#next };
    if (!next) return;
    this.#next = null;
    this.#running = this.#send(next);
    await this.#running;
  }

  async #send(next: { value: Value }): Promise<void> {
    try {
      await this.#save(next.value);
      this.#running = null;
      this.#onChange(null);
      if (this.#next) this.#later(0);
    } catch (error) {
      this.#running = null;
      this.#next ??= next;
      this.#later(TRY_AGAIN_MS);
      this.#onChange(error);
      throw error;
    }
  }
}
