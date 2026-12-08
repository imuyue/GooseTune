import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CardStore, cardKeyFor } from './store';

const tempDirs: string[] = [];

function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-compact-store-'));
  tempDirs.push(dir);
  return path.join(dir, 'cards.json');
}

function card(text: string, key = 'tool-call-1', createdAt = 1) {
  return { key, tool: 'shell', callId: key, text, createdAt };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('cardKeyFor', () => {
  it('keeps readable call ids and hashes anything else', () => {
    expect(cardKeyFor('call-abc_1', 'seed')).toBe('call-abc_1');
    expect(cardKeyFor('call with spaces', 'seed')).toMatch(/^lc[0-9a-f]{8}$/);
    expect(cardKeyFor(undefined, 'seed')).toMatch(/^lc[0-9a-f]{8}$/);
  });
});

describe('CardStore', () => {
  it('stores, lists, and prunes the oldest cards', () => {
    const store = new CardStore(null, 2);
    store.put(card('first', 'a', 1));
    store.put(card('second', 'b', 2));
    store.put(card('third', 'c', 3));

    expect(store.size).toBe(2);
    expect(store.list().map((entry) => entry.key)).toEqual(['c', 'b']);
    expect(store.get('a')).toBeUndefined();
    expect(store.get('c')?.text).toBe('third');
  });

  it('returns a window of the stored text', () => {
    const store = new CardStore(null);
    store.put(card(`${'a'.repeat(250)}${'b'.repeat(50)}`));

    const first = store.recall('tool-call-1', { limit: 200 });
    expect(first).toMatchObject({ start: 0, end: 200, totalChars: 300 });
    expect(first?.text).toBe('a'.repeat(200));

    const second = store.recall('tool-call-1', { offset: 250, limit: 200 });
    expect(second).toMatchObject({ start: 250, end: 300 });
    expect(second?.text).toBe('b'.repeat(50));
  });

  it('searches inside a card and reports match offsets', () => {
    const store = new CardStore(null);
    store.put(card('alpha beta gamma beta'));

    const found = store.recall('tool-call-1', { query: 'beta' });
    expect(found?.matches).toEqual([6, 17]);
    expect(found?.start).toBe(0);
    expect(found?.text).toContain('gamma beta');

    expect(store.recall('tool-call-1', { query: 'missing' })?.matches).toEqual([]);
  });

  it('returns undefined for unknown cards', () => {
    const store = new CardStore(null);
    expect(store.recall('nope')).toBeUndefined();
  });

  it('persists cards to disk and reloads them', () => {
    const file = tempFile();
    const store = new CardStore(file);
    store.put(card('persisted text'));
    store.flush();

    const reloaded = new CardStore(file);
    expect(reloaded.get('tool-call-1')?.text).toBe('persisted text');
  });

  it('ignores a corrupt store file', () => {
    const file = tempFile();
    fs.writeFileSync(file, '{ not json');
    const store = new CardStore(file);
    expect(store.size).toBe(0);
    store.put(card('fresh'));
    expect(store.size).toBe(1);
  });
});
