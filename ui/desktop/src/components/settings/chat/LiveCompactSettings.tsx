import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Play, Plus, RefreshCw, Square, Trash2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Switch } from '../../ui/switch';
import { defineMessages, useIntl } from '../../../i18n';
import {
  defaultLiveCompactSettings,
  type LiveCompactSettings as LiveCompactSettingsValue,
  type LiveCompactUpstreamSetting,
} from '../../../utils/settings';
import {
  ensureLiveCompactExtension,
  LIVE_COMPACT_CARD_TOOL,
  liveCompactToolName,
  type LiveCompactExtensionStatus,
} from '../../../acp/liveCompactExtension';

const i18n = defineMessages({
  title: {
    id: 'chatSettings.liveCompact.title',
    defaultMessage: 'Live Compact',
  },
  description: {
    id: 'chatSettings.liveCompact.description',
    defaultMessage:
      'Run a local proxy that shortens old tool output before each request reaches your provider. Nothing is sent to a model, and your conversation stays untouched.',
  },
  enable: {
    id: 'chatSettings.liveCompact.enable',
    defaultMessage: 'Enable Live Compact proxy',
  },
  enableHint: {
    id: 'chatSettings.liveCompact.enableHint',
    defaultMessage: 'Point your provider base URL at the proxy address below to activate it.',
  },
  portLabel: {
    id: 'chatSettings.liveCompact.portLabel',
    defaultMessage: 'Port',
  },
  keepRecentToolRounds: {
    id: 'chatSettings.liveCompact.keepRecentToolRounds',
    defaultMessage: 'Recent tool rounds kept',
  },
  minTokens: {
    id: 'chatSettings.liveCompact.minTokens',
    defaultMessage: 'Compact above (tokens)',
  },
  pointerTokens: {
    id: 'chatSettings.liveCompact.pointerTokens',
    defaultMessage: 'Pointer above (tokens)',
  },
  upstreams: {
    id: 'chatSettings.liveCompact.upstreams',
    defaultMessage: 'Upstreams',
  },
  upstreamsHint: {
    id: 'chatSettings.liveCompact.upstreamsHint',
    defaultMessage:
      'Each upstream is a real provider base URL. Use the proxy address as the provider base URL in Goose.',
  },
  noUpstreams: {
    id: 'chatSettings.liveCompact.noUpstreams',
    defaultMessage: 'No upstreams yet. Add one to route requests through the proxy.',
  },
  upstreamId: {
    id: 'chatSettings.liveCompact.upstreamId',
    defaultMessage: 'ID',
  },
  upstreamName: {
    id: 'chatSettings.liveCompact.upstreamName',
    defaultMessage: 'Name',
  },
  upstreamBaseUrl: {
    id: 'chatSettings.liveCompact.upstreamBaseUrl',
    defaultMessage: 'Base URL',
  },
  addUpstream: {
    id: 'chatSettings.liveCompact.addUpstream',
    defaultMessage: 'Add upstream',
  },
  invalidUpstream: {
    id: 'chatSettings.liveCompact.invalidUpstream',
    defaultMessage: 'ID and an http(s) base URL are required.',
  },
  copyProxyAddress: {
    id: 'chatSettings.liveCompact.copyProxyAddress',
    defaultMessage: 'Copy proxy address',
  },
  copied: {
    id: 'chatSettings.liveCompact.copied',
    defaultMessage: 'Copied',
  },
  removeUpstream: {
    id: 'chatSettings.liveCompact.removeUpstream',
    defaultMessage: 'Remove upstream',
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

type ProxyStatus = {
  running: boolean;
  port: number | null;
  mcpUrl: string | null;
  cardCount: number;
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

const emptyUpstream: LiveCompactUpstreamSetting = { id: '', name: '', baseUrl: '' };

function proxyAddress(port: number, upstreamId: string): string {
  return `http://127.0.0.1:${port}/up/${upstreamId}`;
}

export const LiveCompactSettings = () => {
  const intl = useIntl();
  const [settings, setSettings] = useState<LiveCompactSettingsValue>(defaultLiveCompactSettings);
  const [status, setStatus] = useState<ProxyStatus | null>(null);
  const [draft, setDraft] = useState<LiveCompactUpstreamSetting>(emptyUpstream);
  const [draftError, setDraftError] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [extension, setExtension] = useState<LiveCompactExtensionStatus | null>(null);

  const refreshStatus = useCallback(async () => {
    const next = await window.electron.getLiveCompactStatus();
    setStatus(next);
    return next;
  }, []);

  const syncExtension = useCallback(async (next: ProxyStatus | null) => {
    const mcpUrl = next?.running ? next.mcpUrl : null;
    setExtension(await ensureLiveCompactExtension(mcpUrl));
  }, []);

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
      await refreshStatus();
    },
    [refreshStatus]
  );

  const updateNumber = (
    key: 'port' | 'keepRecentToolRounds' | 'minTokensBeforeCompact' | 'pointerTokens',
    raw: string
  ) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return;
    }
    persist({ ...settings, [key]: Math.round(parsed) });
  };

  const handleAddUpstream = async () => {
    const id = draft.id.trim();
    const baseUrl = draft.baseUrl.trim();
    if (!id || !/^https?:\/\//.test(baseUrl)) {
      setDraftError(true);
      return;
    }
    setDraftError(false);
    setDraft(emptyUpstream);
    await persist({
      ...settings,
      upstreams: [
        ...settings.upstreams,
        { id, name: draft.name.trim() || id, baseUrl: baseUrl.replace(/\/+$/, '') },
      ],
    });
  };

  const handleRemoveUpstream = async (id: string) => {
    await persist({ ...settings, upstreams: settings.upstreams.filter((item) => item.id !== id) });
  };

  const handleCopy = async (upstream: LiveCompactUpstreamSetting) => {
    await navigator.clipboard.writeText(proxyAddress(settings.port, upstream.id));
    setCopiedId(upstream.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleToggle = async (enabled: boolean) => {
    await persist({ ...settings, enabled });
    await window.electron.restartLiveCompact();
    await syncExtension(await refreshStatus());
  };

  const handleRestart = async () => {
    await window.electron.restartLiveCompact();
    await syncExtension(await refreshStatus());
  };

  const handleClearCards = async () => {
    await window.electron.clearLiveCompactCards();
    await refreshStatus();
  };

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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="space-y-1">
          <span className="block text-xs text-text-secondary">
            {intl.formatMessage(i18n.portLabel)}
          </span>
          <Input
            type="number"
            min={1}
            max={65535}
            value={settings.port}
            onChange={(event) => updateNumber('port', event.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-text-secondary">
            {intl.formatMessage(i18n.keepRecentToolRounds)}
          </span>
          <Input
            type="number"
            min={0}
            value={settings.keepRecentToolRounds}
            onChange={(event) => updateNumber('keepRecentToolRounds', event.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-text-secondary">
            {intl.formatMessage(i18n.minTokens)}
          </span>
          <Input
            type="number"
            min={0}
            value={settings.minTokensBeforeCompact}
            onChange={(event) => updateNumber('minTokensBeforeCompact', event.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-text-secondary">
            {intl.formatMessage(i18n.pointerTokens)}
          </span>
          <Input
            type="number"
            min={0}
            value={settings.pointerTokens}
            onChange={(event) => updateNumber('pointerTokens', event.target.value)}
          />
        </label>
      </div>

      <div className="space-y-2">
        <div>
          <h4 className="text-sm text-text-primary">{intl.formatMessage(i18n.upstreams)}</h4>
          <p className="text-xs text-text-secondary">{intl.formatMessage(i18n.upstreamsHint)}</p>
        </div>

        {settings.upstreams.length === 0 && (
          <p className="text-xs text-text-secondary">{intl.formatMessage(i18n.noUpstreams)}</p>
        )}

        {settings.upstreams.map((upstream) => (
          <div
            key={upstream.id}
            data-testid={`live-compact-upstream-${upstream.id}`}
            className="flex flex-wrap items-center gap-2 rounded-md border border-border-primary px-2 py-1.5"
          >
            <span className="text-sm text-text-primary">{upstream.name}</span>
            <span className="text-xs text-text-secondary">{upstream.baseUrl}</span>
            <code className="text-xs text-text-secondary">
              {proxyAddress(settings.port, upstream.id)}
            </code>
            <div className="ml-auto flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={intl.formatMessage(i18n.copyProxyAddress)}
                onClick={() => handleCopy(upstream)}
              >
                {copiedId === upstream.id ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={intl.formatMessage(i18n.removeUpstream)}
                onClick={() => handleRemoveUpstream(upstream.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ))}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]">
          <Input
            placeholder={intl.formatMessage(i18n.upstreamId)}
            value={draft.id}
            onChange={(event) => setDraft({ ...draft, id: event.target.value })}
          />
          <Input
            placeholder={intl.formatMessage(i18n.upstreamName)}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <Input
            placeholder={intl.formatMessage(i18n.upstreamBaseUrl)}
            value={draft.baseUrl}
            onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
          />
          <Button type="button" variant="outline" size="sm" onClick={handleAddUpstream}>
            <Plus className="h-4 w-4" />
            {intl.formatMessage(i18n.addUpstream)}
          </Button>
        </div>
        {draftError && (
          <p className="text-xs text-red-500">{intl.formatMessage(i18n.invalidUpstream)}</p>
        )}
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
