import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LiveCompactProxy,
  proxyBaseUrl,
  proxyMcpUrl,
  type LiveCompactProxySettings,
} from './proxy';
import { CARD_MARKER } from './policy';
import { CardStore } from './store';

let upstreamServer: http.Server;
let upstreamPort: number;
let received: Array<Record<string, unknown>> = [];

function startUpstream(): Promise<void> {
  return new Promise((resolve) => {
    upstreamServer = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (request.url?.includes('/stream')) {
          response.writeHead(200, { 'content-type': 'text/event-stream' });
          response.write('data: {"delta":"hello"}\n\n');
          response.end('data: [DONE]\n\n');
          return;
        }
        received.push({ url: request.url, body: JSON.parse(raw || '{}') });
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ ok: true, path: request.url }));
      });
    });
    upstreamServer.listen(0, '127.0.0.1', () => {
      const address = upstreamServer.address();
      upstreamPort = typeof address === 'object' && address ? address.port : 0;
      resolve();
    });
  });
}

const settings = (): LiveCompactProxySettings => ({
  port: 0,
  upstreams: [{ id: 'up', name: 'test', baseUrl: `http://127.0.0.1:${upstreamPort}/v1` }],
  options: {
    keepRecentToolRounds: 1,
    minTokensBeforeCompact: 50,
    pointerTokens: 100,
    keepRoundTokens: 0,
    chunkMin: 0,
    chunkMax: 0,
    bigGate: 0,
  },
});

function conversation(rounds: number) {
  const messages: Array<Record<string, unknown>> = [{ role: 'system', content: 'sys' }];
  for (let index = 0; index < rounds; index += 1) {
    messages.push({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: `call_${index}`,
          type: 'function',
          function: { name: `tool_${index}`, arguments: '{}' },
        },
      ],
    });
    messages.push({ role: 'tool', tool_call_id: `call_${index}`, content: 'y'.repeat(1200) });
  }
  messages.push({ role: 'user', content: 'go on' });
  return messages;
}

describe('LiveCompactProxy', () => {
  let proxy: LiveCompactProxy;
  let proxyPort: number;

  beforeEach(async () => {
    received = [];
    await startUpstream();
    proxy = new LiveCompactProxy(settings);
    proxyPort = await proxy.start();
  });

  afterEach(async () => {
    await proxy.stop();
    await new Promise<void>((resolve) => upstreamServer.close(() => resolve()));
  });

  it('rewrites request bodies before forwarding and passes responses through', async () => {
    const body = { model: 'm', messages: conversation(4) };
    const response = await fetch(`${proxyBaseUrl(proxyPort, 'up')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, path: '/v1/chat/completions' });

    expect(received).toHaveLength(1);
    const forwarded = received[0].body as { messages: Array<{ role: string; content: string }> };
    const toolMessages = forwarded.messages.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(4);
    expect(toolMessages[0].content.startsWith(CARD_MARKER)).toBe(true);
    expect(toolMessages[3].content.startsWith(CARD_MARKER)).toBe(false);
    expect(toolMessages[3].content).toBe('y'.repeat(1200));
  });

  it('forwards non-chat paths untouched', async () => {
    await fetch(`${proxyBaseUrl(proxyPort, 'up')}/models`, { method: 'GET' });
    expect(received[0].body).toEqual({});
  });

  it('streams server-sent events back to the caller', async () => {
    const response = await fetch(`${proxyBaseUrl(proxyPort, 'up')}/stream`, { method: 'POST' });
    expect(await response.text()).toBe('data: {"delta":"hello"}\n\ndata: [DONE]\n\n');
  });

  it('reports counters and rejects unknown upstreams', async () => {
    await fetch(`${proxyBaseUrl(proxyPort, 'up')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'm', messages: conversation(4) }),
    });

    const status = await fetch(`http://127.0.0.1:${proxyPort}/__live-compact/status`);
    const payload = (await status.json()) as {
      running: boolean;
      counters: { requests: number; compactedRequests: number; compactedCards: number };
    };
    expect(payload.running).toBe(true);
    expect(payload.counters.requests).toBe(1);
    expect(payload.counters.compactedRequests).toBe(1);
    expect(payload.counters.compactedCards).toBe(3);

    const missing = await fetch(`${proxyBaseUrl(proxyPort, 'nope')}/chat/completions`, {
      method: 'POST',
    });
    expect(missing.status).toBe(404);
  });
});

describe('LiveCompactProxy recall endpoint', () => {
  let proxy: LiveCompactProxy;
  let proxyPort: number;
  let store: CardStore;

  beforeEach(async () => {
    received = [];
    await startUpstream();
    store = new CardStore(null);
    proxy = new LiveCompactProxy(settings, () => {}, store);
    proxyPort = await proxy.start();
  });

  afterEach(async () => {
    await proxy.stop();
    await new Promise<void>((resolve) => upstreamServer.close(() => resolve()));
  });

  async function mcp(message: unknown): Promise<{ status: number; body: unknown }> {
    const response = await fetch(proxyMcpUrl(proxyPort), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(message),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }

  it('reads back the original tool result after compaction', async () => {
    await fetch(`${proxyBaseUrl(proxyPort, 'up')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'm', messages: conversation(4) }),
    });

    expect(store.size).toBe(3);
    const stored = store.list().find((card) => card.key === 'call_0');
    expect(stored?.text).toBe('y'.repeat(1200));

    const recall = await mcp({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'live_compact_recall', arguments: { card: 'call_0' } },
    });

    expect(recall.status).toBe(200);
    const text = (recall.body as { result: { content: Array<{ text: string }> } }).result.content[0]
      .text;
    expect(text).toContain('card=call_0');
    expect(text).toContain('y'.repeat(1200));
  });

  it('answers the initialize handshake and rejects GET', async () => {
    const init = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect((init.body as { result: { serverInfo: { name: string } } }).result.serverInfo.name).toBe(
      'live-compact'
    );

    const get = await fetch(proxyMcpUrl(proxyPort));
    expect(get.status).toBe(405);
  });

  it('reports 503 when no store is attached', async () => {
    const bare = new LiveCompactProxy(settings);
    const port = await bare.start();
    try {
      const response = await fetch(proxyMcpUrl(port), { method: 'POST', body: '{}' });
      expect(response.status).toBe(503);
    } finally {
      await bare.stop();
    }
  });
});
