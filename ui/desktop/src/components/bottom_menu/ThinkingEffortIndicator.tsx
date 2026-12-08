import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { SlidersHorizontal } from 'lucide-react';
import {
  acpReadThinkingEffort,
  acpSaveThinkingEffort,
  acpSetSessionThinkingEffort,
  acpReadModelThinkingLevels,
  readModelThinkingEffort,
  saveModelThinkingEffort,
} from '../../acp/providers';
import { fetchModelReasoning } from '../settings/models/modelInterface';
import { defineMessages, useIntl } from '../../i18n';
import { toastError } from '../../toasts';
import type { ThinkingEffort } from '../../types/providers';

const i18n = defineMessages({
  thinking: {
    id: 'thinkingEffortIndicator.thinking',
    defaultMessage: 'Thinking',
  },
  effortOff: {
    id: 'thinkingEffortIndicator.off',
    defaultMessage: 'Default',
  },
  effortLow: {
    id: 'thinkingEffortIndicator.low',
    defaultMessage: 'Low',
  },
  effortMedium: {
    id: 'thinkingEffortIndicator.medium',
    defaultMessage: 'Medium',
  },
  effortHigh: {
    id: 'thinkingEffortIndicator.high',
    defaultMessage: 'High',
  },
  effortXhigh: {
    id: 'thinkingEffortIndicator.xhigh',
    defaultMessage: 'Extra high',
  },
  effortMax: {
    id: 'thinkingEffortIndicator.max',
    defaultMessage: 'Max',
  },
});

const effortMessages = defineMessages({
  defaultEffort: { id: 'thinkingEffort.defaultEffort', defaultMessage: 'Default' },
  levelOff: { id: 'thinkingEffort.levelOff', defaultMessage: 'Default' },
  levelNone: { id: 'thinkingEffort.levelNone', defaultMessage: 'None' },
  levelMinimal: { id: 'thinkingEffort.levelMinimal', defaultMessage: 'Minimal' },
  levelLow: { id: 'thinkingEffort.levelLow', defaultMessage: 'Low' },
  levelMedium: { id: 'thinkingEffort.levelMedium', defaultMessage: 'Medium' },
  levelHigh: { id: 'thinkingEffort.levelHigh', defaultMessage: 'High' },
  levelXhigh: { id: 'thinkingEffort.levelXhigh', defaultMessage: 'Very high' },
  levelMax: { id: 'thinkingEffort.levelMax', defaultMessage: 'Max' },
  levelUltra: { id: 'thinkingEffort.levelUltra', defaultMessage: 'Ultra' },
});

type Level = { id: string; label: string };

const DEFAULT_LEVELS: Level[] = [
  { id: 'off', label: 'Default' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'xhigh', label: 'Extra high' },
  { id: 'max', label: 'Max' },
];

// GooseTune GPUI reasoning popover palette: blue-to-purple rail with a white
// thumb and bare tick dots.
const RAIL_GRADIENT = 'linear-gradient(90deg, #3286ed 0%, #cb72ea 100%)';

interface ThinkingEffortIndicatorProps {
  sessionId: string | null;
  provider: string | null;
  model: string | null;
}

export function ThinkingEffortIndicator({
  sessionId,
  provider,
  model,
}: ThinkingEffortIndicatorProps) {
  const intl = useIntl();
  const [effort, setEffort] = useState<string>('off');
  const [supported, setSupported] = useState<boolean | null>(null);
  const [customLevels, setCustomLevels] = useState<Level[] | null>(null);
  const railRef = useRef<HTMLDivElement>(null);

  const baseLabels: Record<string, string> = useMemo(
    () => ({
      off: intl.formatMessage(effortMessages.levelOff),
      none: intl.formatMessage(effortMessages.levelNone),
      minimal: intl.formatMessage(effortMessages.levelMinimal),
      low: intl.formatMessage(effortMessages.levelLow),
      medium: intl.formatMessage(effortMessages.levelMedium),
      high: intl.formatMessage(effortMessages.levelHigh),
      xhigh: intl.formatMessage(effortMessages.levelXhigh),
      max: intl.formatMessage(effortMessages.levelMax),
      ultra: intl.formatMessage(effortMessages.levelUltra),
    }),
    [intl]
  );

  const reloadCustomLevels = useCallback(() => {
    if (!provider || !model) {
      setCustomLevels(null);
      return;
    }
    acpReadModelThinkingLevels(provider, model)
      .then((levels) => {
        if (!levels || levels.length === 0) {
          setCustomLevels(null);
          return;
        }
        const seen = new Set(['off']);
        const mapped: Level[] = [];
        for (const level of levels) {
          if (!level.id || seen.has(level.id)) continue;
          seen.add(level.id);
          mapped.push({ id: level.id, label: level.id });
        }
        setCustomLevels(mapped);
      })
      .catch(() => setCustomLevels(null));
  }, [provider, model]);

  useEffect(() => {
    reloadCustomLevels();
  }, [reloadCustomLevels]);

  useEffect(() => {
    setEffort('off');
    setSupported(null);
    if (!provider || !model) return;
    let cancelled = false;

    const saved = readModelThinkingEffort(provider, model);
    acpReadThinkingEffort()
      .then((value) => {
        if (!cancelled) setEffort(saved ?? value ?? 'off');
      })
      .catch(() => {
        if (!cancelled) setEffort(saved ?? 'off');
      });

    fetchModelReasoning(provider, model).then((reasoning) => {
      if (!cancelled) setSupported(reasoning === false ? false : true);
    });
    return () => {
      cancelled = true;
    };
  }, [provider, model]);

  const levels = useMemo<Level[]>(() => {
    const configured = customLevels ?? DEFAULT_LEVELS.slice(1);
    const seen = new Set(['off']);
    const tail = configured
      .filter((level) => {
        if (seen.has(level.id)) return false;
        seen.add(level.id);
        return true;
      })
      .map((level) => ({ id: level.id, label: baseLabels[level.id] ?? level.label }));
    return [{ id: 'off', label: baseLabels.off }, ...tail];
  }, [customLevels, baseLabels]);

  const current = levels.some((level) => level.id === effort) ? effort : 'off';
  const currentLabel = levels.find((level) => level.id === current)?.label ?? baseLabels.off;
  const currentIndex = levels.findIndex((level) => level.id === current);
  const thumbPosition = levels.length > 1 ? (currentIndex / (levels.length - 1)) * 100 : 0;

  const selectEffort = useCallback(
    (next: Level) => {
      setEffort(next.id);
      if (provider && model) saveModelThinkingEffort(provider, model, next.id);
      (async () => {
        try {
          if (sessionId) {
            await acpSetSessionThinkingEffort(sessionId, next.id as ThinkingEffort);
          } else {
            await acpSaveThinkingEffort(next.id as ThinkingEffort);
          }
        } catch (error) {
          toastError({
            title: intl.formatMessage(i18n.thinking),
            msg: `${error}`,
          });
        }
      })();
    },
    [sessionId, provider, model, intl]
  );

  const updateFromPointer = useCallback(
    (clientX: number) => {
      const rail = railRef.current;
      if (!rail) return;
      const rect = rail.getBoundingClientRect();
      if (rect.width === 0) return;
      const fraction = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const index = Math.round(fraction * (levels.length - 1));
      const next = levels[index];
      if (next && next.id !== effort) selectEffort(next);
    },
    [effort, levels, selectEffort]
  );

  const draggingRef = useRef(false);

  if (supported === false) return null;

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) reloadCustomLevels();
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={intl.formatMessage(i18n.thinking)}
          className="flex h-full shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded px-1 hover:bg-background-secondary"
          data-testid="thinking-effort-indicator"
        >
          <SlidersHorizontal size={14} className="rotate-90 text-text-primary/60" />
          <span className="text-xs text-text-primary/70">{currentLabel}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="w-64 p-3">
        <div className="text-sm font-medium text-text-primary">{currentLabel}</div>
        <div
          ref={railRef}
          onPointerDown={(event) => {
            event.preventDefault();
            draggingRef.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            updateFromPointer(event.clientX);
          }}
          onPointerMove={(event) => {
            if (draggingRef.current) updateFromPointer(event.clientX);
          }}
          onPointerUp={(event) => {
            updateFromPointer(event.clientX);
            draggingRef.current = false;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
          onLostPointerCapture={() => {
            draggingRef.current = false;
          }}
          className="relative mt-4 h-4 cursor-pointer touch-none"
          data-testid="thinking-effort-rail"
        >
          <div
            className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full"
            style={{ background: RAIL_GRADIENT }}
          />
          {levels.map((level, index) => (
            <div
              key={level.id}
              className="absolute top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/60"
              style={{ left: `${levels.length > 1 ? (index / (levels.length - 1)) * 100 : 0}%` }}
            />
          ))}
          <div
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow ring-1 ring-black/20"
            style={{ left: `${thumbPosition}%` }}
            data-testid="thinking-effort-thumb"
          />
        </div>
        <div className="mt-2 flex justify-between gap-1 text-xs text-text-secondary">
          {levels.map((level) => (
            <button
              key={level.id}
              type="button"
              className={`cursor-pointer rounded px-1 py-0.5 hover:bg-background-secondary ${
                level.id === current ? 'text-text-primary' : ''
              }`}
              onClick={() => selectEffort(level)}
            >
              {level.label}
            </button>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
