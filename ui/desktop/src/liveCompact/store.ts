import fs from 'node:fs';
import path from 'node:path';

export interface CardRecord {
  key: string;
  tool: string;
  callId?: string;
  args?: string;
  text: string;
  createdAt: number;
}

export interface RecallWindow {
  offset?: number;
  limit?: number;
  query?: string;
}

export interface RecallResult {
  card: CardRecord;
  text: string;
  totalChars: number;
  start: number;
  end: number;
  matches?: number[];
}

const DEFAULT_MAX_CARDS = 400;
const DEFAULT_MAX_BYTES = 32 * 1024 * 1024;
const PERSIST_DEBOUNCE_MS = 500;

interface StoredFile {
  version: 1;
  cards: CardRecord[];
}

function cardBytes(card: CardRecord): number {
  return card.text.length + (card.args?.length ?? 0) + 64;
}

function keyFor(seed: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `lc${hash.toString(16).padStart(8, '0')}`;
}

export function cardKeyFor(callId: string | undefined, seed: string): string {
  const normalized = callId?.trim();
  if (normalized && normalized.length <= 96 && /^[A-Za-z0-9._:-]+$/.test(normalized)) {
    return normalized;
  }
  return keyFor(seed);
}

export class CardStore {
  private cards = new Map<string, CardRecord>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly filePath: string | null,
    private readonly maxCards = DEFAULT_MAX_CARDS,
    private readonly maxBytes = DEFAULT_MAX_BYTES
  ) {
    this.load();
  }

  get size(): number {
    return this.cards.size;
  }

  put(card: CardRecord): void {
    if (!card.text) return;
    const existing = this.cards.get(card.key);
    if (existing && existing.text.length >= card.text.length) return;
    this.cards.delete(card.key);
    this.cards.set(card.key, card);
    this.prune();
    this.schedulePersist();
  }

  get(key: string): CardRecord | undefined {
    return this.cards.get(key.trim());
  }

  list(): CardRecord[] {
    return [...this.cards.values()].sort((left, right) => right.createdAt - left.createdAt);
  }

  recall(key: string, window: RecallWindow = {}): RecallResult | undefined {
    const card = this.get(key);
    if (!card) return undefined;
    const text = card.text;
    const totalChars = text.length;
    const limit = clamp(window.limit ?? 4000, 200, 40_000);
    const query = window.query?.trim();

    if (query) {
      const matches = findMatches(text, query);
      if (matches.length === 0) {
        return { card, text: '', totalChars, start: 0, end: 0, matches };
      }
      const start = Math.max(0, matches[0] - Math.floor(limit / 4));
      const end = Math.min(totalChars, start + limit);
      return { card, text: text.slice(start, end), totalChars, start, end, matches };
    }

    const start = clamp(window.offset ?? 0, 0, Math.max(0, totalChars - 1));
    const end = Math.min(totalChars, start + limit);
    return { card, text: text.slice(start, end), totalChars, start, end };
  }

  clear(): void {
    this.cards.clear();
    this.schedulePersist();
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.persist();
  }

  private prune(): void {
    while (this.cards.size > this.maxCards) {
      const oldest = this.cards.keys().next();
      if (oldest.done) return;
      this.cards.delete(oldest.value);
    }
    let total = [...this.cards.values()].reduce((sum, card) => sum + cardBytes(card), 0);
    while (total > this.maxBytes && this.cards.size > 1) {
      const oldest = this.cards.keys().next();
      if (oldest.done) return;
      const card = this.cards.get(oldest.value);
      this.cards.delete(oldest.value);
      total -= card ? cardBytes(card) : 0;
    }
  }

  private load(): void {
    if (!this.filePath) return;
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoredFile;
      if (parsed.version !== 1 || !Array.isArray(parsed.cards)) return;
      for (const card of parsed.cards) {
        if (!card || typeof card.key !== 'string' || typeof card.text !== 'string') continue;
        this.cards.set(card.key, card);
      }
      this.prune();
    } catch {
      // A missing or unreadable store only means nothing can be recalled yet.
    }
  }

  private schedulePersist(): void {
    if (!this.filePath) return;
    if (this.timer) return;
    const timer = setTimeout(() => {
      this.timer = null;
      this.persist();
    }, PERSIST_DEBOUNCE_MS);
    this.timer = timer;
    (timer as unknown as { unref?: () => void }).unref?.();
  }

  private persist(): void {
    if (!this.filePath) return;
    const payload: StoredFile = { version: 1, cards: [...this.cards.values()] };
    const temp = `${this.filePath}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(temp, JSON.stringify(payload), 'utf8');
      fs.renameSync(temp, this.filePath);
    } catch {
      // Recalled cards are a cache: losing the file only costs recall ability.
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function findMatches(text: string, query: string): number[] {
  const needle = query.toLowerCase();
  const haystack = text.toLowerCase();
  const matches: number[] = [];
  let index = haystack.indexOf(needle);
  while (index !== -1 && matches.length < 50) {
    matches.push(index);
    index = haystack.indexOf(needle, index + needle.length);
  }
  return matches;
}
