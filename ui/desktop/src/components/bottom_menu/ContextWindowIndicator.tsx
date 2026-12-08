import { defineMessages, useIntl } from '../../i18n';
import { formatTokenCount } from '../../utils/usageFormatting';

interface ContextWindowIndicatorProps {
  totalTokens: number;
  tokenLimit: number;
  onOpen?: () => void;
}

const i18n = defineMessages({
  open: {
    id: 'contextWindowIndicator.open',
    defaultMessage: '{used} of {limit} tokens used. Show what is in the context window',
  },
});

// GooseTune GPUI composer style: a slim progress track with a blue fill and a
// bare percentage, instead of the mono "used / limit" text pair.
const CONTEXT_FILL = '#6598f5';

export function ContextWindowIndicator({
  totalTokens,
  tokenLimit,
  onOpen,
}: ContextWindowIndicatorProps) {
  const intl = useIntl();
  if (!tokenLimit) return null;

  const percentage = Math.min(100, Math.round((totalTokens / tokenLimit) * 100));
  const used = formatTokenCount(totalTokens);
  const limit = formatTokenCount(tokenLimit);
  const content = (
    <span className="flex items-center gap-1.5">
      <span className="h-1 w-16 overflow-hidden rounded-full bg-background-tertiary">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.max(2, percentage)}%`, backgroundColor: CONTEXT_FILL }}
        />
      </span>
      <span className="text-xs text-text-primary/70">{percentage}%</span>
    </span>
  );

  if (!onOpen) {
    return <div className="flex h-full items-center">{content}</div>;
  }

  return (
    <button
      type="button"
      aria-label={intl.formatMessage(i18n.open, { used, limit })}
      className="flex h-full cursor-pointer items-center rounded px-1 hover:bg-background-secondary"
      onClick={onOpen}
    >
      {content}
    </button>
  );
}
