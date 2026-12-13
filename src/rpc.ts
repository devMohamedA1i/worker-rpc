export interface RpcRequest { id: string; method: string; params?: unknown }
export interface RpcResponse { id: string; result?: unknown; error?: { message: string; code?: string } }
export interface PortLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener?(type: "message", listener: (event: { data: unknown }) => void): void;
  removeEventListener?(type: "message", listener: (event: { data: unknown }) => void): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}
export class RpcTimeoutError extends Error {}
export class RpcRemoteError extends Error {}
type Pending = { resolve: (v: any) => void; reject: (e: unknown) => void; timer?: ReturnType<typeof setTimeout>; signal?: AbortSignal; onAbort?: () => void };

export class RpcClient {
  private pending = new Map<string, Pending>();
  private counter = 0;
  constructor(private port: PortLike, private options: { timeoutMs?: number } = {}) {
    if (typeof port.addEventListener === "function") port.addEventListener("message", (e) => this.onMessage(e.data));
    else port.onmessage = (e) => this.onMessage(e.data);
  }
  private onMessage(data: unknown) {
    if (!data || typeof data !== "object") return;
    const response = data as RpcResponse;
    const pending = this.pending.get(response.id);
    if (!pending) return;
    this.pending.delete(response.id);
    if (pending.timer) clearTimeout(pending.timer);
    if (pending.signal && pending.onAbort) pending.signal.removeEventListener("abort", pending.onAbort);
    if (response.error) pending.reject(new RpcRemoteError(response.error.message));
    else pending.resolve(response.result);
  }
  call<T = unknown>(method: string, params?: unknown, opts: { timeoutMs?: number; signal?: AbortSignal; transfer?: Transferable[] } = {}): Promise<T> {
    const id = `rpc-${++this.counter}`;
    const timeoutMs = opts.timeoutMs ?? this.options.timeoutMs ?? 10_000;
    return new Promise<T>((resolve, reject) => {
      const pending: Pending = { resolve, reject };
      if (timeoutMs > 0) pending.timer = setTimeout(() => { this.pending.delete(id); reject(new RpcTimeoutError(`RPC ${method} timed out after ${timeoutMs}ms`)); }, timeoutMs);
      if (opts.signal) {
        pending.signal = opts.signal;
        pending.onAbort = () => { if (pending.timer) clearTimeout(pending.timer); this.pending.delete(id); reject(new Error("RPC aborted")); };
        if (opts.signal.aborted) { pending.onAbort(); return; }
        opts.signal.addEventListener("abort", pending.onAbort, { once: true });
      }
      this.pending.set(id, pending);
      try { this.port.postMessage({ id, method, params } as RpcRequest, opts.transfer); }
      catch (err) { this.pending.delete(id); if (pending.timer) clearTimeout(pending.timer); reject(err); }
    });
  }
  get pendingCount() { return this.pending.size; }
  close() { for (const p of this.pending.values()) { if (p.timer) clearTimeout(p.timer); p.reject(new Error("RPC client closed")); } this.pending.clear(); }
}

export type RpcHandler = (params: any) => unknown | Promise<unknown>;

export class RpcServer {
  constructor(private port: PortLike, private handlers: Record<string, RpcHandler>) {
    if (typeof port.addEventListener === "function") port.addEventListener("message", (e) => { void this.onMessage(e.data); });
    else port.onmessage = (e) => { void this.onMessage(e.data); };
  }
  private async onMessage(data: unknown) {
    if (!data || typeof data !== "object") return;
    const request = data as RpcRequest;
    if (!request.id || !request.method) return;
    const handler = this.handlers[request.method];
    if (!handler) { this.port.postMessage({ id: request.id, error: { message: `unknown method: ${request.method}`, code: "METHOD_NOT_FOUND" } }); return; }
    try { const result = await handler(request.params); this.port.postMessage({ id: request.id, result }); }
    catch (err) { this.port.postMessage({ id: request.id, error: { message: err instanceof Error ? err.message : String(err) } }); }
  }
}

export function createLinkedPorts(): [PortLike, PortLike] {
  const make = (): PortLike & { listeners: Array<(e: { data: unknown }) => void>; peer?: any } => ({
    listeners: [],
    onmessage: null,
    postMessage(message: unknown) {
      const target = (this as any).peer as any;
      queueMicrotask(() => { target.listeners.forEach((fn: any) => fn({ data: message })); target.onmessage?.({ data: message }); });
    },
    addEventListener(_t, fn) { this.listeners.push(fn as any); },
    removeEventListener(_t, fn) { this.listeners = this.listeners.filter((x) => x !== fn); },
  });
  const a = make(); const b = make();
  (a as any).peer = b; (b as any).peer = a;
  return [a as PortLike, b as PortLike];
}
