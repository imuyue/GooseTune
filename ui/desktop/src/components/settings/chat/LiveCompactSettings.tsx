import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Play, RefreshCw, Square, Trash2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { Switch } from '../../ui/switch';
import { defineMessages, useIntl } from '../../../i18n';
import {
  defaultLiveCompactSettings,
  type LiveCompactSettings as LiveCompactSettingsValue,
} from '../../../utils/settings';
import {
  ensureLiveCompactExtension,
  LIVE_COMPACT_CARD_TOOL,
  liveCompactToolName,
  type LiveCompactExtensionStatus,
} from '../../../acp/liveCompactExtension';
import {
  deriveProxyUpstreams,
  pointProvidersAtProxy,
  restoreProviderBaseUrls,
} from '../../../acp/liveCompactProviders';

const i18n = defineMessages({
  title: {
    id: 'chatSettings.liveCompact.title',
    defaultMessage: 'Live Compact',
  },
  description: {
    id: 'chatSettings.liveCompact.description',
    defaultMessage:
      'Shortens old tool output before each request reaches your provider, so a long task keeps its latest turns without a large compaction. Your conversation stays untouched.',
  },
  enable: {
    id: 'chatSettings.liveCompact.enable',
    defaultMessage: 'Enable Live Compact',
  },
  enableHint: {
    id: 'chatSettings.liveCompact.enableHint',
    defaultMessage:
      'Runs automatically with Goose and routes your providers through a local proxy. No manual setup needed.',
  },
  keepRecentToolRounds: {
    id: 'chatSettings.liveCompact.keepRecentToolRounds',
    defaultMessage: 'Recent tool rounds kept',
  },
  keepRecentToolRoundsHint: {
    id: 'chatSettings.liveCompact.keepRecentToolRoundsHint',
    defaultMessage: 'The last few finished tool rounds stay untouched in the original text.',
  },
  minTokens: {
    id: 'chatSettings.liveCompact.minTokens',
    defaultMessage: 'Compact above (tokens)',
  },
  minTokensHint: {
    id: 'chatSettings.liveCompact.minTokensHint',
    defaultMessage: 'The context only gets cut once it reaches this token count.',
  },
  pointerTokens: {
    id: 'chatSettings.liveCompact.pointerTokens',
    defaultMessage: 'Pointer above (tokens)',
  },
  pointerTokensHint: {
    id: 'chatSettings.liveCompact.pointerTokensHint',
    defaultMessage:
      'A single tool result larger than this keeps only a pointer. 0 follows the card track size.',
  },
  upstreams: {
    id: 'chatSettings.liveCompact.upstreams',
    defaultMessage: 'Routed providers',
  },
  upstreamsHint: {
    id: 'chatSettings.liveCompact.upstreamsHint',
    defaultMessage:
      'These providers are pointed at the proxy automatically while Live Compact is on, and restored when it is turned off.',
  },
  noUpstreams: {
    id: 'chatSettings.liveCompact.noUpstreams',
    defaultMessage:
      'No custom providers configured yet. Configure one under Settings → Models to route it.',
  },
  copyProxyAddress: {
    id: 'chatSettings.liveCompact.copyProxyAddress',
    defaultMessage: 'Copy proxy address',
  },
  copied: {
    id: 'chatSettings.liveCompact.copied',
    defaultMessage: 'Copied',
  },
  status: {
    id: 'chatSettings.liveCompact.status',
    defaultMessage: 'Proxy status',
  },
  running: {
    id: 'chatSettings.liveCompact.running',
    defaultMessage: 'Running on port {port}',
  },
  stopped: {
    id: 'chatSettings.liveCompact.stopped',
    defaultMessage: 'Stopped',
  },
  start: {
    id: 'chatSettings.liveCompact.start',
    defaultMessage: 'Start',
  },
  stop: {
    id: 'chatSettings.liveCompact.stop',
    defaultMessage: 'Stop',
  },
  refresh: {
    id: 'chatSettings.liveCompact.refresh',
    defaultMessage: 'Refresh',
  },
  counters: {
    id: 'chatSettings.liveCompact.counters',
    defaultMessage:
      '{requests} requests, {compacted} compacted, {cards} cards, {chars} chars saved',
  },
  recallTitle: {
    id: 'chatSettings.liveCompact.recallTitle',
    defaultMessage: 'Recall original text',
  },
  recallHint: {
    id: 'chatSettings.liveCompact.recallHint',
    defaultMessage:
      'Every compact card tells the model to call {tool} with the card id, so the full original result can be read back on demand.',
  },
  recallRegistered: {
    id: 'chatSettings.liveCompact.recallRegistered',
    defaultMessage: 'Registered with Goose as an extension',
  },
  recallPending: {
    id: 'chatSettings.liveCompact.recallPending',
    defaultMessage: 'Not registered yet — start the proxy to enable recall',
  },
  recallFailed: {
    id: 'chatSettings.liveCompact.recallFailed',
    defaultMessage: 'Could not register the recall extension: {error}',
  },
  storedCards: {
    id: 'chatSettings.liveCompact.storedCards',
    defaultMessage: '{count} tool results stored locally',
  },
  clearCards: {
    id: 'chatSettings.liveCompact.clearCards',
    defaultMessage: 'Clear stored text',
  },
});

type ProxyUpstream = {
  id: string;
  name: string;
  baseUrl: string;
  proxyBaseUrl: string | null;
};

type ProxyStatus = {
  running: boolean;
  port: number | null;
  mcpUrl: string | null;
  cardCount: number;
  upstreams: ProxyUpstream[];
  counters: {
    requests: number;
    compactedRequests: number;
    compactedCards: number;
    elidedBlobs: number;
    beforeChars: number;
    afterChars: number;
    lastError?: string;
  };
};

export const LiveCompactSettings = () => {
  const intl = useIntl();
  const [settings, setSettings] = useState<LiveCompactSettingsValue>(defaultLiveCompactSettings);
  const [status, setStatus] = useState<ProxyStatus | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [extension, setExtension] = useState<LiveCompactExtensionStatus | null>(null);

  const refreshStatus = useCallback(async () => {
    const next = await window.electron.getLiveCompactStatus();
    setStatus(next as ProxyStatus);
    return next as ProxyStatus;
  }, []);

  const syncExtension = useCallback(async (next: ProxyStatus | null) => {
    const mcpUrl = next?.running ? next.mcpUrl : null;
    setExtension(await ensureLiveCompactExtension(mcpUrl));
  }, []);

  /** Applies the "on" state fully: derive upstreams, start the proxy, rewire
   *  provider base URLs to it, and retry routing after a moment in case a
   *  provider was saved while the proxy was starting. */
  const applyEnabled = useCallback(async () => {
    const upstreams = await deriveProxyUpstreams();
    const started = await window.electron.startLiveCompact(upstreams);
    const port = started.ok && started.running ? (started.port ?? null) : null;
    if (port !== null) {
      await pointProvidersAtProxy(port);
    }
    setStatus((await refreshStatus()) as ProxyStatus);
    if (port !== null) {
      // A provider edited while the proxy came up is picked up on the next call.
      window.setTimeout(() => {
        void pointProvidersAtProxy(port).then(() => refreshStatus());
      }, 2500);
    }
  }, [refreshStatus]);

  /** Applies the "off" state: restore provider base URLs, then stop the proxy. */
  const applyDisabled = useCallback(async () => {
    await restoreProviderBaseUrls();
    await window.electron.stopLiveCompact();
    setStatus((await refreshStatus()) as ProxyStatus);
  }, [refreshStatus]);

  useEffect(() => {
    window.electron.getSetting('liveCompact').then((value) => {
      setSettings({ ...defaultLiveCompactSettings, ...(value ?? {}) });
    });
    refreshStatus().then(syncExtension);
  }, [refreshStatus, syncExtension]);

  const persist = useCallback(
    async (next: LiveCompactSettingsValue) => {
      setSettings(next);
      await window.electron.setSetting('liveCompact', next);
    },
    []
  );

  const handleToggle = async (enabled: boolean) => {
    await persist({ ...settings, enabled });
    if (enabled) {
      await applyEnabled();
    } else {
      await applyDisabled();
    }
    await syncExtension(await refreshStatus());
  };

  const handleRestart = async () => {
    await applyEnabled();
    await syncExtension(await refreshStatus());
  };

  const handleClearCards = async () => {
    await window.electron.clearLiveCompactCards();
    await refreshStatus();
  };

  const handleCopy = async (upstream: ProxyUpstream) => {
    const address = upstream.proxyBaseUrl ?? '';
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopiedId(upstream.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const upstreams = status?.upstreams ?? [];

  return (
    <div className="space-y-4 py-2 px-2">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-text-primary">{intl.formatMessage(i18n.title)}</h3>
          <p className="text-xs text-text-secondary max-w-md mt-[2px]">
            {intl.formatMessage(i18n.description)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-secondary">{intl.formatMessage(i18n.enable)}</span>
          <Switch checked={settings.enabled} onCheckedChange={handleToggle} variant="mono" />
        </div>
      </div>

      <p className="text-xs text-text-secondary">{intl.formatMessage(i18n.enableHint)}</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="space-y-1">
          <span className="block text-xs text-text-secondary">
            {intl.formatMessage(i18n.keepRecentToolRounds)}
          </span>
          <div className="text-sm text-text-primary">{settings.keepRecentToolRounds}</div>
          <span className="block text-xs text-textSubtle">
            {intl.formatMessage(i18n.keepRecentToolRoundsHint)}
          </span>
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-text-secondary">
            {intl.formatMessage(i18n.minTokens)}
          </span>
          <div className="text-sm text-text-primary">{settings.minTokensBeforeCompact}</div>
          <span className="block text-xs text-textSubtle">
            {intl.formatMessage(i18n.minTokensHint)}
          </span>
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-text-secondary">
            {intl.formatMessage(i18n.pointerTokens)}
          </span>
          <div className="text-sm text-text-primary">{settings.pointerTokens}</div>
          <span className="block text-xs text-textSubtle">
            {intl.formatMessage(i18n.pointerTokensHint)}
          </span>
        </label>
      </div>

      <div className="space-y-2">
        <div>
          <h4 className="text-sm text-text-primary">{intl.formatMessage(i18n.upstreams)}</h4>
          <p className="text-xs text-text-secondary">{intl.formatMessage(i18n.upstreamsHint)}</p>
        </div>

        {upstreams.length === 0 && (
          <p className="text-xs text-text-secondary">{intl.formatMessage(i18n.noUpstreams)}</p>
        )}

        {upstreams.map((upstream) => (
          <div
            key={upstream.id}
            data-testid={`live-compact-upstream-${upstream.id}`}
            className="flex flex-wrap items-center gap-2 rounded-md border border-border-primary px-2 py-1.5"
          >
            <span className="text-sm text-text-primary">{upstream.name}</span>
            <span className="text-xs text-text-secondary">{upstream.baseUrl}</span>
            {upstream.proxyBaseUrl && (
              <code className="text-xs text-text-secondary">{upstream.proxyBaseUrl}</code>
            )}
            {upstream.proxyBaseUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto"
                aria-label={intl.formatMessage(i18n.copyProxyAddress)}
                onClick={() => handleCopy(upstream)}
              >
                {copiedId === upstream.id ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-1 border-t border-border-primary pt-2">
        <h4 className="text-sm text-text-primary">{intl.formatMessage(i18n.recallTitle)}</h4>
        <p className="text-xs text-text-secondary">
          {intl.formatMessage(i18n.recallHint, {
            tool: liveCompactToolName(LIVE_COMPACT_CARD_TOOL),
          })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="live-compact-recall-state"
            className={`text-xs ${extension?.registered ? 'text-green-600' : 'text-text-secondary'}`}
          >
            {intl.formatMessage(extension?.registered ? i18n.recallRegistered : i18n.recallPending)}
          </span>
          <span className="text-xs text-text-secondary">
            {intl.formatMessage(i18n.storedCards, { count: status?.cardCount ?? 0 })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!status?.cardCount}
            onClick={handleClearCards}
          >
            <Trash2 className="h-4 w-4" />
            {intl.formatMessage(i18n.clearCards)}
          </Button>
        </div>
        {extension?.error && (
          <p className="text-xs text-red-500">
            {intl.formatMessage(i18n.recallFailed, { error: extension.error })}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border-primary pt-2">
        <span className="text-xs text-text-secondary">{intl.formatMessage(i18n.status)}</span>
        <span className="text-xs text-text-primary">
          {status?.running
            ? intl.formatMessage(i18n.running, { port: status.port ?? settings.port })
            : intl.formatMessage(i18n.stopped)}
        </span>
        {status && (
          <span className="text-xs text-text-secondary">
            {intl.formatMessage(i18n.counters, {
              requests: status.counters.requests,
              compacted: status.counters.compactedRequests,
              cards: status.counters.compactedCards,
              chars: Math.max(0, status.counters.beforeChars - status.counters.afterChars),
            })}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={refreshStatus}>
            <RefreshCw className="h-4 w-4" />
            {intl.formatMessage(i18n.refresh)}
          </Button>
          {status?.running ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => handleToggle(false)}>
              <Square className="h-4 w-4" />
              {intl.formatMessage(i18n.stop)}
            </Button>
          ) : (
            <Button type="button" variant="ghost" size="sm" onClick={handleRestart}>
              <Play className="h-4 w-4" />
              {intl.formatMessage(i18n.start)}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
