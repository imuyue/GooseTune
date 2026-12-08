import { describe, expect, it } from 'vitest';
import { handleMcpMessage, MCP_PATH } from './mcp';
import { CardStore } from './store';

function storeWith(text: string): CardStore {
  const store = new CardStore(null);
  store.put({ key: 'call-1', tool: 'shell', callId: 'call-1', text, createdAt: 1 });
  return store;
}

type McpTextResult = {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
};

interface JsonRpcBody {
  result: {
    protocolVersion: string;
    serverInfo: { name: string };
    capabilities: { tools: { listChanged: boolean } };
    tools: Array<{ name: string }>;
  } & McpTextResult;
  error: { code: number; message: string };
}

function bodyOf(outcome: { status: number; body?: unknown }): JsonRpcBody {
  return outcome.body as JsonRpcBody;
}

describe('handleMcpMessage', () => {
  it('exposes the MCP endpoint under the proxy port', () => {
    expect(MCP_PATH).toBe('/mcp');
  });

  it('completes the initialize handshake', () => {
    const outcome = handleMcpMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } },
      new CardStore(null)
    );

    const result = bodyOf(outcome).result;
    expect(result.protocolVersion).toBe('2025-11-25');
    expect(result.serverInfo.name).toBe('live-compact');
    expect(result.capabilities.tools.listChanged).toBe(false);
  });

  it('falls back to a supported protocol version', () => {
    const outcome = handleMcpMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } },
      new CardStore(null)
    );

    expect(bodyOf(outcome).result.protocolVersion).toBe('2025-06-18');
  });

  it('acknowledges notifications with 202', () => {
    const outcome = handleMcpMessage(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      new CardStore(null)
    );
    expect(outcome).toEqual({ status: 202 });
  });

  it('lists both recall tools', () => {
    const outcome = handleMcpMessage(
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      new CardStore(null)
    );
    const names = bodyOf(outcome).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(['live_compact_recall', 'live_compact_cards']);
  });

  it('returns the stored text for a card and points at the remaining offset', () => {
    const store = storeWith('x'.repeat(5000));
    const outcome = handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'live_compact_recall', arguments: { card: 'call-1', limit: 2000 } },
      },
      store
    );

    const content = bodyOf(outcome).result.content[0].text as string;
    expect(content).toContain('card=call-1');
    expect(content).toContain('chars 0-2000 of 5000');
    expect(content).toContain('live_compact_recall(card="call-1", offset=2000)');
  });

  it('explains when a card is unknown', () => {
    const outcome = handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'live_compact_recall', arguments: { card: 'missing' } },
      },
      storeWith('hello')
    );

    const result = bodyOf(outcome).result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No stored card "missing"');
    expect(result.content[0].text).toContain('call-1');
  });

  it('lists stored cards with previews', () => {
    const outcome = handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'live_compact_cards', arguments: {} },
      },
      storeWith('line one\nline two')
    );

    expect(bodyOf(outcome).result.content[0].text).toBe(
      '- call-1 (shell, 17 chars): line one line two'
    );
  });

  it('answers discovery with the supported versions', () => {
    const outcome = handleMcpMessage(
      { jsonrpc: '2.0', id: 6, method: 'server/discover' },
      new CardStore(null)
    );

    expect(outcome.status).toBe(200);
    const discovered = bodyOf(outcome).result as unknown as {
      resultType: string;
      supportedVersions: string[];
      capabilities: { tools: { listChanged: boolean } };
      cacheScope: string;
    };
    expect(discovered.resultType).toBe('complete');
    expect(discovered.supportedVersions[0]).toBe('2025-11-25');
    expect(discovered.capabilities.tools.listChanged).toBe(false);
    expect(discovered.cacheScope).toBe('public');
  });

  it('reports unknown methods as JSON-RPC errors', () => {
    const outcome = handleMcpMessage(
      { jsonrpc: '2.0', id: 7, method: 'prompts/list' },
      new CardStore(null)
    );

    expect(bodyOf(outcome).error.code).toBe(-32601);
  });
});
