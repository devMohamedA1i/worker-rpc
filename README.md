# web-worker-rpc

Type-safe Promise RPC bridge for Web Workers with transferables, timeouts, and AbortSignal support.
A TypeScript package for browser-first web applications and edge runtimes that runs locally, with a test suite designed to pass completely offline.

## Problem

Raw `postMessage` gives no correlation, timeout, or error propagation. This bridge assigns request IDs, promises per call, remote errors, and cancellation.

## Quickstart

1. Install:

```bash
npm install
```

2. Wire client and server:

```ts
import { RpcClient, RpcServer } from 'web-worker-rpc';

new RpcServer(workerPort, { add: ({ a, b }) => a + b });
const client = new RpcClient(workerPort, { timeoutMs: 5000 });
const sum = await client.call<number>('add', { a: 1, b: 2 });
```

3. Run checks:

```bash
npm run lint && npm test && npm run build
```

## Architecture

Requests carry `{id, method, params}`; responses resolve matching promises. Timeouts and abort signals clean pending entries. `createLinkedPorts` provides in-memory paired ports for tests.

## Usage

```ts
const buffer = new ArrayBuffer(8);
await client.call('process', buffer, { transfer: [buffer] });
```

Exports are `RpcClient`, `RpcServer`, `RpcTimeoutError`, `RpcRemoteError`, and `createLinkedPorts`.

## License

Apache-2.0. See [LICENSE](LICENSE).
