import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const readModelThinkingLevels = vi.fn();
const readThinkingEffort = vi.fn();
const saveThinkingEffort = vi.fn();
const setSessionThinkingEffort = vi.fn();
const readModelThinkingEffort = vi.fn();
const saveModelThinkingEffort = vi.fn();

vi.mock('../../acp/providers', () => ({
  acpReadModelThinkingLevels: (...args: unknown[]) => readModelThinkingLevels(...args),
  acpReadThinkingEffort: (...args: unknown[]) => readThinkingEffort(...args),
  acpSaveThinkingEffort: (...args: unknown[]) => saveThinkingEffort(...args),
  acpSetSessionThinkingEffort: (...args: unknown[]) => setSessionThinkingEffort(...args),
  readModelThinkingEffort: (...args: unknown[]) => readModelThinkingEffort(...args),
  saveModelThinkingEffort: (...args: unknown[]) => saveModelThinkingEffort(...args),
}));

vi.mock('../settings/models/modelInterface', () => ({
  fetchModelReasoning: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../toasts', () => ({ toastError: vi.fn() }));

import { ThinkingEffortIndicator } from './ThinkingEffortIndicator';
import { IntlTestWrapper } from '../../i18n/test-utils';

describe('ThinkingEffortIndicator', () => {
  beforeEach(() => {
    readModelThinkingLevels.mockResolvedValue([
      { id: 'alpha', api_value: 'alpha' },
      { id: 'beta', api_value: 'beta' },
      { id: 'gamma', api_value: 'gamma' },
    ]);
    readThinkingEffort.mockResolvedValue(undefined);
    readModelThinkingEffort.mockReturnValue(null);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  async function openMenu() {
    await userEvent.click(screen.getByRole('button', { name: 'Thinking' }));
  }

  async function closeMenu() {
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'alpha' })).toBeNull());
  }

  it('uses exactly the configured levels for this model and refreshes on open', async () => {
    render(
      <ThinkingEffortIndicator
        sessionId={null}
        provider="A6API"
        model="deepseek-v4.1-flash-1017"
      />,
      { wrapper: IntlTestWrapper }
    );

    await openMenu();
    expect(screen.getByRole('button', { name: 'Default' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'alpha' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'beta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'gamma' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Low' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'High' })).not.toBeInTheDocument();
    await closeMenu();

    readModelThinkingLevels.mockResolvedValue([{ id: 'alpha', api_value: 'alpha' }]);

    await openMenu();
    expect(screen.getByRole('button', { name: 'Default' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'alpha' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'beta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Low' })).not.toBeInTheDocument();
  });

  it('changes effort while dragging the rail with pointer capture', async () => {
    render(
      <ThinkingEffortIndicator
        sessionId={null}
        provider="A6API"
        model="deepseek-v4.1-flash-1017"
      />,
      { wrapper: IntlTestWrapper }
    );
    await openMenu();
    await screen.findByRole('button', { name: 'gamma' });

    const rail = screen.getByTestId('thinking-effort-rail');
    vi.spyOn(rail, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      width: 200,
      right: 300,
      top: 0,
      bottom: 24,
      height: 24,
      x: 100,
      y: 0,
      toJSON: () => ({}),
    });
    rail.setPointerCapture = vi.fn();
    rail.hasPointerCapture = vi.fn().mockReturnValue(true);
    rail.releasePointerCapture = vi.fn();

    fireEvent.pointerDown(rail, { clientX: 300, pointerId: 1 });
    await waitFor(() => expect(saveThinkingEffort).toHaveBeenCalledWith('gamma'));
    expect(rail.setPointerCapture).toHaveBeenCalledWith(1);

    fireEvent.pointerMove(rail, { clientX: 100, pointerId: 1 });
    await waitFor(() => expect(saveThinkingEffort).toHaveBeenCalledWith('off'));
    fireEvent.pointerUp(rail, { clientX: 300, pointerId: 1 });
    await waitFor(() => expect(saveThinkingEffort).toHaveBeenCalledWith('gamma'));
    expect(rail.releasePointerCapture).toHaveBeenCalledWith(1);

    saveThinkingEffort.mockClear();
    fireEvent.pointerMove(rail, { clientX: 300, pointerId: 1 });
    expect(saveThinkingEffort).not.toHaveBeenCalled();
  });
});
