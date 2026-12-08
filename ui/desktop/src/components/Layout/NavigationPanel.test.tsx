import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionListItem } from '../../acp/sessions';
import { acpDeleteSession, acpListRecentSessions } from '../../acp/sessions';
import { Navigation } from './NavigationPanel';

const navigateMock = vi.hoisted(() => vi.fn());

vi.mock('react-router', () => ({
  useNavigate: () => navigateMock,
  useLocation: () => ({ pathname: '/', search: '' }),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

vi.mock('./NavigationContext', () => ({
  useNavigationContext: () => ({ isNavExpanded: true }),
}));

vi.mock('../ConfigContext', () => ({
  useConfig: () => ({ extensionsList: [] }),
}));

vi.mock('../../contexts/ChatContext', () => ({
  useChatContext: () => ({ chat: { sessionId: undefined } }),
}));

vi.mock('../../acp/sessions', () => ({
  acpDeleteSession: vi.fn().mockResolvedValue(undefined),
  acpGetSessionListItem: vi.fn(() => new Promise(() => {})),
  acpListRecentSessions: vi.fn(),
  acpRenameSession: vi.fn(),
}));

function session(id: string, name: string, workingDir: string): SessionListItem {
  return {
    id,
    name,
    workingDir,
    updatedAt: '2026-12-08T00:00:00Z',
    createdAt: '2026-12-08T00:00:00Z',
    messageCount: 1,
  };
}

async function renderNavigation(sessions: SessionListItem[]) {
  vi.mocked(acpListRecentSessions).mockResolvedValue(sessions);
  render(
    <IntlProvider locale="en" defaultLocale="en">
      <Navigation activeLiveVoiceSessionId={null} />
    </IntlProvider>
  );
  await screen.findByText(sessions[0].name);
}

describe('Navigation session projects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.electron.openDirectoryInExplorer = vi.fn().mockResolvedValue(undefined);
  });

  it('shows and collapses the project group even when there is only one', async () => {
    await renderNavigation([session('one', 'First', 'C:\\work')]);

    const project = screen.getByTitle('C:\\work');
    expect(project).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(project);
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(project).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(project);
    expect(screen.getByText('First')).toBeInTheDocument();
  });

  it('opens the working directory and deletes from the session context menu', async () => {
    await renderNavigation([session('one', 'First', 'C:\\work')]);

    fireEvent.contextMenu(screen.getByText('First'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open working directory' }));
    expect(window.electron.openDirectoryInExplorer).toHaveBeenCalledWith('C:\\work');

    fireEvent.contextMenu(screen.getByText('First'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await waitFor(() => expect(acpDeleteSession).toHaveBeenCalledWith('one'));
    await waitFor(() => expect(vi.mocked(acpListRecentSessions).mock.calls.length).toBeGreaterThan(1));
  });
});
