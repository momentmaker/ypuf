const PAUSE_MS = 700;
const TRY_AGAIN_MS = 5000;

type Listener = (error: unknown) => void;

/**
 * Saves the latest of something that keeps changing, a moment after it stops. Only one save is on its way at a time, so
 * an older one can never arrive last. When one fails for now, it tries again.
 */
export class LatestSaver<Value> {
  readonly #save: (value: Value) => Promise<unknown>;
  readonly #isTemporary: (error: unknown) => boolean;
  #next: { value: Value } | null = null;
  #sending: { value: Value } | null = null;
  #running: Promise<void> | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #listener: Listener = () => {};

  constructor(save: (value: Value) => Promise<unknown>, isTemporary: (error: unknown) => boolean) {
    this.#save = save;
    this.#isTemporary = isTemporary;
  }

  /** What the database doesn't have yet. */
  get unsaved(): Value | null {
    return (this.#next ?? this.#sending)?.value ?? null;
  }

  /** Hears when something changes, is saved, or fails. */
  listen(listener: Listener): () => void {
    this.#listener = listener;
    return () => {
      if (this.#listener === listener) this.#listener = () => {};
    };
  }

  change(value: Value): void {
    this.#next = { value };
    this.#later(PAUSE_MS);
    this.#listener(null);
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
    if (!this.#next) return;
    this.#sending = this.#next;
    this.#next = null;
    this.#running = this.#send(this.#sending);
    await this.#running;
  }

  async #send(sending: { value: Value }): Promise<void> {
    let failure: unknown = null;
    try {
      await this.#save(sending.value);
    } catch (error) {
      failure = error;
    }
    this.#running = null;
    this.#sending = null;
    if (failure === null) {
      if (this.#next) this.#later(0);
      this.#listener(null);
      return;
    }
    const isNewer = this.#next !== null;
    this.#next ??= sending;
    if (this.#isTemporary(failure)) this.#later(TRY_AGAIN_MS);
    else if (isNewer) this.#later(PAUSE_MS);
    this.#listener(failure);
    throw failure;
  }
}
