import { cardKeyFor, type CardRecord } from './store';

/**
 * Options mirroring dsh-live-compact's tunables (see its `settings.js`). The
 * plugin rewrites a host's live conversation at the end of a turn; goose has no
 * such hook, so this runs on the request body the proxy forwards — the same
 * "shorten old tool output, keep the prefix" rules, applied right before the
 * model sees the conversation.
 *
 * Defaults are copied verbatim from the original so nothing needs tuning:
 * minTokens=20000, keepRounds=3, keepRoundTokens=32000 (cloud stop line),
 * pointerTokens=0 (0 = follow chunkMax), chunkMin=1000, chunkMax=32000,
 * bigGate=650000.
 */
export interface LiveCompactOptions {
  keepRecentToolRounds: number;
  minTokensBeforeCompact: number;
  pointerTokens: number;
  keepRoundTokens: number;
  chunkMin: number;
  chunkMax: number;
  bigGate: number;
}

export interface LiveCompactStats {
  beforeChars: number;
  afterChars: number;
  compactedCards: number;
  elidedBlobs: number;
}

export const CARD_MARKER = '[live-compact]';
export const RECALL_TOOL_NAME = 'live_compact_recall';

const CHARS_PER_TOKEN = 4;

const ARG_PREVIEW_CHARS = 300;
const RESULT_PREVIEW_CHARS = 600;
const TEXT_PREVIEW_CHARS = 2400;

export const defaultLiveCompactOptions: LiveCompactOptions = {
  keepRecentToolRounds: 3,
  minTokensBeforeCompact: 20_000,
  pointerTokens: 0,
  keepRoundTokens: 32_000,
  chunkMin: 1_000,
  chunkMax: 32_000,
  bigGate: 650_000,
};

type AnyRecord = Record<string, unknown>;

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function messageChars(message: unknown): number {
  if (!isRecord(message)) return 0;
  const content = message.content;
  if (typeof content === 'string') return content.length;
  if (Array.isArray(content)) return JSON.stringify(content).length;
  const output = message.output;
  if (typeof output === 'string') return output.length;
  if (output !== undefined && output !== null) return JSON.stringify(output).length;
  const args = message.arguments;
  if (typeof args === 'string') return args.length;
  return 0;
}

function totalChars(messages: unknown[]): number {
  return messages.reduce<number>((sum, message) => sum + messageChars(message), 0);
}

/** Effective per-blob pointer threshold: `pointerTokens === 0` follows chunkMax. */
function effectivePointerTokens(options: LiveCompactOptions): number {
  return options.pointerTokens > 0 ? options.pointerTokens : options.chunkMax;
}

function cardText(header: string, body: string, elidedChars: number, recallKey: string): string {
  const suffix = elidedChars > 0 ? `\n… ${elidedChars} chars elided to fit the context window` : '';
  const hint = `\nFull original: call ${RECALL_TOOL_NAME}(card="${recallKey}")`;
  return `${CARD_MARKER} ${header}\n${body}${suffix}${hint}`;
}

function preview(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}…`;
}

function stringifyArgs(args: unknown): string {
  if (args === undefined) return '{}';
  if (typeof args === 'string') return args;
  try {
    return JSON.stringify(args);
  } catch {
    return '{}';
  }
}

function isAlreadyCard(text: string): boolean {
  return text.startsWith(CARD_MARKER);
}

function headerFor(name: string, callId: string | undefined): string {
  return callId ? `tool=${name} call=${callId}` : `tool=${name}`;
}

interface ToolRound {
  start: number;
  end: number;
  tools: Array<{ name: string; callId?: string; args?: unknown }>;
}

/**
 * Whether a request is worth a cut at all. Two gates come straight from the
 * original: `minTokens` is the start line, and `bigGate` is an absolute stop
 * line beyond which the in-place cut stands down and the host's own large
 * compaction takes over.
 */
function shouldCompact(messages: unknown[], options: LiveCompactOptions): boolean {
  if (!Array.isArray(messages) || messages.length === 0) return false;
  const tokens = Math.ceil(totalChars(messages) / CHARS_PER_TOKEN);
  if (tokens < options.minTokensBeforeCompact) return false;
  if (options.bigGate > 0 && tokens > options.bigGate) return false;
  return true;
}

/**
 * Smallest single cut we bother making: a round smaller than `chunkMin`
 * tokens is left alone so every turn does not leave a fragment card behind.
 */
function meetsChunkFloor(chars: number, options: LiveCompactOptions): boolean {
  return chars >= options.chunkMin * CHARS_PER_TOKEN;
}

function lastUserIndex(messages: unknown[]): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (isRecord(message) && message.role === 'user') return index;
  }
  return messages.length;
}

function findOpenAiRounds(messages: unknown[]): ToolRound[] {
  const rounds: ToolRound[] = [];
  let index = 0;
  while (index < messages.length) {
    const message = messages[index];
    const toolCalls =
      isRecord(message) && Array.isArray(message.tool_calls) ? message.tool_calls : [];
    if (!isRecord(message) || message.role !== 'assistant' || toolCalls.length === 0) {
      index += 1;
      continue;
    }
    const tools = toolCalls.filter(isRecord).map((call) => {
      const fn = isRecord(call.function) ? call.function : {};
      return {
        name: typeof fn.name === 'string' ? fn.name : 'tool',
        callId: typeof call.id === 'string' ? call.id : undefined,
        args: fn.arguments,
      };
    });
    let end = index + 1;
    while (end < messages.length) {
      const candidate = messages[end];
      if (!isRecord(candidate) || candidate.role !== 'tool') break;
      end += 1;
    }
    rounds.push({ start: index, end: end - 1, tools });
    index = end;
  }
  return rounds;
}

function roundText(messages: unknown[], round: ToolRound): number {
  let chars = 0;
  for (let index = round.start + 1; index <= round.end; index += 1) {
    const message = messages[index];
    if (isRecord(message) && typeof message.content === 'string') chars += message.content.length;
  }
  return chars;
}

export function compactOpenAiMessages(
  messages: unknown[],
  options: LiveCompactOptions
): { messages: unknown[]; stats: LiveCompactStats; cards: CardRecord[] } {
  const before = totalChars(messages);
  const cards: CardRecord[] = [];
  const stats: LiveCompactStats = {
    beforeChars: before,
    afterChars: before,
    compactedCards: 0,
    elidedBlobs: 0,
  };
  if (!shouldCompact(messages, options)) return { messages, stats, cards };

  const rounds = findOpenAiRounds(messages);
  const protectedRounds = rounds.slice(Math.max(0, rounds.length - options.keepRecentToolRounds));
  const protectedIndexes = new Set<number>();
  protectedRounds.forEach((round) => {
    for (let index = round.start; index <= round.end; index += 1) {
      protectedIndexes.add(index);
    }
  });
  const newestTurnStart = lastUserIndex(messages);

  // Rounds below the chunk floor stay put, so a stream of tiny tool calls does
  // not spray fragment cards; only rounds past the floor get a card.
  const eligibleRounds = new Set<ToolRound>();
  rounds.forEach((round) => {
    if (protectedRounds.includes(round)) return;
    if (round.end >= newestTurnStart) return;
    if (meetsChunkFloor(roundText(messages, round), options)) eligibleRounds.add(round);
  });

  const next = messages.map((message, index) => {
    if (protectedIndexes.has(index) || index >= newestTurnStart) return message;
    if (!isRecord(message)) return message;

    if (message.role === 'tool' && typeof message.content === 'string') {
      if (isAlreadyCard(message.content)) return message;
      const round = rounds.find((candidate) => index > candidate.start && index <= candidate.end);
      if (!round || !eligibleRounds.has(round)) return message;
      const toolIndex = round ? index - round.start - 1 : 0;
      const tool = round?.tools[toolIndex] ?? round?.tools[0];
      const name = tool?.name ?? 'tool';
      const argText = preview(stringifyArgs(tool?.args), ARG_PREVIEW_CHARS);
      const header = headerFor(name, tool?.callId);
      const body = [
        `args: ${argText}`,
        `result: ${preview(message.content, RESULT_PREVIEW_CHARS)}`,
      ].join('\n');
      const recallKey = cardKeyFor(tool?.callId, `${header}\n${body}`);
      cards.push({
        key: recallKey,
        tool: name,
        callId: tool?.callId,
        args: argText,
        text: message.content,
        createdAt: Date.now(),
      });
      stats.compactedCards += 1;
      return {
        ...message,
        content: cardText(
          header,
          body,
          message.content.length - Math.min(message.content.length, RESULT_PREVIEW_CHARS),
          recallKey
        ),
      };
    }

    return message;
  });

  const pointerTokens = effectivePointerTokens(options);
  const elapsed = next.map((message, index) => {
    if (protectedIndexes.has(index) || index >= newestTurnStart || !isRecord(message))
      return message;
    if (message.role === 'system' || message.role === 'developer') return message;
    if (typeof message.content !== 'string' || isAlreadyCard(message.content)) return message;
    const limit = pointerTokens * CHARS_PER_TOKEN;
    if (pointerTokens <= 0 || message.content.length <= limit) return message;
    const recallKey = cardKeyFor(undefined, message.content);
    cards.push({
      key: recallKey,
      tool: 'large-block',
      text: message.content,
      createdAt: Date.now(),
    });
    stats.elidedBlobs += 1;
    return {
      ...message,
      content: cardText(
        'large-block',
        preview(message.content, TEXT_PREVIEW_CHARS),
        message.content.length - TEXT_PREVIEW_CHARS,
        recallKey
      ),
    };
  });

  return { messages: elapsed, stats: { ...stats, afterChars: totalChars(elapsed) }, cards };
}

function isResponsesItemList(items: unknown[]): boolean {
  return items.some((item) => isRecord(item) && typeof item.type === 'string');
}

function lastResponsesUserIndex(items: unknown[]): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (isRecord(item) && item.type === 'message' && item.role === 'user') return index;
  }
  return items.length;
}

function responsesOutputText(output: unknown): string {
  if (typeof output === 'string') return output;
  if (Array.isArray(output)) {
    return output
      .filter(isRecord)
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('\n');
  }
  if (output === undefined || output === null) return '';
  return JSON.stringify(output);
}

function responsesContentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(isRecord)
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .join('\n');
}

export function compactResponsesItems(
  items: unknown[],
  options: LiveCompactOptions
): { items: unknown[]; stats: LiveCompactStats; cards: CardRecord[] } {
  const before = totalChars(items);
  const cards: CardRecord[] = [];
  const stats: LiveCompactStats = {
    beforeChars: before,
    afterChars: before,
    compactedCards: 0,
    elidedBlobs: 0,
  };
  if (!shouldCompact(items, options)) return { items, stats, cards };

  const toolNames = new Map<string, string>();
  items.forEach((item) => {
    if (!isRecord(item) || item.type !== 'function_call') return;
    if (typeof item.call_id !== 'string') return;
    toolNames.set(item.call_id, typeof item.name === 'string' ? item.name : 'tool');
  });

  const outputIndexes = items.flatMap((item, index) =>
    isRecord(item) && item.type === 'function_call_output' ? [index] : []
  );
  const protectedIndexes = new Set(
    outputIndexes.slice(Math.max(0, outputIndexes.length - options.keepRecentToolRounds))
  );
  const newestTurnStart = lastResponsesUserIndex(items);

  const carded = items.map((item, index) => {
    if (protectedIndexes.has(index) || index >= newestTurnStart) return item;
    if (!isRecord(item) || item.type !== 'function_call_output') return item;
    const output = responsesOutputText(item.output);
    if (isAlreadyCard(output)) return item;
    if (!meetsChunkFloor(output.length, options)) return item;
    const callId = typeof item.call_id === 'string' ? item.call_id : undefined;
    const name = toolNames.get(callId ?? '') ?? 'tool';
    const header = headerFor(name, callId);
    const body = `result: ${preview(output, RESULT_PREVIEW_CHARS)}`;
    const recallKey = cardKeyFor(callId, `${header}\n${body}`);
    cards.push({ key: recallKey, tool: name, callId, text: output, createdAt: Date.now() });
    stats.compactedCards += 1;
    return {
      ...item,
      output: cardText(header, body, Math.max(0, output.length - RESULT_PREVIEW_CHARS), recallKey),
    };
  });

  const pointerTokens = effectivePointerTokens(options);
  const next = carded.map((item, index) => {
    if (index >= newestTurnStart || !isRecord(item) || item.type !== 'message') return item;
    if (!Array.isArray(item.content)) return item;
    const text = responsesContentText(item.content);
    const limit = pointerTokens * CHARS_PER_TOKEN;
    if (pointerTokens <= 0 || text.length <= limit) return item;
    if (isAlreadyCard(text)) return item;
    const recallKey = cardKeyFor(undefined, text);
    cards.push({ key: recallKey, tool: 'large-block', text, createdAt: Date.now() });
    stats.elidedBlobs += 1;
    const partType = item.role === 'assistant' ? 'output_text' : 'input_text';
    return {
      ...item,
      content: [
        {
          type: partType,
          text: cardText(
            'large-block',
            preview(text, TEXT_PREVIEW_CHARS),
            text.length - TEXT_PREVIEW_CHARS,
            recallKey
          ),
        },
      ],
    };
  });

  return { items: next, stats: { ...stats, afterChars: totalChars(next) }, cards };
}

function anthropicRoundTools(message: AnyRecord): ToolRound['tools'] {
  const content = message.content;
  if (!Array.isArray(content)) return [];
  return content.filter(isRecord).flatMap((block) => {
    if (block.type !== 'tool_use') return [];
    return [
      {
        name: typeof block.name === 'string' ? block.name : 'tool',
        callId: typeof block.id === 'string' ? block.id : undefined,
        args: block.input,
      },
    ];
  });
}

function toolResultText(block: AnyRecord): string {
  const content = block.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter(isRecord)
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('\n');
  }
  return '';
}

export function compactAnthropicMessages(
  messages: unknown[],
  options: LiveCompactOptions
): { messages: unknown[]; stats: LiveCompactStats; cards: CardRecord[] } {
  const before = totalChars(messages);
  const cards: CardRecord[] = [];
  const stats: LiveCompactStats = {
    beforeChars: before,
    afterChars: before,
    compactedCards: 0,
    elidedBlobs: 0,
  };
  if (!shouldCompact(messages, options)) return { messages, stats, cards };

  const rounds: Array<ToolRound & { resultIndex: number }> = [];
  messages.forEach((message, index) => {
    if (!isRecord(message) || message.role !== 'assistant') return;
    const tools = anthropicRoundTools(message);
    if (tools.length === 0) return;
    const resultMessage = messages[index + 1];
    if (!isRecord(resultMessage) || !Array.isArray(resultMessage.content)) return;
    const hasResults = resultMessage.content.some(
      (block) => isRecord(block) && block.type === 'tool_result'
    );
    if (!hasResults) return;
    rounds.push({ start: index, end: index + 1, resultIndex: index + 1, tools });
  });

  const protectedResults = new Set(
    rounds
      .slice(Math.max(0, rounds.length - options.keepRecentToolRounds))
      .map((round) => round.resultIndex)
  );

  const eligibleResults = new Set(
    rounds
      .filter((round) => !protectedResults.has(round.resultIndex))
      .filter((round) => {
        const result = messages[round.resultIndex];
        if (!isRecord(result) || !Array.isArray(result.content)) return false;
        const chars = result.content
          .filter(isRecord)
          .filter((block) => block.type === 'tool_result')
          .reduce((sum, block) => sum + toolResultText(block).length, 0);
        return meetsChunkFloor(chars, options);
      })
      .map((round) => round.resultIndex)
  );

  const next = messages.map((message, index) => {
    if (protectedResults.has(index) || !isRecord(message)) return message;
    if (!eligibleResults.has(index)) return message;
    if (!Array.isArray(message.content)) return message;
    const round = rounds.find((candidate) => candidate.resultIndex === index);
    let compactedHere = 0;
    const content = message.content.map((block) => {
      if (!isRecord(block) || block.type !== 'tool_result') return block;
      const original = toolResultText(block);
      if (original.length === 0 || isAlreadyCard(original)) return block;
      const toolId = typeof block.tool_use_id === 'string' ? block.tool_use_id : undefined;
      const tool = round?.tools.find((candidate) => candidate.callId === toolId) ?? round?.tools[0];
      const name = tool?.name ?? 'tool';
      const argText = preview(stringifyArgs(tool?.args), ARG_PREVIEW_CHARS);
      const header = headerFor(name, toolId);
      const body = [`args: ${argText}`, `result: ${preview(original, RESULT_PREVIEW_CHARS)}`].join(
        '\n'
      );
      const recallKey = cardKeyFor(toolId, `${header}\n${body}`);
      cards.push({
        key: recallKey,
        tool: name,
        callId: toolId,
        args: argText,
        text: original,
        createdAt: Date.now(),
      });
      compactedHere += 1;
      return {
        ...block,
        content: [
          {
            type: 'text',
            text: cardText(
              header,
              body,
              original.length - Math.min(original.length, RESULT_PREVIEW_CHARS),
              recallKey
            ),
          },
        ],
      };
    });
    if (compactedHere === 0) return message;
    stats.compactedCards += compactedHere;
    return { ...message, content };
  });

  return { messages: next, stats: { ...stats, afterChars: totalChars(next) }, cards };
}

export type ChatApiFormat = 'openai' | 'anthropic' | 'unknown';

export function detectFormat(path: string): ChatApiFormat {
  const clean = `/${path.split('?')[0].replace(/^\/+|\/+$/g, '')}`;
  if (clean.includes('chat/completions') || clean.endsWith('/responses')) return 'openai';
  if (clean.endsWith('/messages')) return 'anthropic';
  return 'unknown';
}

export function compactRequestBody(
  body: unknown,
  format: ChatApiFormat,
  options: LiveCompactOptions
): { body: unknown; stats?: LiveCompactStats; cards?: CardRecord[] } {
  if (format === 'unknown' || !isRecord(body)) return { body };
  const messageKey = Array.isArray(body.messages)
    ? 'messages'
    : Array.isArray(body.input)
      ? 'input'
      : undefined;
  if (!messageKey) return { body };

  const list = body[messageKey] as unknown[];
  if (format === 'openai' && isResponsesItemList(list)) {
    const compactedItems = compactResponsesItems(list, options);
    if (compactedItems.stats.compactedCards === 0 && compactedItems.stats.elidedBlobs === 0) {
      return { body, stats: compactedItems.stats, cards: compactedItems.cards };
    }
    return {
      body: { ...body, [messageKey]: compactedItems.items },
      stats: compactedItems.stats,
      cards: compactedItems.cards,
    };
  }

  const compacted =
    format === 'anthropic'
      ? compactAnthropicMessages(list, options)
      : compactOpenAiMessages(list, options);

  if (compacted.stats.compactedCards === 0 && compacted.stats.elidedBlobs === 0) {
    return { body, stats: compacted.stats, cards: compacted.cards };
  }

  return {
    body: { ...body, [messageKey]: compacted.messages },
    stats: compacted.stats,
    cards: compacted.cards,
  };
}
