import {
  deriveProxyUpstreams,
  pointProvidersAtProxy,
  restoreProviderBaseUrls,
} from '../acp/liveCompactProviders';
import { ensureLiveCompactExtension } from '../acp/liveCompactExtension';
import { defaultLiveCompactSettings } from '../utils/settings';

/**
 * Brings Live Compact up with the app when the user has it enabled, instead of
 * waiting for a manual toggle: starts the proxy with the upstreams derived from
 * goose's own configured providers, points each of those providers at it, and
 * registers the recall extension.
 *
 * When it is disabled, it also undoes any routing a previous crash left behind —
 * a provider still pointing at a dead proxy would otherwise fail every request.
 * Safe to call before the UI mounts.
 */
export async function startLiveCompactOnLaunch(): Promise<void> {
  let enabled: boolean;
  try {
    const stored = await window.electron.getSetting('liveCompact');
    enabled = (stored ?? defaultLiveCompactSettings).enabled;
  } catch {
    return;
  }

  try {
    if (!enabled) {
      await restoreProviderBaseUrls();
      return;
    }
    const upstreams = await deriveProxyUpstreams();
    if (upstreams.length === 0) return;
    const started = await window.electron.startLiveCompact(upstreams);
    if (!started.ok || !started.running || started.port == null) return;
    await pointProvidersAtProxy(started.port);
    const status = await window.electron.getLiveCompactStatus();
    await ensureLiveCompactExtension(status.running ? status.mcpUrl : null);
  } catch (error) {
    console.error('[Live Compact] startup failed:', error);
  }
}
