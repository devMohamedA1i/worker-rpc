import { describe, expect, it } from "vitest";
import { RpcClient, RpcRemoteError, RpcServer, createLinkedPorts } from "../src/rpc";

describe("worker RPC", () => {
  it("calls methods over linked ports", async () => {
    const [clientPort, serverPort] = createLinkedPorts();
    new RpcServer(serverPort, { add: ({ a, b }: any) => a + b, boom: () => { throw new Error("kaput"); } });
    const client = new RpcClient(clientPort);
    await expect(client.call("add", { a: 2, b: 3 })).resolves.toBe(5);
    await expect(client.call("boom")).rejects.toBeInstanceOf(RpcRemoteError);
    await expect(client.call("missing")).rejects.toThrow("unknown method");
  });
  it("times out and aborts", async () => {
    const [clientPort, serverPort] = createLinkedPorts();
    new RpcServer(serverPort, { slow: async () => { await new Promise((r) => setTimeout(r, 50)); return 1; } });
    const client = new RpcClient(clientPort, { timeoutMs: 5 });
    await expect(client.call("slow")).rejects.toThrow("timed out");
    const controller = new AbortController();
    const promise = client.call("slow", undefined, { timeoutMs: 1000, signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toThrow("aborted");
  });
});
