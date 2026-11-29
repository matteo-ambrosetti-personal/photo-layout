type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

/** A tiny promise-based pool of identical workers. */
export class WorkerPool<Req, Res> {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: { req: Req; transfer: Transferable[]; p: Pending }[] = [];
  private pending = new Map<number, Pending>();
  private busy = new Map<Worker, number>();
  private seq = 0;

  constructor(private factory: () => Worker, private size: number) {}

  run(req: Req, transfer: Transferable[] = []): Promise<Res> {
    return new Promise<Res>((resolve, reject) => {
      this.queue.push({ req, transfer, p: { resolve: resolve as (v: unknown) => void, reject } });
      this.pump();
    });
  }

  private spawn(): Worker {
    const w = this.factory();
    w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const p = this.pending.get(e.data.id);
      this.pending.delete(e.data.id);
      this.busy.delete(w);
      this.idle.push(w);
      if (p) e.data.ok ? p.resolve(e.data.result) : p.reject(new Error(e.data.error));
      this.pump();
    };
    w.onerror = (e) => {
      const id = this.busy.get(w);
      const p = id !== undefined ? this.pending.get(id) : undefined;
      if (id !== undefined) this.pending.delete(id);
      this.busy.delete(w);
      this.workers = this.workers.filter((x) => x !== w);
      w.terminate();
      p?.reject(new Error(e.message || 'Worker crashed (the image may be too large for memory)'));
      this.pump();
    };
    this.workers.push(w);
    return w;
  }

  private pump() {
    while (this.queue.length) {
      let w = this.idle.pop();
      if (!w && this.workers.length < this.size) w = this.spawn();
      if (!w) return;
      const job = this.queue.shift()!;
      const id = ++this.seq;
      this.pending.set(id, job.p);
      this.busy.set(w, id);
      w.postMessage({ id, req: job.req }, job.transfer);
    }
  }

  get queued(): number {
    return this.queue.length + this.pending.size;
  }

  terminate() {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.idle = [];
    for (const p of this.pending.values()) p.reject(new Error('Cancelled'));
    for (const j of this.queue) j.p.reject(new Error('Cancelled'));
    this.pending.clear();
    this.queue = [];
  }
}
