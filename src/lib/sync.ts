import type { Shift } from "./types";

// Keeps one shift's books in step with the server (2026-12-13, shared crew accounts).
//
// The screen shows the last copy the server confirmed with every change still waiting
// applied on top, so a tap shows at once. Changes go up one at a time. If someone else
// saved first, the change is run again on their newer copy (changes are functions of the
// books, so nothing they did is lost). A change the server refuses is dropped with a
// message; a change that can't reach the server waits and goes up when the phone is back.

export type Change = (s: Shift) => Shift;

export interface Saved {
  doc: Shift;
  version: number;
}

export interface Remote {
  load(): Promise<Saved>;
  save(doc: Shift, version: number): Promise<number>;
}

/** What went wrong with a save, in the three ways the sync treats differently. */
export type SaveProblem = { kind: "stale" } | { kind: "refused"; message: string } | { kind: "offline" };

export class SyncedShift {
  private server: Saved;
  private queue: Change[] = [];
  private running = false;
  private listeners = new Set<() => void>();
  private cached: Shift | null = null;
  /** A refused change, said once in words a person can act on. */
  note = "";
  /** Changes waiting because the phone couldn't reach the server. */
  waiting = false;

  constructor(
    first: Saved,
    private remote: Remote,
    private classify: (e: unknown) => SaveProblem,
  ) {
    this.server = first;
  }

  get version(): number {
    return this.server.version;
  }

  /** The books as this phone should show them. */
  view(): Shift {
    if (!this.cached) this.cached = this.queue.reduce((d, c) => c(d), this.server.doc);
    return this.cached;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.cached = null;
    for (const fn of this.listeners) fn();
  }

  update(change: Change): Promise<void> {
    this.queue.push(change);
    this.note = "";
    this.emit();
    return this.run();
  }

  /** A newer copy arrived (another phone saved). */
  receive(fresh: Saved) {
    if (fresh.version <= this.server.version) return;
    this.server = fresh;
    this.emit();
  }

  /** Pull the latest copy, and send anything that was waiting. */
  async refresh(): Promise<void> {
    try {
      this.receive(await this.remote.load());
    } catch {
      return;
    }
    if (this.queue.length) await this.run();
  }

  /** Resolves once every change made so far has reached the server (true), or gave up (false). */
  async settled(timeoutMs = 15_000): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    while (this.running || this.queue.length) {
      if (this.waiting || Date.now() > end) return false;
      await new Promise((r) => setTimeout(r, 200));
    }
    return !this.note;
  }

  clearNote() {
    this.note = "";
    this.emit();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.waiting = false;
    try {
      let tries = 0;
      while (this.queue.length) {
        const change = this.queue[0];
        const next = change(this.server.doc);
        if (next === this.server.doc) {
          this.queue.shift();
          continue;
        }
        try {
          const version = await this.remote.save(next, this.server.version);
          this.server = { doc: next, version };
          this.queue.shift();
          tries = 0;
        } catch (e) {
          const p = this.classify(e);
          if (p.kind === "offline") {
            this.waiting = true;
            break;
          }
          if (p.kind === "stale" && ++tries <= 5) {
            try {
              this.server = await this.remote.load();
            } catch {
              this.waiting = true;
              break;
            }
            continue;
          }
          this.queue.shift();
          tries = 0;
          this.note = p.kind === "refused" ? p.message : "Someone else kept changing this. Try again.";
          try {
            this.server = await this.remote.load();
          } catch {
            // Keep the last copy; the next refresh catches up.
          }
        }
        this.emit();
      }
    } finally {
      this.running = false;
      this.emit();
    }
  }
}
