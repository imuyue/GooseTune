import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../../../../../../i18n/test-utils';
import CustomProviderForm from './CustomProviderForm';

const acp = vi.hoisted(() => ({
  acpRefreshProviderDetails: vi.fn(),
  acpListProviderModels: vi.fn(),
}));

vi.mock('../../../../../../acp/providers', () => acp);

const initialData = {
  engine: 'openai_compatible' as const,
  display_name: 'A6API-OpanAI',
  api_url: 'https://a6api.example.com',
  api_key: '',
  models: ['deepseek-v4.1-flash-1017'],
  model_details: [
    {
      id: 'deepseek-v4.1-flash-1017',
      name: 'DeepSeek V4.1 Flash',
      context: '1M',
      max_output: '128K',
      image: true,
      tool_call: true,
      attachment: false,
      reasoning_enabled: true,
      levels: [{ id: 'high', api_value: 'high' }],
    },
  ],
  supports_streaming: true,
  requires_auth: true,
  toolshim: false,
};

const renderExisting = () =>
  render(
    <CustomProviderForm
      initialData={initialData}
      isEditable
      providerId="a6api-openai"
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
      onDelete={vi.fn()}
    />,
    { wrapper: IntlTestWrapper }
  );

describe('CustomProviderForm reference layout', () => {
  it('orders the provider detail sections as in the reference design', () => {
    const { container } = renderExisting();
    const text = container.textContent ?? '';

    const sections = [
      'API Key',
      'Custom settings',
      'Model catalog',
      'Compatibility',
      'Custom Headers',
    ];
    const positions = sections.map((label) => text.indexOf(label));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('shows the stored key hint, catalog actions and expanded model details', () => {
    renderExisting();

    expect(screen.getByText('Using the saved API key.')).toBeInTheDocument();
    expect(screen.getByText('Customized model catalog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore default models' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fetch available models' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('1M')).toBeInTheDocument();
    expect(screen.getByDisplayValue('128K')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Reasoning levels' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Add level' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add model' })).toBeInTheDocument();
  });

  it('appends models reported by the provider when fetching available models', async () => {
    const user = userEvent.setup();
    acp.acpRefreshProviderDetails.mockResolvedValue(undefined);
    acp.acpListProviderModels.mockResolvedValue([
      { id: 'deepseek-v4.1-flash-1017' },
      { id: 'deepseek-v5-preview' },
    ]);
    renderExisting();

    await user.click(screen.getByRole('button', { name: 'Fetch available models' }));

    await waitFor(() =>
      expect(screen.getByTestId('model-fetch-message')).toHaveTextContent('Added 1 model(s)')
    );
    expect(acp.acpRefreshProviderDetails).toHaveBeenCalledWith('a6api-openai');
    expect(screen.getByDisplayValue('deepseek-v5-preview')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Model ID')).toHaveLength(2);
  });
});
