import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveCompactSettings } from './LiveCompactSettings';
import { IntlTestWrapper } from '../../../i18n/test-utils';
import { defaultLiveCompactSettings } from '../../../utils/settings';

const { ensureMock } = vi.hoisted(() => ({ ensureMock: vi.fn() }));

vi.mock('../../../acp/liveCompactExtension', () => ({
  LIVE_COMPACT_EXTENSION_NAME: 'live-compact',
  LIVE_COMPACT_CARD_TOOL: 'live_compact_recall',
  LIVE_COMPACT_LIST_TOOL: 'live_compact_cards',
  liveCompactToolName: (tool: string) => `live-compact__${tool}`,
  ensureLiveCompactExtension: (mcpUrl: string | null) => {
    ensureMock(mcpUrl);
    return Promise.resolve({ registered: mcpUrl !== null, mcpUrl });
  },
  removeLiveCompactExtension: () => Promise.resolve({}),
}));

const stoppedCounters = {
  requests: 0,
  compactedRequests: 0,
  compactedCards: 0,
  elidedBlobs: 0,
  beforeChars: 0,
  afterChars: 0,
};

describe('LiveCompactSettings', () => {
  beforeEach(async () => {
    await window.electron.setSetting('liveCompact', defaultLiveCompactSettings);
    vi.mocked(window.electron.setSetting).mockClear();
    ensureMock.mockClear();
    vi.mocked(window.electron.getLiveCompactStatus).mockResolvedValue({
      running: false,
      port: null,
      mcpUrl: null,
      cardCount: 0,
      counters: stoppedCounters,
    });
  });

  it('keeps the proxy stopped until the switch is turned on', async () => {
    const user = userEvent.setup();
    render(<LiveCompactSettings />, { wrapper: IntlTestWrapper });

    expect(await screen.findByText('Stopped')).toBeInTheDocument();
    expect(ensureMock).toHaveBeenCalledWith(null);

    await user.click(screen.getByRole('switch'));

    await waitFor(() =>
      expect(window.electron.setSetting).toHaveBeenLastCalledWith(
        'liveCompact',
        expect.objectContaining({ enabled: true })
      )
    );
    expect(window.electron.restartLiveCompact).toHaveBeenCalled();
  });

  it('rejects upstreams without an http base URL', async () => {
    const user = userEvent.setup();
    render(<LiveCompactSettings />, { wrapper: IntlTestWrapper });

    await user.type(screen.getByPlaceholderText('ID'), 'corp');
    await user.type(screen.getByPlaceholderText('Base URL'), 'ftp://example.com');
    await user.click(screen.getByRole('button', { name: 'Add upstream' }));

    expect(screen.getByText('ID and an http(s) base URL are required.')).toBeInTheDocument();
    expect(window.electron.setSetting).not.toHaveBeenCalledWith('liveCompact', expect.anything());
  });

  it('saves an upstream and shows the proxy address to use', async () => {
    const user = userEvent.setup();
    render(<LiveCompactSettings />, { wrapper: IntlTestWrapper });

    await user.type(screen.getByPlaceholderText('ID'), 'corp');
    await user.type(screen.getByPlaceholderText('Name'), 'Corp gateway');
    await user.type(screen.getByPlaceholderText('Base URL'), 'https://api.example.com/v1/');
    await user.click(screen.getByRole('button', { name: 'Add upstream' }));

    await waitFor(() =>
      expect(window.electron.setSetting).toHaveBeenLastCalledWith(
        'liveCompact',
        expect.objectContaining({
          upstreams: [{ id: 'corp', name: 'Corp gateway', baseUrl: 'https://api.example.com/v1' }],
        })
      )
    );

    const row = await screen.findByTestId('live-compact-upstream-corp');
    expect(within(row).getByText('http://127.0.0.1:8788/up/corp')).toBeInTheDocument();
  });

  it('reports the running proxy and what it saved', async () => {
    vi.mocked(window.electron.getLiveCompactStatus).mockResolvedValue({
      running: true,
      port: 8790,
      mcpUrl: 'http://127.0.0.1:8790/mcp',
      cardCount: 12,
      counters: {
        requests: 4,
        compactedRequests: 3,
        compactedCards: 9,
        elidedBlobs: 2,
        beforeChars: 1000,
        afterChars: 400,
      },
    });

    render(<LiveCompactSettings />, { wrapper: IntlTestWrapper });

    expect(await screen.findByText('Running on port 8790')).toBeInTheDocument();
    expect(
      screen.getByText('4 requests, 3 compacted, 9 cards, 600 chars saved')
    ).toBeInTheDocument();
    expect(screen.getByText('12 tool results stored locally')).toBeInTheDocument();
  });

  it('registers the recall extension once the proxy is running', async () => {
    vi.mocked(window.electron.getLiveCompactStatus).mockResolvedValue({
      running: true,
      port: 8790,
      mcpUrl: 'http://127.0.0.1:8790/mcp',
      cardCount: 3,
      counters: stoppedCounters,
    });

    render(<LiveCompactSettings />, { wrapper: IntlTestWrapper });

    await waitFor(() => expect(ensureMock).toHaveBeenCalledWith('http://127.0.0.1:8790/mcp'));
    expect(await screen.findByText('Registered with Goose as an extension')).toBeInTheDocument();
    expect(screen.getByTestId('live-compact-recall-state').className).toContain('text-green-600');
  });

  it('clears the stored tool results', async () => {
    const user = userEvent.setup();
    vi.mocked(window.electron.getLiveCompactStatus).mockResolvedValue({
      running: true,
      port: 8790,
      mcpUrl: 'http://127.0.0.1:8790/mcp',
      cardCount: 2,
      counters: stoppedCounters,
    });

    render(<LiveCompactSettings />, { wrapper: IntlTestWrapper });

    await user.click(await screen.findByRole('button', { name: 'Clear stored text' }));
    expect(window.electron.clearLiveCompactCards).toHaveBeenCalled();
  });
});
