import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../../i18n/test-utils';
import { SessionContextMenu } from './SessionContextMenu';

const session = {
  id: 'session-1',
  name: 'Example session',
  workingDir: 'C:\\work\\project',
  updatedAt: '2026-12-08T00:00:00Z',
  createdAt: '2026-12-08T00:00:00Z',
  messageCount: 2,
};

describe('SessionContextMenu', () => {
  it('opens the session working directory', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const openDirectory = vi.fn();
    window.electron.openDirectoryInExplorer = openDirectory;
    render(
      <SessionContextMenu session={session} x={40} y={60} onClose={onClose} onDelete={vi.fn()} />,
      { wrapper: IntlTestWrapper }
    );

    await user.click(screen.getByRole('menuitem', { name: 'Open working directory' }));
    expect(openDirectory).toHaveBeenCalledWith('C:\\work\\project');
    expect(onClose).toHaveBeenCalled();
  });

  it('deletes the selected session and closes with Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onDelete = vi.fn();
    render(
      <SessionContextMenu session={session} x={40} y={60} onClose={onClose} onDelete={onDelete} />,
      { wrapper: IntlTestWrapper }
    );

    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith('session-1');

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
