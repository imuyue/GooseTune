import http from 'node:http';
import { Readable } from 'node:stream';
import { handleMcpMessage, MCP_PATH } from './mcp';
import {
  compactRequestBody,
  detectFormat,
  type LiveCompactOptions,
  type LiveCompactStats,
} from './policy';
import type { CardStore } from './store';

export interface LiveCompactUpstream {
  id: string;
  name: string;
  baseUrl: string;
}

export interface LiveCompactProxySettings {
  port: number;
  upstreams: LiveCompactUpstream[];
  options: LiveCompactOptions;
}

export interface LiveCompactCounters {
  requests: number;
  compactedRequests: number;
  compactedCards: number;
  elidedBlobs: number;
  beforeChars: number;
  afterChars: number;
  lastError?: string;
}

const UPSTREAM_PREFIX = '/up/';
const STATUS_PATH = '/__live-compact/status';
const MAX_BODY_BYTES = 64 * 1024 * 1024;

const HOP_BY_HOP_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'upgrade',
  'proxy-connection',
  'te',
  'trailer',
  // fetch decodes the body, so the original encoding headers no longer apply
  'content-encoding',
]);

const emptyCounters = (): LiveCompactCounters => ({
  requests: 0,
  compactedRequests: 0,
  compactedCards: 0,
  elidedBlobs: 0,
  beforeChars: 0,
  afterChars: 0,
});

function targetUrlFor(upstream: LiveCompactUpstream, rest: string): string {
  const base = upstream.baseUrl.trim().replace(/\/+$/, '');
  return `${base}/${rest.replace(/^\/+/, '')}`;
}

function forwardedHeaders(headers: http.IncomingHttpHeaders): Record<string, string> {
  const forwarded: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined || HOP_BY_HOP_HEADERS.has(name.toLowerCase())) continue;
    forwarded[name] = Array.isArray(value) ? value.join(', ') : value;
  }
  return forwarded;
}

function readBody(request: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
}

export class LiveCompactProxy {
  private server: http.Server | null = null;
  private listeningPort: number | null = null;
  private counters: LiveCompactCounters = emptyCounters();

  constructor(
    private readonly getSettings: () => LiveCompactProxySettings,
    private readonly onCounters: (counters: LiveCompactCounters) => void = () => {},
    private readonly store: CardStore | null = null
  ) {}

  status(): { running: boolean; port: number | null; counters: LiveCompactCounters } {
    return { running: this.server !== null, port: this.listeningPort, counters: this.counters };
  }

  async start(): Promise<number> {
    if (this.server) {
      return this.listeningPort ?? this.getSettings().port;
    }

    const { port } = this.getSettings();
    const server = http.createServer((request, response) => {
      this.handle(request, response).catch((error: unknown) => {
        this.counters.lastError = error instanceof Error ? error.message : String(error);
        this.onCounters(this.counters);
        if (!response.headersSent) {
          response.writeHead(502, { 'content-type': 'application/json' });
        }
        response.end(JSON.stringify({ error: { message: 'Live Compact proxy failed' } }));
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });

    const address = server.address();
    this.listeningPort = typeof address === 'object' && address ? address.port : port;
    this.server = server;
    return this.listeningPort;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    this.listeningPort = null;
    if (!server) return;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async handle(
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): Promise<void> {
    const url = request.url ?? '/';
    if (url === STATUS_PATH) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(this.status()));
      return;
    }

    if (url.split('?')[0] === MCP_PATH) {
      await this.handleMcp(request, response);
      return;
    }

    if (!url.startsWith(UPSTREAM_PREFIX)) {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          error: {
            message: `Unknown path. Use ${UPSTREAM_PREFIX}<upstream>/, e.g. /up/openai/v1/chat/completions`,
          },
        })
      );
      return;
    }

    const { upstreams, options } = this.getSettings();
    const [rawId, ...restParts] = url.slice(UPSTREAM_PREFIX.length).split('/');
    const upstream = upstreams.find((candidate) => candidate.id === rawId);
    if (!upstream) {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: `Unknown upstream "${rawId}"` } }));
      return;
    }

    const rest = restParts.join('/');
    const target = targetUrlFor(upstream, rest);
    this.counters.requests += 1;

    let payload = await readBody(request);
    const contentType = String(request.headers['content-type'] ?? '');
    const format = detectFormat(rest.split('?')[0]);

    if (
      request.method === 'POST' &&
      contentType.includes('application/json') &&
      format !== 'unknown'
    ) {
      payload = this.compactPayload(payload, format, options);
    }

    const headers = forwardedHeaders(request.headers);
    const upstreamResponse = await fetch(target, {
      method: request.method,
      headers,
      body:
        request.method === 'GET' || request.method === 'HEAD' ? undefined : new Uint8Array(payload),
    });

    const responseHeaders: Record<string, string> = {};
    upstreamResponse.headers.forEach((value, name) => {
      if (HOP_BY_HOP_HEADERS.has(name.toLowerCase())) return;
      responseHeaders[name] = value;
    });
    response.writeHead(upstreamResponse.status, responseHeaders);

    if (!upstreamResponse.body) {
      response.end();
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const stream = Readable.fromWeb(
        upstreamResponse.body as Parameters<typeof Readable.fromWeb>[0]
      );
      stream.on('error', reject);
      response.on('close', () => stream.destroy());
      stream.pipe(response);
      stream.on('end', resolve);
    });
  }

  private async handleMcp(
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): Promise<void> {
    if (request.method !== 'POST') {
      response.writeHead(405, { 'content-type': 'application/json', allow: 'POST' });
      response.end(JSON.stringify({ error: { message: 'MCP endpoint accepts POST only' } }));
      return;
    }
    if (!this.store) {
      response.writeHead(503, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: 'Live Compact store is not ready' } }));
      return;
    }

    const body = await readBody(request);
    let message: unknown;
    try {
      message = JSON.parse(body.toString('utf8'));
    } catch {
      response.writeHead(400, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        })
      );
      return;
    }

    const outcome = Array.isArray(message)
      ? { status: 200, body: undefined }
      : handleMcpMessage(message, this.store);

    if (outcome.body === undefined) {
      response.writeHead(outcome.status);
      response.end();
      return;
    }

    response.writeHead(outcome.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(outcome.body));
  }

  private compactPayload(
    payload: Buffer,
    format: Parameters<typeof compactRequestBody>[1],
    options: LiveCompactOptions
  ): Buffer {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload.toString('utf8'));
    } catch {
      return payload;
    }

    const result = compactRequestBody(parsed, format, options);
    if (result.cards) {
      for (const card of result.cards) this.store?.put(card);
    }
    const stats: LiveCompactStats | undefined = result.stats;
    if (stats) {
      this.counters.beforeChars += stats.beforeChars;
      this.counters.afterChars += stats.afterChars;
      this.counters.compactedCards += stats.compactedCards;
      this.counters.elidedBlobs += stats.elidedBlobs;
      if (stats.compactedCards > 0 || stats.elidedBlobs > 0) {
        this.counters.compactedRequests += 1;
      }
      this.onCounters(this.counters);
    }

    if (result.body === parsed) return payload;
    return Buffer.from(JSON.stringify(result.body), 'utf8');
  }
}

export function proxyBaseUrl(port: number, upstreamId: string): string {
  return `http://127.0.0.1:${port}${UPSTREAM_PREFIX}${upstreamId}`;
}

export function proxyMcpUrl(port: number): string {
  return `http://127.0.0.1:${port}${MCP_PATH}`;
}
