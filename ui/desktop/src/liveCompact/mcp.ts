import { RECALL_TOOL_NAME } from './policy';
import type { CardStore } from './store';

export const MCP_PATH = '/mcp';

export type McpHttpResult = { status: number; body?: unknown };

interface JsonRpcMessage {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: unknown;
}

const SERVER_INFO = { name: 'live-compact', title: 'Live Compact recall', version: '1.0.0' };
const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2024-11-05'];
const INSTRUCTIONS =
  'Live Compact stores the original text of compacted tool results. Read it back with live_compact_recall.';

const RECALL_TOOL = {
  name: RECALL_TOOL_NAME,
  description:
    'Return the original text of a tool result that Live Compact replaced with a compact card. Use the card id printed in the card, or search every stored card by query.',
  inputSchema: {
    type: 'object',
    properties: {
      card: {
        type: 'string',
        description: 'Card id, e.g. the call id shown in "[live-compact] tool=shell call=..."',
      },
      offset: { type: 'integer', description: 'Start character offset (default 0)' },
      limit: { type: 'integer', description: 'Characters to return (default 4000, max 40000)' },
      query: { type: 'string', description: 'Substring to search inside the stored text' },
    },
    required: ['card'],
    additionalProperties: false,
  },
};

const LIST_TOOL = {
  name: 'live_compact_cards',
  description: 'List tool results Live Compact has stored locally, newest first, with previews.',
  inputSchema: {
    type: 'object',
    properties: {
      limit: { type: 'integer', description: 'How many cards to list (default 20, max 100)' },
    },
    additionalProperties: false,
  },
};

function result(id: JsonRpcMessage['id'], value: unknown): McpHttpResult {
  return { status: 200, body: { jsonrpc: '2.0', id: id ?? null, result: value } };
}

function error(id: JsonRpcMessage['id'], code: number, message: string): McpHttpResult {
  return { status: 200, body: { jsonrpc: '2.0', id: id ?? null, error: { code, message } } };
}

function textContent(text: string, isError = false) {
  return { content: [{ type: 'text', text }], isError };
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function recall(store: CardStore, args: Record<string, unknown>): ReturnType<typeof textContent> {
  const card = typeof args.card === 'string' ? args.card.trim() : '';
  if (!card) return textContent('Missing "card" argument.', true);

  const found = store.recall(card, {
    offset: asNumber(args.offset),
    limit: asNumber(args.limit),
    query: typeof args.query === 'string' ? args.query : undefined,
  });
  if (!found) {
    const known = store
      .list()
      .slice(0, 10)
      .map((entry) => entry.key);
    const hint = known.length > 0 ? `\nKnown cards: ${known.join(', ')}` : '';
    return textContent(`No stored card "${card}".${hint}`, true);
  }

  if (found.matches && found.matches.length === 0) {
    return textContent(
      `Card "${card}" has no match for that query (${found.totalChars} chars).`,
      true
    );
  }

  const header = [
    `card=${found.card.key}`,
    `tool=${found.card.tool}`,
    found.card.callId ? `call=${found.card.callId}` : undefined,
    `chars ${found.start}-${found.end} of ${found.totalChars}`,
    found.matches?.length ? `matches=${found.matches.length} first@${found.matches[0]}` : undefined,
  ]
    .filter(Boolean)
    .join(' ');
  const more =
    found.end < found.totalChars
      ? `\n\nMore text remains: call ${RECALL_TOOL_NAME}(card="${found.card.key}", offset=${found.end}).`
      : '';
  return textContent(`${header}\n\n${found.text}${more}`);
}

function listCards(
  store: CardStore,
  args: Record<string, unknown>
): ReturnType<typeof textContent> {
  const limit = Math.min(100, Math.max(1, asNumber(args.limit) ?? 20));
  const cards = store.list().slice(0, limit);
  if (cards.length === 0) return textContent('No cards stored yet.');
  const lines = cards.map((card) => {
    const preview = card.text.replace(/\s+/g, ' ').slice(0, 120);
    return `- ${card.key} (${card.tool}, ${card.text.length} chars): ${preview}`;
  });
  return textContent(lines.join('\n'));
}

export function handleMcpMessage(message: unknown, store: CardStore): McpHttpResult {
  const payload = asRecord(message) as JsonRpcMessage;
  const method = typeof payload.method === 'string' ? payload.method : '';
  const id = payload.id;

  if (!method) {
    return error(id, -32600, 'Invalid Request');
  }

  switch (method) {
    case 'initialize': {
      const requested = asRecord(payload.params).protocolVersion;
      const protocolVersion =
        typeof requested === 'string' && SUPPORTED_PROTOCOLS.includes(requested)
          ? requested
          : SUPPORTED_PROTOCOLS[1];
      return result(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return { status: 202 };
    case 'ping':
      return result(id, {});
    case 'tools/list':
      return result(id, { tools: [RECALL_TOOL, LIST_TOOL] });
    case 'tools/call': {
      const params = asRecord(payload.params);
      const name = typeof params.name === 'string' ? params.name : '';
      const args = asRecord(params.arguments);
      if (name === RECALL_TOOL_NAME) return result(id, recall(store, args));
      if (name === LIST_TOOL.name) return result(id, listCards(store, args));
      return error(id, -32602, `Unknown tool "${name}"`);
    }
    case 'server/discover':
      return result(id, {
        resultType: 'complete',
        supportedVersions: SUPPORTED_PROTOCOLS,
        capabilities: { tools: { listChanged: false } },
        instructions: INSTRUCTIONS,
        ttlMs: 60_000,
        cacheScope: 'public',
        _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO },
      });
    default:
      return error(id, -32601, `Method not found: ${method}`);
  }
}
