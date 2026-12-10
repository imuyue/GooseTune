import { describe, expect, it } from 'vitest';
import {
  CARD_MARKER,
  compactAnthropicMessages,
  compactOpenAiMessages,
  compactRequestBody,
  detectFormat,
  type LiveCompactOptions,
} from './policy';

const options: LiveCompactOptions = {
  keepRecentToolRounds: 2,
  minTokensBeforeCompact: 100,
  pointerTokens: 500,
  keepRoundTokens: 0,
  chunkMin: 0,
  chunkMax: 0,
  bigGate: 0,
};

const big = (label: string, size = 2000) => `${label}:${'x'.repeat(size)}`;

function openAiConversation(rounds: number) {
  const messages: Record<string, unknown>[] = [{ role: 'system', content: 'you are goose' }];
  for (let index = 0; index < rounds; index += 1) {
    messages.push({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: `call_${index}`,
          type: 'function',
          function: { name: `tool_${index}`, arguments: '{"a":1}' },
        },
      ],
    });
    messages.push({ role: 'tool', tool_call_id: `call_${index}`, content: big(`result_${index}`) });
  }
  messages.push({ role: 'user', content: 'what next?' });
  return messages;
}

function responsesConversation(rounds: number) {
  const items: Record<string, unknown>[] = [
    { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'start' }] },
  ];
  for (let index = 0; index < rounds; index += 1) {
    items.push({
      type: 'function_call',
      call_id: `call_${index}`,
      name: `tool_${index}`,
      arguments: '{"a":1}',
    });
    items.push({
      type: 'function_call_output',
      call_id: `call_${index}`,
      output: big(`result_${index}`),
    });
  }
  items.push({
    type: 'message',
    role: 'user',
    content: [{ type: 'input_text', text: 'what next?' }],
  });
  return items;
}

describe('compactOpenAiMessages', () => {
  it('leaves short conversations untouched', () => {
    const messages = [{ role: 'user', content: 'hi' }];
    const result = compactOpenAiMessages(messages, options);
    expect(result.messages).toBe(messages);
    expect(result.stats.compactedCards).toBe(0);
  });

  it('compacts every tool round outside the keep window and preserves call pairing', () => {
    const messages = openAiConversation(5);
    const result = compactOpenAiMessages(messages, options);

    expect(result.messages).toHaveLength(messages.length);
    expect(result.stats.compactedCards).toBe(3);

    const toolMessages = result.messages.filter(
      (message) => (message as { role: string }).role === 'tool'
    ) as Array<{ tool_call_id: string; content: string }>;
    expect(toolMessages.map((message) => message.tool_call_id)).toEqual([
      'call_0',
      'call_1',
      'call_2',
      'call_3',
      'call_4',
    ]);
    expect(toolMessages[0].content.startsWith(CARD_MARKER)).toBe(true);
    expect(toolMessages[0].content).toContain('tool=tool_0 call=call_0');
    expect(toolMessages[3].content.startsWith(CARD_MARKER)).toBe(false);

    const assistantCalls = result.messages.filter(
      (message) => (message as { role: string }).role === 'assistant'
    ) as Array<{ tool_calls: Array<{ id: string }> }>;
    expect(assistantCalls.map((message) => message.tool_calls[0].id)).toEqual([
      'call_0',
      'call_1',
      'call_2',
      'call_3',
      'call_4',
    ]);
    expect(result.stats.afterChars).toBeLessThan(result.stats.beforeChars);
  });

  it('never rewrites the newest user turn', () => {
    const messages = [
      { role: 'user', content: big('old question') },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: big('newest question') },
    ];
    const result = compactOpenAiMessages(messages, options);
    expect((result.messages[2] as { content: string }).content).toBe(big('newest question'));
    expect(result.stats.elidedBlobs).toBe(1);
    expect((result.messages[0] as { content: string }).content.startsWith(CARD_MARKER)).toBe(true);
  });

  it('is idempotent', () => {
    const messages = openAiConversation(4);
    const once = compactOpenAiMessages(messages, options);
    const twice = compactOpenAiMessages(once.messages, options);
    expect(twice.stats.compactedCards).toBe(0);
    expect(twice.messages).toEqual(once.messages);
  });
});

describe('compactAnthropicMessages', () => {
  it('replaces old tool_result blocks with cards', () => {
    const messages: Record<string, unknown>[] = [];
    for (let index = 0; index < 4; index += 1) {
      messages.push({
        role: 'assistant',
        content: [{ type: 'tool_use', id: `tu_${index}`, name: `tool_${index}`, input: { a: 1 } }],
      });
      messages.push({
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: `tu_${index}`, content: big(`out_${index}`) },
        ],
      });
    }
    messages.push({ role: 'user', content: [{ type: 'text', text: 'next?' }] });

    const result = compactAnthropicMessages(messages, options);
    expect(result.stats.compactedCards).toBe(2);

    const blocks = result.messages.map(
      (message) => (message as { content: Array<Record<string, unknown>> }).content[0]
    );
    expect(blocks[1].tool_use_id).toBe('tu_0');
    expect((blocks[1].content as Array<{ text: string }>)[0].text.startsWith(CARD_MARKER)).toBe(
      true
    );
    expect((blocks[3].content as Array<{ text: string }>)[0].text.startsWith(CARD_MARKER)).toBe(
      true
    );
    expect(blocks[5].content).toBe(big('out_2'));
    expect(blocks[7].content).toBe(big('out_3'));
    expect(blocks[8]).toEqual({ type: 'text', text: 'next?' });
  });
});

describe('recall cards', () => {
  it('records the original text for every compacted tool result', () => {
    const result = compactOpenAiMessages(openAiConversation(5), options);

    expect(result.cards).toHaveLength(3);
    expect(result.cards.map((card) => card.key)).toEqual(['call_0', 'call_1', 'call_2']);
    expect(result.cards[0].text).toBe(big('result_0'));
    expect(result.cards[0].tool).toBe('tool_0');

    const carded = (result.messages[2] as { content: string }).content;
    expect(carded).toContain(`live_compact_recall(card="${result.cards[0].key}")`);
  });

  it('records elided large blocks under a hashed key', () => {
    const result = compactOpenAiMessages(
      [
        { role: 'user', content: big('old question') },
        { role: 'user', content: 'newest' },
      ],
      options
    );

    expect(result.cards).toHaveLength(1);
    expect(result.cards[0].key).toMatch(/^lc[0-9a-f]{8}$/);
    expect(result.cards[0].text).toBe(big('old question'));
    expect((result.messages[0] as { content: string }).content).toContain(
      `live_compact_recall(card="${result.cards[0].key}")`
    );
  });

  it('records cards for anthropic tool results', () => {
    const messages: Record<string, unknown>[] = [];
    for (let index = 0; index < 4; index += 1) {
      messages.push({
        role: 'assistant',
        content: [{ type: 'tool_use', id: `tu_${index}`, name: `tool_${index}`, input: { a: 1 } }],
      });
      messages.push({
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: `tu_${index}`, content: big(`out_${index}`) },
        ],
      });
    }
    messages.push({ role: 'user', content: [{ type: 'text', text: 'next?' }] });

    const result = compactAnthropicMessages(messages, options);
    expect(result.cards.map((card) => card.key)).toEqual(['tu_0', 'tu_1']);
    expect(result.cards[0].text).toBe(big('out_0'));
  });

  it('surfaces the cards through compactRequestBody', () => {
    const result = compactRequestBody(
      { model: 'x', input: responsesConversation(4) },
      'openai',
      options
    );
    expect(result.cards?.map((card) => card.key)).toEqual(['call_0', 'call_1']);
    expect(result.cards?.[1].text).toBe(big('result_1'));
  });
});

describe('compactRequestBody', () => {
  it('detects formats from the request path', () => {
    expect(detectFormat('/v1/chat/completions')).toBe('openai');
    expect(detectFormat('/v1/responses')).toBe('openai');
    expect(detectFormat('/v1/messages')).toBe('anthropic');
    expect(detectFormat('chat/completions')).toBe('openai');
    expect(detectFormat('responses')).toBe('openai');
    expect(detectFormat('messages')).toBe('anthropic');
    expect(detectFormat('/v1/models')).toBe('unknown');
  });

  it('keeps the message key of the incoming payload', () => {
    const body = { model: 'x', messages: openAiConversation(4) };
    const result = compactRequestBody(body, 'openai', options);
    expect(result.body).not.toBe(body);
    expect((result.body as { messages: unknown[] }).messages).toHaveLength(body.messages.length);
    expect(result.stats?.compactedCards).toBe(2);
  });

  it('returns the original body when nothing is compacted', () => {
    const body = { model: 'x', messages: [{ role: 'user', content: 'hi' }] };
    const result = compactRequestBody(body, 'openai', options);
    expect(result.body).toBe(body);
  });

  it('compacts responses-style input items without breaking call pairing', () => {
    const body = { model: 'x', input: responsesConversation(4) };
    const result = compactRequestBody(body, 'openai', options);
    const items = (result.body as { input: Record<string, unknown>[] }).input;
    expect(items).toHaveLength(10);
    expect(items[2].output).toMatch(new RegExp(`^\\${CARD_MARKER}`));
    expect(items[4].output).toMatch(new RegExp(`^\\${CARD_MARKER}`));
    expect(items[6].output).toBe(big('result_2'));
    expect(items[8].output).toBe(big('result_3'));
    expect(items[2].call_id).toBe('call_0');
    expect(result.stats?.compactedCards).toBe(2);
  });
});
