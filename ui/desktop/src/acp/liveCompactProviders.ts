import {
  acpCreateCustomProviderFromRequest,
  acpGetCustomProvider,
  acpUpdateCustomProviderFromRequest,
} from './providers';
import { acpReadAllConfig } from './config';
import { defaultLiveCompactOptions, type LiveCompactOptions } from '../liveCompact/policy';

/**
 * Points goose's own custom-provider base URLs at the Live Compact proxy so the
 * per-request compaction actually applies, and puts them back when it is turned
 * off — no manual "fill the provider base URL with the proxy address" step for
 * the user.
 *
 * Only custom providers can be rewritten without touching core: their base URL
 * lives in `custom_providers/<id>.json`, which the desktop already creates and
 * updates through the declarative provider RPC. Built-in providers resolve their
 * endpoint from env/config that the desktop must not clobber, so they are left
 * alone.
 */

const SNAPSHOT_PREFIX = 'goose.ui.liveCompact.baseUrl.';

interface CustomProviderDescription {
  providerId: string;
  baseUrl: string;
  basePath: string | null;
  engine: string;
  displayName: string;
  models: string[];
  supportsStreaming: boolean | null;
  headers: Record<string, string>;
  requiresAuth: boolean;
  catalogProviderId: string | null;
  toolshim: boolean;
  preservesThinking: boolean;
}

export interface RewiredProvider {
  providerId: string;
  name: string;
  baseUrl: string;
  proxyBaseUrl: string;
}

export interface DerivedUpstream {
  id: string;
  name: string;
  baseUrl: string;
}

function proxyBaseFor(port: number, providerId: string): string {
  return `http://127.0.0.1:${port}/up/${encodeURIComponent(providerId)}`;
}

function isAlreadyProxied(baseUrl: string): boolean {
  return /^http:\/\/127\.0\.0\.1:\d+\/up\//.test(baseUrl.trim());
}

function snapshotKey(providerId: string): string {
  return `${SNAPSHOT_PREFIX}${providerId}`;
}

function readSnapshot(providerId: string): string | null {
  try {
    return window.localStorage.getItem(snapshotKey(providerId));
  } catch {
    return null;
  }
}

function writeSnapshot(providerId: string, baseUrl: string): void {
  try {
    window.localStorage.setItem(snapshotKey(providerId), baseUrl);
  } catch {
    // storage unavailable — the proxy still shortens requests for providers the
    // user pointed at the proxy by hand
  }
}

function clearSnapshot(providerId: string): void {
  try {
    window.localStorage.removeItem(snapshotKey(providerId));
  } catch {
    // ignore
  }
}

async function readCustomProvider(providerId: string): Promise<CustomProviderDescription | null> {
  try {
    const result = await acpGetCustomProvider(providerId);
    const config = result?.provider;
    if (!config) return null;
    return {
      providerId,
      baseUrl: config.apiUrl,
      basePath: config.basePath ?? null,
      engine: config.engine,
      displayName: config.displayName,
      models: config.models ?? [],
      supportsStreaming: config.supportsStreaming ?? null,
      headers: config.headers ?? {},
      requiresAuth: config.requiresAuth,
      catalogProviderId: config.catalogProviderId ?? null,
      toolshim: config.toolshim,
      preservesThinking: config.preservesThinking,
    };
  } catch {
    return null;
  }
}

async function listConfiguredCustomProviders(): Promise<CustomProviderDescription[]> {
  const config = await acpReadAllConfig();
  const providers = config.providers;
  if (!providers || typeof providers !== 'object' || Array.isArray(providers)) return [];
  const descriptions: CustomProviderDescription[] = [];

  for (const [providerId, value] of Object.entries(providers as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as { enabled?: unknown; configured?: unknown };
    if (entry.configured !== true || entry.enabled !== true) continue;
    const detail = await readCustomProvider(providerId);
    if (detail) descriptions.push(detail);
  }

  return descriptions;
}

function originalBaseUrl(description: CustomProviderDescription): string {
  const snapshot = readSnapshot(description.providerId);
  if (snapshot && !isAlreadyProxied(snapshot)) return snapshot;
  return description.baseUrl;
}

async function rewriteBaseUrl(
  description: CustomProviderDescription,
  nextBaseUrl: string
): Promise<void> {
  await acpUpdateCustomProviderFromRequest(description.providerId, {
    api_key: '',
    api_url: nextBaseUrl,
    base_path: description.basePath,
    catalog_provider_id: description.catalogProviderId,
    display_name: description.displayName,
    engine: description.engine,
    headers: description.headers,
    models: description.models,
    supports_streaming: description.supportsStreaming ?? undefined,
    toolshim: description.toolshim,
    requires_auth: description.requiresAuth,
    preserves_thinking: description.preservesThinking,
  });
}

/**
 * The proxy upstreams, derived from goose's configured custom providers. Each
 * upstream id is the provider id, and its base URL is the provider's real
 * endpoint (the snapshot when present, so re-routing stays idempotent).
 */
export async function deriveProxyUpstreams(): Promise<DerivedUpstream[]> {
  const descriptions = await listConfiguredCustomProviders();
  return descriptions.map((description) => ({
    id: description.providerId,
    name: description.displayName || description.providerId,
    baseUrl: originalBaseUrl(description),
  }));
}

/**
 * Rewrites every configured custom provider's base URL to the proxy. Returns the
 * providers that were rewired so the settings screen can show what is routed.
 */
export async function pointProvidersAtProxy(port: number): Promise<RewiredProvider[]> {
  const descriptions = await listConfiguredCustomProviders();
  const rewired: RewiredProvider[] = [];
  for (const description of descriptions) {
    const proxyBaseUrl = proxyBaseFor(port, description.providerId);
    const original = originalBaseUrl(description);
    if (description.baseUrl === proxyBaseUrl) {
      rewired.push({
        providerId: description.providerId,
        name: description.displayName,
        baseUrl: original,
        proxyBaseUrl,
      });
      continue;
    }
    if (isAlreadyProxied(description.baseUrl) && readSnapshot(description.providerId) === null) {
      // The user pointed this at some proxy by hand; do not touch it.
      continue;
    }
    writeSnapshot(description.providerId, original);
    try {
      await rewriteBaseUrl(description, proxyBaseUrl);
      rewired.push({
        providerId: description.providerId,
        name: description.displayName,
        baseUrl: original,
        proxyBaseUrl,
      });
    } catch {
      clearSnapshot(description.providerId);
    }
  }
  return rewired;
}

/** Puts every provider this app rewired back to its original base URL. */
export async function restoreProviderBaseUrls(): Promise<void> {
  const descriptions = await listConfiguredCustomProviders();
  for (const description of descriptions) {
    const original = readSnapshot(description.providerId);
    if (original === null) continue;
    if (description.baseUrl === original) {
      clearSnapshot(description.providerId);
      continue;
    }
    try {
      await rewriteBaseUrl(description, original);
      clearSnapshot(description.providerId);
    } catch {
      // keep the snapshot so a later attempt can retry
    }
  }
}

/** Fills in the full default set the original project ships with. */
export function liveCompactOptionsFrom(settings: {
  keepRecentToolRounds?: number;
  minTokensBeforeCompact?: number;
  pointerTokens?: number;
  keepRoundTokens?: number;
  chunkMin?: number;
  chunkMax?: number;
  bigGate?: number;
}): LiveCompactOptions {
  return {
    keepRecentToolRounds:
      settings.keepRecentToolRounds ?? defaultLiveCompactOptions.keepRecentToolRounds,
    minTokensBeforeCompact:
      settings.minTokensBeforeCompact ?? defaultLiveCompactOptions.minTokensBeforeCompact,
    pointerTokens: settings.pointerTokens ?? defaultLiveCompactOptions.pointerTokens,
    keepRoundTokens: settings.keepRoundTokens ?? defaultLiveCompactOptions.keepRoundTokens,
    chunkMin: settings.chunkMin ?? defaultLiveCompactOptions.chunkMin,
    chunkMax: settings.chunkMax ?? defaultLiveCompactOptions.chunkMax,
    bigGate: settings.bigGate ?? defaultLiveCompactOptions.bigGate,
  };
}

export { acpCreateCustomProviderFromRequest };
