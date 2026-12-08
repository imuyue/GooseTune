import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../../i18n/test-utils';
import AgentLoopSettings from './AgentLoopSettings';

const config = vi.hoisted(() => ({
  read: vi.fn(),
  remove: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('../ConfigContext', () => ({ useConfig: () => config }));

vi.mock('../../acp/config', () => ({ hasConfiguredSecret: () => false }));

const values: Record<string, unknown> = {
  GOOSE_MAX_TURNS: 1000,
  GOOSE_AUTO_COMPACT_THRESHOLD: 0.8,
  GOOSE_AUTO_COMPACT_TOKEN_LIMIT: 225000,
  GOOSE_SLASH_COMMANDS_ENABLED: true,
  GOOSE_TOOL_PAIR_SUMMARIZATION: false,
  GOOSE_TOOL_CALL_CUTOFF: undefined,
  GOOSE_STANDALONE_COMPACTION: false,
  GOOSE_RECIPE_RETRY_TIMEOUT_SECONDS: 300,
  GOOSE_RECIPE_ON_FAILURE_TIMEOUT_SECONDS: 600,
  GOOSE_STOP_HOOK_BLOCK_CAP: 8,
  GOOSE_AUTO_EFFORT_ENABLED: false,
  TYPESAFE_API_KEY: undefined,
};

describe('AgentLoopSettings compaction settings', () => {
  it('exposes the standalone compaction switch and persists it', async () => {
    const user = userEvent.setup();
    config.read.mockImplementation((key: string) => Promise.resolve(values[key]));
    config.upsert.mockResolvedValue(undefined);
    config.remove.mockResolvedValue(undefined);

    render(<AgentLoopSettings />, { wrapper: IntlTestWrapper });

    const toggle = await screen.findByRole('checkbox', {
      name: 'Enable Standalone compaction request',
    });
    expect(toggle).not.toBeChecked();

    await user.click(toggle);

    await waitFor(() =>
      expect(config.upsert).toHaveBeenCalledWith('GOOSE_STANDALONE_COMPACTION', true, false)
    );
    expect(toggle).toBeChecked();
  });

  it('restores a stored standalone compaction value', async () => {
    config.read.mockImplementation((key: string) =>
      Promise.resolve(key === 'GOOSE_STANDALONE_COMPACTION' ? true : values[key])
    );

    render(<AgentLoopSettings />, { wrapper: IntlTestWrapper });

    expect(
      await screen.findByRole('checkbox', { name: 'Enable Standalone compaction request' })
    ).toBeChecked();
  });
});
