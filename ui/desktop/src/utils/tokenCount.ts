const UNIT_MULTIPLIERS: Record<string, number> = {
  '': 1,
  k: 1_000,
  m: 1_000_000,
};

/**
 * Parses a token count typed by a user, e.g. `1000K`, `1M`, `128_000`, `1,000,000`.
 * Returns undefined for empty or unparseable input so callers can keep the
 * model's existing limit instead of overwriting it with a bogus value.
 */
export function parseTokenCount(value: string | number | null | undefined): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
  }

  const normalized = value.trim().toLowerCase().replace(/[\s,_]/g, '');
  const match = /^(\d+(?:\.\d+)?)([km])?$/.exec(normalized);
  if (!match) {
    return undefined;
  }

  const amount = Number(match[1]) * UNIT_MULTIPLIERS[match[2] ?? ''];
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : undefined;
}
