import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FolderOpen, Trash2 } from 'lucide-react';
import type { SessionListItem } from '../../acp/sessions';
import { defineMessages, useIntl } from '../../i18n';

const i18n = defineMessages({
  actions: {
    id: 'navigationPanel.sessionActions',
    defaultMessage: 'Session actions',
  },
  deleteSession: {
    id: 'navigationPanel.deleteSession',
    defaultMessage: 'Delete',
  },
  openWorkingDirectory: {
    id: 'navigationPanel.openWorkingDirectory',
    defaultMessage: 'Open working directory',
  },
});

export function SessionContextMenu({
  session,
  x,
  y,
  onClose,
  onDelete,
}: {
  session: SessionListItem;
  x: number;
  y: number;
  onClose: () => void;
  onDelete: (sessionId: string) => void;
}) {
  const intl = useIntl();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-40"
        data-testid="session-menu-backdrop"
        onMouseDown={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
      />
      <div
        ref={menuRef}
        role="menu"
        aria-label={intl.formatMessage(i18n.actions)}
        data-testid="session-context-menu"
        className="fixed z-50 min-w-[194px] rounded-lg border border-border-primary bg-background-primary p-1 shadow-xl"
        style={{
          left: Math.max(4, Math.min(x, window.innerWidth - 198)),
          top: Math.max(4, Math.min(y, window.innerHeight - 100)),
        }}
      >
        <button
          type="button"
          role="menuitem"
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-text-primary hover:bg-background-secondary"
          onClick={() => {
            void window.electron.openDirectoryInExplorer(session.workingDir);
            onClose();
          }}
        >
          <FolderOpen className="h-4 w-4 text-text-secondary" />
          {intl.formatMessage(i18n.openWorkingDirectory)}
        </button>
        <button
          type="button"
          role="menuitem"
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-red-500 hover:bg-background-secondary"
          onClick={() => onDelete(session.id)}
        >
          <Trash2 className="h-4 w-4" />
          {intl.formatMessage(i18n.deleteSession)}
        </button>
      </div>
    </>,
    document.body
  );
}
