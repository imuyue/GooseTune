import { describe, expect, it } from 'vitest';
import { parseTokenCount } from './tokenCount';

describe('parseTokenCount', () => {
  it('parses plain and grouped numbers', () => {
    expect(parseTokenCount('128000')).toBe(128_000);
    expect(parseTokenCount('128_000')).toBe(128_000);
    expect(parseTokenCount('1,000,000')).toBe(1_000_000);
    expect(parseTokenCount(' 1000 ')).toBe(1000);
  });

  it('parses unit suffixes', () => {
    expect(parseTokenCount('128K')).toBe(128_000);
    expect(parseTokenCount('1000k')).toBe(1_000_000);
    expect(parseTokenCount('1M')).toBe(1_000_000);
    expect(parseTokenCount('1.5m')).toBe(1_500_000);
    expect(parseTokenCount('1.5K')).toBe(1500);
  });

  it('accepts numbers', () => {
    expect(parseTokenCount(200_000)).toBe(200_000);
    expect(parseTokenCount(1024.4)).toBe(1024);
  });

  it('rejects empty, zero and unparseable input', () => {
    expect(parseTokenCount('')).toBeUndefined();
    expect(parseTokenCount('   ')).toBeUndefined();
    expect(parseTokenCount('0')).toBeUndefined();
    expect(parseTokenCount(0)).toBeUndefined();
    expect(parseTokenCount(null)).toBeUndefined();
    expect(parseTokenCount(undefined)).toBeUndefined();
    expect(parseTokenCount('lots')).toBeUndefined();
    expect(parseTokenCount('128KK')).toBeUndefined();
    expect(parseTokenCount('-5')).toBeUndefined();
    expect(parseTokenCount(Number.NaN)).toBeUndefined();
  });
});
