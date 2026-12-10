import React, { useState, useEffect, useRef } from 'react';
import { Input } from '../../../../../ui/input';
import { Select } from '../../../../../ui/Select';
import { Button } from '../../../../../ui/button';
import { SecureStorageNotice } from '../SecureStorageNotice';
import { Switch } from '../../../../../ui/switch';
import { TooltipWrapper } from '../../../subcomponents/buttons/TooltipWrapper';
import { acpListProviderModels, acpRefreshProviderDetails } from '../../../../../../acp/providers';
import type {
  CustomModelDetails,
  UpdateCustomProviderRequest,
} from '../../../../../../types/providers';
import type { ProviderTemplateDto } from '@aaif/goose-acp-client';
import {
  Plus,
  X,
  Trash2,
  AlertTriangle,
  ExternalLink,
  Search,
  Settings,
  ChevronDown,
  ChevronRight,
  GripVertical,
  HelpCircle,
} from 'lucide-react';
import { cn } from '../../../../../../utils';
import ProviderCatalogPicker from '../ProviderCatalogPicker';
import { defineMessages, useIntl } from '../../../../../../i18n';

const i18n = defineMessages({
  chooseSetup: {
    id: 'customProviderForm.chooseSetup',
    defaultMessage: "Choose how you'd like to set up your provider.",
  },
  startFromTemplate: {
    id: 'customProviderForm.startFromTemplate',
    defaultMessage: 'Start from a provider template',
  },
  startFromTemplateDesc: {
    id: 'customProviderForm.startFromTemplateDesc',
    defaultMessage: "Pick a known provider and we'll auto-fill the configuration",
  },
  configureManually: {
    id: 'customProviderForm.configureManually',
    defaultMessage: 'Configure manually',
  },
  configureManuallyDesc: {
    id: 'customProviderForm.configureManuallyDesc',
    defaultMessage: 'Enter all provider details yourself',
  },
  cancel: {
    id: 'customProviderForm.cancel',
    defaultMessage: 'Cancel',
  },
  back: {
    id: 'customProviderForm.back',
    defaultMessage: '← Back',
  },
  usingTemplate: {
    id: 'customProviderForm.usingTemplate',
    defaultMessage: 'Using template: {name}',
  },
  docs: {
    id: 'customProviderForm.docs',
    defaultMessage: 'Docs',
  },
  clear: {
    id: 'customProviderForm.clear',
    defaultMessage: 'Clear',
  },
  apiProtocol: {
    id: 'customProviderForm.apiProtocol',
    defaultMessage: 'API protocol',
  },
  protocolOpenAiCompletions: {
    id: 'customProviderForm.protocolOpenAiCompletions',
    defaultMessage: 'OpenAI Chat Completions',
  },
  protocolOpenAiResponses: {
    id: 'customProviderForm.protocolOpenAiResponses',
    defaultMessage: 'OpenAI Responses',
  },
  protocolAnthropicMessages: {
    id: 'customProviderForm.protocolAnthropicMessages',
    defaultMessage: 'Anthropic Messages',
  },
  protocolGemini: {
    id: 'customProviderForm.protocolGemini',
    defaultMessage: 'Gemini API',
  },
  protocolOllama: {
    id: 'customProviderForm.protocolOllama',
    defaultMessage: 'Ollama API',
  },
  displayName: {
    id: 'customProviderForm.displayName',
    defaultMessage: 'Display Name',
  },
  displayNamePlaceholder: {
    id: 'customProviderForm.displayNamePlaceholder',
    defaultMessage: 'Your Provider Name',
  },
  apiUrl: {
    id: 'customProviderForm.apiUrl',
    defaultMessage: 'API URL',
  },
  apiUrlPlaceholder: {
    id: 'customProviderForm.apiUrlPlaceholder',
    defaultMessage: 'https://api.example.com',
  },
  apiBasePath: {
    id: 'customProviderForm.apiBasePath',
    defaultMessage: 'API Base Path (optional)',
  },
  apiBasePathHint: {
    id: 'customProviderForm.apiBasePathHint',
    defaultMessage:
      "Override the default API path. Leave blank to use the provider's default path.",
  },
  authentication: {
    id: 'customProviderForm.authentication',
    defaultMessage: 'Authentication',
  },
  authHint: {
    id: 'customProviderForm.authHint',
    defaultMessage: "Local LLMs like Ollama typically don't require an API key.",
  },
  requiresApiKey: {
    id: 'customProviderForm.requiresApiKey',
    defaultMessage: 'This provider requires an API key',
  },
  apiKey: {
    id: 'customProviderForm.apiKey',
    defaultMessage: 'API Key',
  },
  apiKeyPlaceholderExisting: {
    id: 'customProviderForm.apiKeyPlaceholderExisting',
    defaultMessage: 'Leave blank to keep existing key',
  },
  apiKeyPlaceholderNew: {
    id: 'customProviderForm.apiKeyPlaceholderNew',
    defaultMessage: 'Your API key',
  },
  availableModels: {
    id: 'customProviderForm.availableModels',
    defaultMessage: 'Available Models (comma-separated)',
  },
  modelsPlaceholder: {
    id: 'customProviderForm.modelsPlaceholder',
    defaultMessage: 'model-a, model-b, model-c',
  },
  modelCatalog: {
    id: 'customProviderForm.modelCatalog',
    defaultMessage: 'Model catalog',
  },
  modelCatalogHint: {
    id: 'customProviderForm.modelCatalogHint',
    defaultMessage: 'Model IDs can still be sent directly to a compatible API.',
  },
  addModel: {
    id: 'customProviderForm.addModel',
    defaultMessage: 'Add model',
  },
  modelId: {
    id: 'customProviderForm.modelId',
    defaultMessage: 'Model ID',
  },
  modelIdPlaceholder: {
    id: 'customProviderForm.modelIdPlaceholder',
    defaultMessage: 'Model ID, e.g. gpt-5.4',
  },
  modelName: {
    id: 'customProviderForm.modelName',
    defaultMessage: 'Display name',
  },
  contextWindow: {
    id: 'customProviderForm.contextWindow',
    defaultMessage: 'Context window',
  },
  maxOutput: {
    id: 'customProviderForm.maxOutput',
    defaultMessage: 'Max output tokens',
  },
  inputTypes: {
    id: 'customProviderForm.inputTypes',
    defaultMessage: 'Input types',
  },
  textInput: {
    id: 'customProviderForm.textInput',
    defaultMessage: 'Text',
  },
  imageInput: {
    id: 'customProviderForm.imageInput',
    defaultMessage: 'Images',
  },
  modelCapabilities: {
    id: 'customProviderForm.modelCapabilities',
    defaultMessage: 'Model capabilities',
  },
  reasoningLevels: {
    id: 'customProviderForm.reasoningLevels',
    defaultMessage: 'Reasoning levels',
  },
  levelLabel: {
    id: 'customProviderForm.levelLabel',
    defaultMessage: 'Level',
  },
  apiValue: {
    id: 'customProviderForm.apiValue',
    defaultMessage: 'API parameter value',
  },
  addLevel: {
    id: 'customProviderForm.addLevel',
    defaultMessage: 'Add level',
  },
  removeModel: {
    id: 'customProviderForm.removeModel',
    defaultMessage: 'Remove model',
  },
  expandModel: {
    id: 'customProviderForm.expandModel',
    defaultMessage: 'Expand model',
  },
  collapseModel: {
    id: 'customProviderForm.collapseModel',
    defaultMessage: 'Collapse model',
  },
  levelValueRequired: {
    id: 'customProviderForm.levelValueRequired',
    defaultMessage: 'Every reasoning level needs an API parameter value',
  },
  toolCalling: {
    id: 'customProviderForm.toolCalling',
    defaultMessage: 'Tool calling',
  },
  reasoning: {
    id: 'customProviderForm.reasoning',
    defaultMessage: 'Reasoning',
  },
  attachments: {
    id: 'customProviderForm.attachments',
    defaultMessage: 'Attachments',
  },
  supportsStreaming: {
    id: 'customProviderForm.supportsStreaming',
    defaultMessage: 'Provider supports streaming responses',
  },
  alwaysUseToolshim: {
    id: 'customProviderForm.alwaysUseToolshim',
    defaultMessage: 'Always use Toolshim for this provider',
  },
  customHeaders: {
    id: 'customProviderForm.customHeaders',
    defaultMessage: 'Custom Headers',
  },
  customHeadersHint: {
    id: 'customProviderForm.customHeadersHint',
    defaultMessage:
      'Add custom HTTP headers to include in requests to the provider. Click the "+" button to add after filling both fields.',
  },
  headerNamePlaceholder: {
    id: 'customProviderForm.headerNamePlaceholder',
    defaultMessage: 'Header name',
  },
  valuePlaceholder: {
    id: 'customProviderForm.valuePlaceholder',
    defaultMessage: 'Value',
  },
  add: {
    id: 'customProviderForm.add',
    defaultMessage: 'Add',
  },
  headerBothRequired: {
    id: 'customProviderForm.headerBothRequired',
    defaultMessage: 'Both header name and value must be entered',
  },
  headerNoSpaces: {
    id: 'customProviderForm.headerNoSpaces',
    defaultMessage: 'Header name cannot contain spaces',
  },
  headerDuplicate: {
    id: 'customProviderForm.headerDuplicate',
    defaultMessage: 'A header with this name already exists',
  },
  displayNameRequired: {
    id: 'customProviderForm.displayNameRequired',
    defaultMessage: 'Display name is required',
  },
  apiUrlRequired: {
    id: 'customProviderForm.apiUrlRequired',
    defaultMessage: 'API URL is required',
  },
  apiKeyRequired: {
    id: 'customProviderForm.apiKeyRequired',
    defaultMessage: 'API key is required',
  },
  modelsRequired: {
    id: 'customProviderForm.modelsRequired',
    defaultMessage: 'At least one model is required',
  },
  duplicateModel: {
    id: 'customProviderForm.duplicateModel',
    defaultMessage: 'Each model ID can only appear once',
  },
  submitError: {
    id: 'customProviderForm.submitError',
    defaultMessage: 'Failed to save provider. Please check your configuration and try again.',
  },
  cannotDeleteActive: {
    id: 'customProviderForm.cannotDeleteActive',
    defaultMessage:
      "You cannot delete this provider while it's currently in use. Please switch to a different model first.",
  },
  deleteConfirmation: {
    id: 'customProviderForm.deleteConfirmation',
    defaultMessage:
      'Are you sure you want to delete this custom provider? This will permanently remove the provider and its stored API key. This action cannot be undone.',
  },
  confirmDelete: {
    id: 'customProviderForm.confirmDelete',
    defaultMessage: 'Confirm Delete',
  },
  deleteProvider: {
    id: 'customProviderForm.deleteProvider',
    defaultMessage: 'Delete Provider',
  },
  updateProvider: {
    id: 'customProviderForm.updateProvider',
    defaultMessage: 'Update Provider',
  },
  createProvider: {
    id: 'customProviderForm.createProvider',
    defaultMessage: 'Create Provider',
  },
  customBadge: {
    id: 'customProviderForm.customBadge',
    defaultMessage: 'Custom',
  },
  deleteProviderShort: {
    id: 'customProviderForm.deleteProviderShort',
    defaultMessage: 'Delete',
  },
  apiKeyHint: {
    id: 'customProviderForm.apiKeyHint',
    defaultMessage: 'The key is stored on this device and sent only to this provider.',
  },
  apiKeySaved: {
    id: 'customProviderForm.apiKeySaved',
    defaultMessage: 'Using the saved API key.',
  },
  customSettings: {
    id: 'customProviderForm.customSettings',
    defaultMessage: 'Custom settings',
  },
  catalogCustomized: {
    id: 'customProviderForm.catalogCustomized',
    defaultMessage: 'Customized model catalog',
  },
  restoreDefaultModels: {
    id: 'customProviderForm.restoreDefaultModels',
    defaultMessage: 'Restore default models',
  },
  fetchAvailableModels: {
    id: 'customProviderForm.fetchAvailableModels',
    defaultMessage: 'Fetch available models',
  },
  fetchingModels: {
    id: 'customProviderForm.fetchingModels',
    defaultMessage: 'Fetching models…',
  },
  modelsFetched: {
    id: 'customProviderForm.modelsFetched',
    defaultMessage: 'Added {count} model(s)',
  },
  noNewModels: {
    id: 'customProviderForm.noNewModels',
    defaultMessage: 'No new models were reported by this provider',
  },
  fetchModelsFailed: {
    id: 'customProviderForm.fetchModelsFailed',
    defaultMessage: 'Could not fetch models from this provider',
  },
  reasoningHint: {
    id: 'customProviderForm.reasoningHint',
    defaultMessage: 'Lists the reasoning levels this model accepts.',
  },
  removeLevel: {
    id: 'customProviderForm.removeLevel',
    defaultMessage: 'Remove level',
  },
  removeHeader: {
    id: 'customProviderForm.removeHeader',
    defaultMessage: 'Remove header',
  },
  compatibility: {
    id: 'customProviderForm.compatibility',
    defaultMessage: 'Compatibility',
  },
  streaming: {
    id: 'customProviderForm.streaming',
    defaultMessage: 'Streaming',
  },
  toolshimLabel: {
    id: 'customProviderForm.toolshimLabel',
    defaultMessage: 'Tool call shim',
  },
});

type Step = 'choice' | 'catalog' | 'form';

/** The wire protocol a custom provider speaks. Mirrors dsh's model editor:
 *  OpenAI Chat Completions, OpenAI Responses, Anthropic Messages and Gemini API.
 *  goose core only knows three engines, so a protocol maps onto an engine plus
 *  the request path that selects the right wire format. */
export type ApiProtocol =
  | 'openai_completions'
  | 'openai_responses'
  | 'anthropic_messages'
  | 'gemini'
  | 'ollama';

type ProviderEngine = 'openai_compatible' | 'anthropic_compatible' | 'ollama_compatible';

interface ProtocolSpec {
  engine: ProviderEngine;
  /** Request path handed to goose; null lets the engine derive its own. */
  basePath: string | null;
  basePathPlaceholder: string;
}

export const PROTOCOL_SPECS: Record<ApiProtocol, ProtocolSpec> = {
  openai_completions: {
    engine: 'openai_compatible',
    basePath: null,
    basePathPlaceholder: 'v1/chat/completions',
  },
  openai_responses: {
    engine: 'openai_compatible',
    basePath: 'v1/responses',
    basePathPlaceholder: 'v1/responses',
  },
  anthropic_messages: {
    engine: 'anthropic_compatible',
    basePath: null,
    basePathPlaceholder: 'v1/messages',
  },
  gemini: {
    engine: 'openai_compatible',
    basePath: 'v1beta/openai/chat/completions',
    basePathPlaceholder: 'v1beta/openai/chat/completions',
  },
  ollama: {
    engine: 'ollama_compatible',
    basePath: null,
    basePathPlaceholder: '/api/chat',
  },
};

/** Recovers the protocol a saved provider speaks from its engine and base path. */
export function inferProtocol(engine: string, basePath: string | null | undefined): ApiProtocol {
  const normalizedEngine = engine.trim().toLowerCase();
  const path = (basePath ?? '').trim().toLowerCase();
  if (normalizedEngine.startsWith('ollama')) return 'ollama';
  if (normalizedEngine.startsWith('anthropic')) return 'anthropic_messages';
  if (path.includes('v1beta') || path.includes('generativelanguage')) return 'gemini';
  if (path.includes('responses')) return 'openai_responses';
  return 'openai_completions';
}

const DEFAULT_LEVEL_IDS = ['off', 'low', 'medium', 'high'];

function defaultModelDetails(id: string): CustomModelDetails {
  return {
    id,
    name: '',
    context: '',
    max_output: '',
    image: false,
    tool_call: true,
    attachment: false,
    reasoning_enabled: true,
    levels: DEFAULT_LEVEL_IDS.map((level) => ({ id: level, api_value: level })),
  };
}

interface CustomProviderFormProps {
  onSubmit: (data: UpdateCustomProviderRequest) => void | Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
  isActiveProvider?: boolean;
  initialData: UpdateCustomProviderRequest | null;
  isEditable: boolean;
  providerId?: string;
}

export default function CustomProviderForm({
  onSubmit,
  onCancel,
  onDelete,
  isActiveProvider = false,
  initialData,
  isEditable,
  providerId,
}: CustomProviderFormProps) {
  const intl = useIntl();
  const protocolOptions: { value: ApiProtocol; label: string }[] = [
    { value: 'openai_completions', label: intl.formatMessage(i18n.protocolOpenAiCompletions) },
    { value: 'openai_responses', label: intl.formatMessage(i18n.protocolOpenAiResponses) },
    { value: 'anthropic_messages', label: intl.formatMessage(i18n.protocolAnthropicMessages) },
    { value: 'gemini', label: intl.formatMessage(i18n.protocolGemini) },
    { value: 'ollama', label: intl.formatMessage(i18n.protocolOllama) },
  ];
  const [protocol, setProtocol] = useState<ApiProtocol>('openai_completions');
  const [displayName, setDisplayName] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [basePath, setBasePath] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [modelDrafts, setModelDrafts] = useState<CustomModelDetails[]>([]);
  const [expandedModel, setExpandedModel] = useState<number | null>(null);
  const [requiresAuth, setRequiresAuth] = useState(true);
  const [supportsStreaming, setSupportsStreaming] = useState(true);
  const [toolshim, setToolshim] = useState(false);
  const [headers, setHeaders] = useState<{ key: string; value: string }[]>([]);
  const [newHeaderKey, setNewHeaderKey] = useState('');
  const [newHeaderValue, setNewHeaderValue] = useState('');
  const [headerValidationError, setHeaderValidationError] = useState<string | null>(null);
  const [invalidHeaderFields, setInvalidHeaderFields] = useState<{ key: boolean; value: boolean }>({
    key: false,
    value: false,
  });
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(true);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelFetchMessage, setModelFetchMessage] = useState<string | null>(null);
  const contextVersionRef = useRef(0);

  // Template + step state
  const [selectedTemplate, setSelectedTemplate] = useState<ProviderTemplateDto | null>(null);
  const [step, setStep] = useState<Step>(initialData ? 'form' : 'choice');

  const clearSensitiveState = () => {
    contextVersionRef.current += 1;
    setApiKey('');
    setHeaders([]);
    setNewHeaderKey('');
    setNewHeaderValue('');
    setHeaderValidationError(null);
    setInvalidHeaderFields({ key: false, value: false });
    setValidationErrors({});
    setSubmitError(null);
  };

  useEffect(() => {
    if (initialData) {
      setProtocol(inferProtocol(initialData.engine, initialData.base_path));
      setDisplayName(initialData.display_name);
      setApiUrl(initialData.api_url);
      setBasePath(initialData.base_path ?? '');
      const savedDetails = initialData.model_details ?? [];
      const detailsById = new Map(
        savedDetails.map((model) => [model.id.trim().toLowerCase(), model])
      );
      // Engine config is the source of truth for which models exist; saved
      // details only enrich them, and models without saved details start fresh
      // instead of disappearing.
      const details =
        initialData.models.length > 0
          ? initialData.models.map(
              (model) => detailsById.get(model.trim().toLowerCase()) ?? defaultModelDetails(model)
            )
          : savedDetails;
      const seenModelIds = new Set<string>();
      const uniqueDetails = details.filter((model) => {
        const key = model.id.trim().toLowerCase();
        if (!key || seenModelIds.has(key)) return false;
        seenModelIds.add(key);
        return true;
      });
      setModelDrafts(uniqueDetails);
      setExpandedModel(uniqueDetails.length > 0 ? 0 : null);
      setSupportsStreaming(initialData.supports_streaming ?? true);
      setToolshim(initialData.toolshim);
      setRequiresAuth(initialData.requires_auth);

      if (initialData.headers) {
        const headerList = Object.entries(initialData.headers).map(([key, value]) => ({
          key,
          value,
        }));
        setHeaders(headerList);
      }

      setStep('form');
    }
  }, [initialData]);

  const handleTemplateSelect = (template: ProviderTemplateDto) => {
    clearSensitiveState();
    setSelectedTemplate(template);

    // Prefill fields from template
    setDisplayName(template.name);
    setApiUrl(template.apiUrl);
    setBasePath('');
    setSupportsStreaming(template.supportsStreaming);
    setRequiresAuth(true);

    setProtocol(inferProtocol(template.format, null));

    const templateModels = template.models.filter((m) => !m.deprecated).map((m) => m.id);
    setModelDrafts(templateModels.map(defaultModelDetails));
    setExpandedModel(templateModels.length > 0 ? 0 : null);

    setStep('form');
  };

  const handleClearTemplate = () => {
    clearSensitiveState();
    setSelectedTemplate(null);
    setDisplayName('');
    setApiUrl('');
    setBasePath('');
    setModelDrafts([]);
    setExpandedModel(null);
    setProtocol('openai_completions');
    setSupportsStreaming(true);
    setRequiresAuth(true);
    setStep('choice');
  };

  const handleBackToChoice = () => {
    clearSensitiveState();
    setStep('choice');
  };

  const handleCancel = () => {
    clearSensitiveState();
    onCancel();
  };

  const handleRequiresAuthChange = (checked: boolean) => {
    setRequiresAuth(checked);
    if (!checked) {
      setApiKey('');
    }
  };

  const handleAddHeader = () => {
    const keyEmpty = !newHeaderKey.trim();
    const valueEmpty = !newHeaderValue.trim();
    const keyHasSpaces = newHeaderKey.includes(' ');
    const normalizedNewKey = newHeaderKey.trim().toLowerCase();
    const isDuplicate = headers.some((h) => h.key.trim().toLowerCase() === normalizedNewKey);

    if (keyEmpty || valueEmpty) {
      setInvalidHeaderFields({ key: keyEmpty, value: valueEmpty });
      setHeaderValidationError(intl.formatMessage(i18n.headerBothRequired));
      return;
    }

    if (keyHasSpaces) {
      setInvalidHeaderFields({ key: true, value: false });
      setHeaderValidationError(intl.formatMessage(i18n.headerNoSpaces));
      return;
    }

    if (isDuplicate) {
      setInvalidHeaderFields({ key: true, value: false });
      setHeaderValidationError(intl.formatMessage(i18n.headerDuplicate));
      return;
    }

    setHeaderValidationError(null);
    setInvalidHeaderFields({ key: false, value: false });
    setHeaders([...headers, { key: newHeaderKey, value: newHeaderValue }]);
    setNewHeaderKey('');
    setNewHeaderValue('');
  };

  const handleRemoveHeader = (index: number) => {
    setHeaders(headers.filter((_, i) => i !== index));
  };

  const handleHeaderChange = (index: number, field: 'key' | 'value', value: string) => {
    if (field === 'key') {
      if (value.includes(' ')) return;
      const normalizedValue = value.trim().toLowerCase();
      const isDuplicate = headers.some(
        (h, i) => i !== index && h.key.trim().toLowerCase() === normalizedValue
      );
      if (isDuplicate && normalizedValue !== '') return;
      const updatedHeaders = [...headers];
      updatedHeaders[index].key = value;
      setHeaders(updatedHeaders);
      return;
    }
    const updatedHeaders = [...headers];
    updatedHeaders[index][field] = value;
    setHeaders(updatedHeaders);
  };

  const clearHeaderValidation = () => {
    setHeaderValidationError(null);
    setInvalidHeaderFields({ key: false, value: false });
  };

  const handleHeaderKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddHeader();
    }
  };

  const updateModel = (index: number, patch: Partial<CustomModelDetails>) => {
    setModelDrafts((current) =>
      current.map((model, i) => (i === index ? { ...model, ...patch } : model))
    );
  };

  const updateLevel = (
    modelIndex: number,
    levelIndex: number,
    field: 'id' | 'api_value',
    value: string
  ) => {
    const model = modelDrafts[modelIndex];
    if (!model) return;
    updateModel(modelIndex, {
      levels: model.levels.map((level, i) =>
        i === levelIndex ? { ...level, [field]: value } : level
      ),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const contextVersion = contextVersionRef.current;
    setSubmitError(null);
    setValidationErrors({});

    const errors: Record<string, string> = {};
    if (!displayName) errors.displayName = intl.formatMessage(i18n.displayNameRequired);
    if (!apiUrl) errors.apiUrl = intl.formatMessage(i18n.apiUrlRequired);
    const existingHadAuth = initialData && initialData.requires_auth;
    if (requiresAuth && !apiKey && !existingHadAuth)
      errors.apiKey = intl.formatMessage(i18n.apiKeyRequired);
    if (modelDrafts.length === 0 || modelDrafts.some((model) => !model.id.trim()))
      errors.models = intl.formatMessage(i18n.modelsRequired);
    const modelIds = modelDrafts.map((model) => model.id.trim().toLowerCase()).filter(Boolean);
    if (new Set(modelIds).size !== modelIds.length)
      errors.models = intl.formatMessage(i18n.duplicateModel);
    if (
      modelDrafts.some(
        (model) => model.reasoning_enabled && model.levels.some((level) => !level.api_value.trim())
      )
    )
      errors.models = intl.formatMessage(i18n.levelValueRequired);

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    const modelList = modelDrafts.map((model) => model.id.trim()).filter(Boolean);
    const modelDetails = modelDrafts.map((model) => ({
      ...model,
      id: model.id.trim(),
      name: model.name.trim(),
      levels: model.levels.map((level) => ({
        id: level.id.trim(),
        api_value: level.api_value.trim(),
      })),
    }));

    let allHeaders = [...headers];

    if (newHeaderKey.trim() && newHeaderValue.trim()) {
      const keyHasSpaces = newHeaderKey.includes(' ');
      const normalizedPendingKey = newHeaderKey.trim().toLowerCase();
      const isDuplicate = headers.some((h) => h.key.trim().toLowerCase() === normalizedPendingKey);

      if (!keyHasSpaces && !isDuplicate) {
        allHeaders.push({ key: newHeaderKey, value: newHeaderValue });
      }
    }

    const headersObject = allHeaders.reduce(
      (acc, header) => {
        if (header.key.trim() && header.value.trim()) {
          acc[header.key.trim()] = header.value.trim();
        }
        return acc;
      },
      {} as Record<string, string>
    );

    try {
      const spec = PROTOCOL_SPECS[protocol];
      await onSubmit({
        engine: spec.engine,
        display_name: displayName,
        api_url: apiUrl,
        api_key: apiKey,
        models: modelList,
        model_details: modelDetails,
        supports_streaming: supportsStreaming,
        toolshim,
        requires_auth: requiresAuth,
        headers: headersObject,
        catalog_provider_id:
          selectedTemplate?.providerId ?? initialData?.catalog_provider_id ?? undefined,
        base_path: basePath.trim() || spec.basePath || undefined,
      });
    } catch (error) {
      if (contextVersionRef.current !== contextVersion) return;
      console.error('Failed to save custom provider:', error);
      setSubmitError(intl.formatMessage(i18n.submitError));
    }
  };

  // -- Step: Choice --
  if (step === 'choice') {
    return (
      <div className="mt-4 space-y-3">
        <p className="text-sm text-textSubtle">{intl.formatMessage(i18n.chooseSetup)}</p>
        <button
          type="button"
          onClick={() => setStep('catalog')}
          className="w-full p-4 text-left border border-border rounded-lg hover:bg-surfaceHover hover:border-primary transition-colors group"
        >
          <div className="flex items-center gap-3">
            <Search className="w-5 h-5 text-primary flex-shrink-0" />
            <div>
              <div className="font-medium text-textStandard">
                {intl.formatMessage(i18n.startFromTemplate)}
              </div>
              <div className="text-sm text-textSubtle mt-0.5">
                {intl.formatMessage(i18n.startFromTemplateDesc)}
              </div>
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setStep('form')}
          className="w-full p-4 text-left border border-border rounded-lg hover:bg-surfaceHover hover:border-primary transition-colors group"
        >
          <div className="flex items-center gap-3">
            <Settings className="w-5 h-5 text-textSubtle flex-shrink-0" />
            <div>
              <div className="font-medium text-textStandard">
                {intl.formatMessage(i18n.configureManually)}
              </div>
              <div className="text-sm text-textSubtle mt-0.5">
                {intl.formatMessage(i18n.configureManuallyDesc)}
              </div>
            </div>
          </div>
        </button>
        <div className="flex justify-end pt-2">
          <Button type="button" variant="outline" onClick={handleCancel}>
            {intl.formatMessage(i18n.cancel)}
          </Button>
        </div>
      </div>
    );
  }

  // -- Step: Catalog picker --
  if (step === 'catalog') {
    return (
      <div className="mt-4">
        <ProviderCatalogPicker onSelect={handleTemplateSelect} />
        <div className="flex justify-between pt-4">
          <Button type="button" variant="ghost" onClick={handleBackToChoice}>
            {intl.formatMessage(i18n.back)}
          </Button>
          <Button type="button" variant="outline" onClick={handleCancel}>
            {intl.formatMessage(i18n.cancel)}
          </Button>
        </div>
      </div>
    );
  }

  // -- Step: Form --
  const cardTitle =
    displayName.trim() || initialData?.display_name || intl.formatMessage(i18n.customBadge);

  const handleRestoreDefaultModels = () => {
    const restored = initialData?.models.length
      ? initialData.models.map((id) => defaultModelDetails(id.trim()))
      : modelDrafts.map((model) => defaultModelDetails(model.id));
    setModelDrafts(restored);
    setExpandedModel(restored.length > 0 ? 0 : null);
    setModelFetchMessage(null);
  };

  const handleFetchAvailableModels = async () => {
    if (!providerId || fetchingModels) return;
    setFetchingModels(true);
    setModelFetchMessage(null);
    try {
      await acpRefreshProviderDetails(providerId);
      const available = await acpListProviderModels(providerId);
      const known = new Set(modelDrafts.map((model) => model.id.trim().toLowerCase()));
      const added = available
        .map((model) => model.id.trim())
        .filter((id) => id.length > 0 && !known.has(id.toLowerCase()))
        .map((id) => defaultModelDetails(id));
      if (added.length > 0) {
        setModelDrafts((current) => [...current, ...added]);
        setModelFetchMessage(intl.formatMessage(i18n.modelsFetched, { count: added.length }));
      } else {
        setModelFetchMessage(intl.formatMessage(i18n.noNewModels));
      }
    } catch {
      setModelFetchMessage(intl.formatMessage(i18n.fetchModelsFailed));
    } finally {
      setFetchingModels(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-2 space-y-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold text-textStandard">{cardTitle}</span>
          <span className="shrink-0 rounded-md border border-border-primary px-1.5 py-0.5 text-[11px] leading-none text-textSubtle">
            {intl.formatMessage(i18n.customBadge)}
          </span>
          {initialData && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-green-500" aria-hidden="true" />
          )}
        </div>
        {initialData && onDelete && !showDeleteConfirmation && (
          <button
            type="button"
            onClick={() => setShowDeleteConfirmation(true)}
            className="shrink-0 text-sm text-red-500 transition-colors hover:text-red-600"
          >
            {intl.formatMessage(i18n.deleteProviderShort)}
          </button>
        )}
      </div>

      {/* Template info banner */}
      {selectedTemplate && (
        <div className="rounded-lg border border-border-primary bg-surfaceHover p-3">
          <div className="flex items-center justify-between">
            <div className="text-sm">
              <div className="font-medium text-textStandard">
                {intl.formatMessage(i18n.usingTemplate, { name: selectedTemplate.name })}
              </div>
              <div className="mt-1 text-textSubtle">{selectedTemplate.apiUrl}</div>
            </div>
            <div className="flex items-center gap-2">
              {selectedTemplate.docUrl && (
                <a
                  href={selectedTemplate.docUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-sm text-primary hover:underline"
                >
                  {intl.formatMessage(i18n.docs)} <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleClearTemplate}
                className="text-textSubtle hover:text-textStandard"
              >
                {intl.formatMessage(i18n.clear)}
              </Button>
            </div>
          </div>
        </div>
      )}

      {!initialData && !selectedTemplate && (
        <Button type="button" variant="ghost" size="sm" onClick={handleBackToChoice}>
          {intl.formatMessage(i18n.back)}
        </Button>
      )}

      <div className="space-y-5 rounded-xl border border-border-primary bg-background-secondary/40 p-4">
        <div className="text-base font-semibold text-textStandard">{cardTitle}</div>

        {/* API key */}
        <div>
          <div className="mb-2 flex items-center gap-1.5">
            <label htmlFor="api-key" className="text-sm text-text-secondary">
              {intl.formatMessage(i18n.apiKey)}
              {selectedTemplate?.envVar && (
                <span className="ml-1 font-normal text-textSubtle">
                  ({selectedTemplate.envVar})
                </span>
              )}
              {!initialData && requiresAuth && <span className="ml-1 text-red-500">*</span>}
            </label>
            <TooltipWrapper tooltipContent={intl.formatMessage(i18n.apiKeyHint)}>
              <HelpCircle className="h-3.5 w-3.5 text-textSubtle" aria-hidden="true" />
            </TooltipWrapper>
          </div>
          <Input
            id="api-key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={
              initialData
                ? intl.formatMessage(i18n.apiKeyPlaceholderExisting)
                : intl.formatMessage(i18n.apiKeyPlaceholderNew)
            }
            aria-invalid={!!validationErrors.apiKey}
            aria-describedby={validationErrors.apiKey ? 'api-key-error' : undefined}
            className={validationErrors.apiKey ? 'border-red-500' : ''}
          />
          {validationErrors.apiKey && (
            <p id="api-key-error" className="mt-1 text-sm text-red-500">
              {validationErrors.apiKey}
            </p>
          )}
          {initialData && !apiKey && !validationErrors.apiKey && (
            <p className="mt-1.5 text-xs text-green-500">{intl.formatMessage(i18n.apiKeySaved)}</p>
          )}
        </div>

        <div className="h-px bg-border-primary" />

        {/* Custom settings */}
        <div>
          <button
            type="button"
            onClick={() => setAdvancedOpen((open) => !open)}
            aria-expanded={advancedOpen}
            className="flex items-center gap-1.5 text-sm text-text-secondary transition-colors hover:text-textStandard"
          >
            {advancedOpen ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            {intl.formatMessage(i18n.customSettings)}
          </button>

          {advancedOpen && (
            <div className="mt-4 space-y-4">
              {isEditable && (
                <div>
                  <label
                    htmlFor="display-name"
                    className="mb-2 flex items-center text-sm text-text-secondary"
                  >
                    {intl.formatMessage(i18n.displayName)}
                    <span className="ml-1 text-red-500">*</span>
                  </label>
                  <Input
                    id="display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={intl.formatMessage(i18n.displayNamePlaceholder)}
                    aria-invalid={!!validationErrors.displayName}
                    aria-describedby={
                      validationErrors.displayName ? 'display-name-error' : undefined
                    }
                    className={validationErrors.displayName ? 'border-red-500' : ''}
                  />
                  {validationErrors.displayName && (
                    <p id="display-name-error" className="mt-1 text-sm text-red-500">
                      {validationErrors.displayName}
                    </p>
                  )}
                </div>
              )}

              {isEditable && (
                <div>
                  <label
                    htmlFor="api-url"
                    className="mb-2 flex items-center text-sm text-text-secondary"
                  >
                    {intl.formatMessage(i18n.apiUrl)}
                    <span className="ml-1 text-red-500">*</span>
                  </label>
                  <Input
                    id="api-url"
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder={intl.formatMessage(i18n.apiUrlPlaceholder)}
                    aria-invalid={!!validationErrors.apiUrl}
                    aria-describedby={validationErrors.apiUrl ? 'api-url-error' : undefined}
                    className={validationErrors.apiUrl ? 'border-red-500' : ''}
                  />
                  {validationErrors.apiUrl && (
                    <p id="api-url-error" className="mt-1 text-sm text-red-500">
                      {validationErrors.apiUrl}
                    </p>
                  )}
                </div>
              )}

              {isEditable && (
                <div>
                  <label htmlFor="base-path" className="mb-2 block text-sm text-text-secondary">
                    {intl.formatMessage(i18n.apiBasePath)}
                  </label>
                  <Input
                    id="base-path"
                    value={basePath}
                    onChange={(e) => setBasePath(e.target.value)}
                    placeholder={PROTOCOL_SPECS[protocol].basePathPlaceholder}
                  />
                  <p className="mt-1 text-xs text-textSubtle">
                    {intl.formatMessage(i18n.apiBasePathHint)}
                  </p>
                </div>
              )}

              {isEditable && (
                <div>
                  <label
                    htmlFor="protocol-select"
                    className="mb-2 flex items-center text-sm text-text-secondary"
                  >
                    {intl.formatMessage(i18n.apiProtocol)}
                    <span className="ml-1 text-red-500">*</span>
                  </label>
                  <Select
                    id="protocol-select"
                    options={protocolOptions}
                    value={protocolOptions.find((option) => option.value === protocol)}
                    onChange={(option: unknown) => {
                      const selectedOption = option as { value: ApiProtocol } | null;
                      if (!selectedOption) return;
                      setProtocol(selectedOption.value);
                      setBasePath((current) =>
                        current.trim() ? current : (PROTOCOL_SPECS[selectedOption.value].basePath ?? '')
                      );
                    }}
                    isSearchable={false}
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm text-text-secondary">
                    {intl.formatMessage(i18n.authentication)}
                  </div>
                  <p className="mt-0.5 text-xs text-textSubtle">
                    {intl.formatMessage(i18n.authHint)}
                  </p>
                </div>
                <Switch
                  id="requires-auth"
                  checked={requiresAuth}
                  onCheckedChange={handleRequiresAuthChange}
                  aria-label={intl.formatMessage(i18n.requiresApiKey)}
                />
              </div>
            </div>
          )}
        </div>

        <div className="h-px bg-border-primary" />

        {/* Model catalog */}
        {isEditable && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="text-sm text-text-secondary">
                  {intl.formatMessage(i18n.modelCatalog)} <span className="text-red-500">*</span>
                </div>
                <div className="mt-0.5 text-xs text-textSubtle">
                  {intl.formatMessage(i18n.catalogCustomized)}
                </div>
              </div>
              {initialData && (
                <div className="flex items-center gap-3 text-xs text-textSubtle">
                  <button
                    type="button"
                    onClick={handleRestoreDefaultModels}
                    className="transition-colors hover:text-textStandard hover:underline"
                  >
                    {intl.formatMessage(i18n.restoreDefaultModels)}
                  </button>
                  <button
                    type="button"
                    onClick={handleFetchAvailableModels}
                    disabled={fetchingModels}
                    className="transition-colors hover:text-textStandard hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {fetchingModels
                      ? intl.formatMessage(i18n.fetchingModels)
                      : intl.formatMessage(i18n.fetchAvailableModels)}
                  </button>
                </div>
              )}
            </div>
            {modelFetchMessage && (
              <p className="text-xs text-textSubtle" data-testid="model-fetch-message">
                {modelFetchMessage}
              </p>
            )}
            {modelDrafts.map((model, index) => {
              const expanded = expandedModel === index;
              const levelOptions = Array.from(
                new Set([
                  'off',
                  'none',
                  'minimal',
                  'low',
                  'medium',
                  'high',
                  'xhigh',
                  'max',
                  'ultra',
                  ...model.levels.map((level) => level.id),
                ])
              );
              return (
                <div
                  key={index}
                  className="overflow-hidden rounded-xl border border-border-primary bg-background-primary/40"
                  data-testid={`custom-model-${index}`}
                >
                  <div className="flex items-center gap-2 p-2">
                    <GripVertical className="h-4 w-4 shrink-0 text-textSubtle" />
                    <Input
                      aria-label={intl.formatMessage(i18n.modelId)}
                      value={model.id}
                      onChange={(e) => updateModel(index, { id: e.target.value })}
                      placeholder={intl.formatMessage(i18n.modelIdPlaceholder)}
                      className="min-w-0 flex-1"
                    />
                    <Input
                      aria-label={intl.formatMessage(i18n.modelName)}
                      value={model.name}
                      onChange={(e) => updateModel(index, { name: e.target.value })}
                      placeholder={intl.formatMessage(i18n.modelName)}
                      className="min-w-0 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={intl.formatMessage(
                        expanded ? i18n.collapseModel : i18n.expandModel
                      )}
                      aria-expanded={expanded}
                      onClick={() => setExpandedModel(expanded ? null : index)}
                    >
                      {expanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={intl.formatMessage(i18n.removeModel)}
                      onClick={() => {
                        setModelDrafts((current) => current.filter((_, i) => i !== index));
                        setExpandedModel(null);
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-textSubtle" />
                    </Button>
                  </div>

                  {expanded && (
                    <div className="space-y-4 border-t border-border-primary p-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="mb-1.5 text-xs text-textSubtle">
                            {intl.formatMessage(i18n.contextWindow)}
                          </div>
                          <Input
                            value={model.context}
                            onChange={(e) => updateModel(index, { context: e.target.value })}
                            placeholder="1M"
                            aria-label={intl.formatMessage(i18n.contextWindow)}
                          />
                        </div>
                        <div>
                          <div className="mb-1.5 text-xs text-textSubtle">
                            {intl.formatMessage(i18n.maxOutput)}
                          </div>
                          <Input
                            value={model.max_output}
                            onChange={(e) => updateModel(index, { max_output: e.target.value })}
                            placeholder="128K"
                            aria-label={intl.formatMessage(i18n.maxOutput)}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="mb-2 text-xs text-textSubtle">
                          {intl.formatMessage(i18n.inputTypes)}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-textStandard">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked
                              readOnly
                              disabled
                              className="h-4 w-4 rounded border-border-primary accent-textStandard"
                            />
                            {intl.formatMessage(i18n.textInput)}
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={model.image}
                              onChange={(e) => updateModel(index, { image: e.target.checked })}
                              className="h-4 w-4 rounded border-border-primary accent-textStandard"
                            />
                            {intl.formatMessage(i18n.imageInput)}
                          </label>
                        </div>
                      </div>

                      <div>
                        <div className="mb-2 text-xs text-textSubtle">
                          {intl.formatMessage(i18n.modelCapabilities)}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-textStandard">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={model.tool_call}
                              onChange={(e) => updateModel(index, { tool_call: e.target.checked })}
                              className="h-4 w-4 rounded border-border-primary accent-textStandard"
                            />
                            {intl.formatMessage(i18n.toolCalling)}
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={model.attachment}
                              onChange={(e) => updateModel(index, { attachment: e.target.checked })}
                              className="h-4 w-4 rounded border-border-primary accent-textStandard"
                            />
                            {intl.formatMessage(i18n.attachments)}
                          </label>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-textSubtle">
                            {intl.formatMessage(i18n.reasoningLevels)}
                          </span>
                          <TooltipWrapper tooltipContent={intl.formatMessage(i18n.reasoningHint)}>
                            <HelpCircle
                              className="h-3.5 w-3.5 text-textSubtle"
                              aria-hidden="true"
                            />
                          </TooltipWrapper>
                        </div>
                        <Switch
                          checked={model.reasoning_enabled}
                          onCheckedChange={(checked) =>
                            updateModel(index, { reasoning_enabled: checked })
                          }
                          aria-label={intl.formatMessage(i18n.reasoningLevels)}
                        />
                      </div>

                      {model.reasoning_enabled && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-xs text-textSubtle">
                            <span>{intl.formatMessage(i18n.levelLabel)}</span>
                            <span>{intl.formatMessage(i18n.apiValue)}</span>
                            <span />
                          </div>
                          {model.levels.map((level, levelIndex) => (
                            <div
                              key={levelIndex}
                              className="grid grid-cols-[1fr_1fr_auto] items-center gap-2"
                            >
                              <select
                                aria-label={intl.formatMessage(i18n.levelLabel)}
                                value={level.id}
                                onChange={(e) =>
                                  updateLevel(index, levelIndex, 'id', e.target.value)
                                }
                                className="h-9 rounded-md border border-border-primary bg-background-primary px-2 text-sm text-textStandard"
                              >
                                {levelOptions.map((id) => (
                                  <option key={id} value={id}>
                                    {id}
                                  </option>
                                ))}
                              </select>
                              <Input
                                aria-label={intl.formatMessage(i18n.apiValue)}
                                value={level.api_value}
                                onChange={(e) =>
                                  updateLevel(index, levelIndex, 'api_value', e.target.value)
                                }
                                placeholder={intl.formatMessage(i18n.apiValue)}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={intl.formatMessage(i18n.removeLevel)}
                                onClick={() =>
                                  updateModel(index, {
                                    levels: model.levels.filter((_, i) => i !== levelIndex),
                                  })
                                }
                              >
                                <Trash2 className="h-4 w-4 text-textSubtle" />
                              </Button>
                            </div>
                          ))}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateModel(index, {
                                levels: [...model.levels, { id: 'medium', api_value: 'medium' }],
                              })
                            }
                          >
                            <Plus className="mr-1 h-4 w-4" /> {intl.formatMessage(i18n.addLevel)}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {validationErrors.models && (
              <p className="text-sm text-red-500">{validationErrors.models}</p>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setModelDrafts((current) => [...current, defaultModelDetails('')]);
                setExpandedModel(modelDrafts.length);
              }}
            >
              <Plus className="mr-1 h-4 w-4" /> {intl.formatMessage(i18n.addModel)}
            </Button>
          </div>
        )}

        {isEditable && (
          <>
            <div className="h-px bg-border-primary" />
            <div className="space-y-3">
              <div className="text-sm text-text-secondary">
                {intl.formatMessage(i18n.compatibility)}
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-textStandard">
                  {intl.formatMessage(i18n.streaming)}
                </span>
                <Switch
                  checked={supportsStreaming}
                  onCheckedChange={setSupportsStreaming}
                  aria-label={intl.formatMessage(i18n.supportsStreaming)}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-textStandard">
                  {intl.formatMessage(i18n.toolshimLabel)}
                </span>
                <Switch
                  checked={toolshim}
                  onCheckedChange={setToolshim}
                  aria-label={intl.formatMessage(i18n.alwaysUseToolshim)}
                />
              </div>
            </div>
          </>
        )}

        {isEditable && (
          <>
            <div className="h-px bg-border-primary" />
            <div>
              <div className="mb-1 text-sm text-text-secondary">
                {intl.formatMessage(i18n.customHeaders)}
              </div>
              <p className="mb-3 text-xs text-textSubtle">
                {intl.formatMessage(i18n.customHeadersHint)}
              </p>
              <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                {headers.map((header, index) => (
                  <React.Fragment key={index}>
                    <Input
                      value={header.key}
                      onChange={(e) => handleHeaderChange(index, 'key', e.target.value)}
                      placeholder={intl.formatMessage(i18n.headerNamePlaceholder)}
                      className="w-full"
                    />
                    <Input
                      value={header.value}
                      onChange={(e) => handleHeaderChange(index, 'value', e.target.value)}
                      placeholder={intl.formatMessage(i18n.valuePlaceholder)}
                      className="w-full"
                    />
                    <Button
                      onClick={() => handleRemoveHeader(index)}
                      variant="ghost"
                      type="button"
                      aria-label={intl.formatMessage(i18n.removeHeader)}
                      className="h-9 w-9 p-0 text-textSubtle hover:bg-transparent hover:text-textStandard"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </React.Fragment>
                ))}

                <Input
                  value={newHeaderKey}
                  onChange={(e) => {
                    setNewHeaderKey(e.target.value);
                    clearHeaderValidation();
                  }}
                  onKeyDown={handleHeaderKeyDown}
                  placeholder={intl.formatMessage(i18n.headerNamePlaceholder)}
                  className={cn('w-full', invalidHeaderFields.key && 'border-red-500')}
                />
                <Input
                  value={newHeaderValue}
                  onChange={(e) => {
                    setNewHeaderValue(e.target.value);
                    clearHeaderValidation();
                  }}
                  onKeyDown={handleHeaderKeyDown}
                  placeholder={intl.formatMessage(i18n.valuePlaceholder)}
                  className={cn('w-full', invalidHeaderFields.value && 'border-red-500')}
                />
                <Button
                  onClick={handleAddHeader}
                  variant="outline"
                  type="button"
                  size="sm"
                  className="h-9"
                >
                  <Plus className="mr-1 h-4 w-4" /> {intl.formatMessage(i18n.add)}
                </Button>
              </div>
              {headerValidationError && (
                <div className="mt-2 text-sm text-red-500">{headerValidationError}</div>
              )}
            </div>
          </>
        )}
      </div>

      <SecureStorageNotice />

      {submitError && <p className="text-sm text-red-500">{submitError}</p>}

      {showDeleteConfirmation ? (
        <div className="space-y-3 pt-4">
          {isActiveProvider ? (
            <div className="rounded border border-yellow-500/30 bg-yellow-600/20 px-4 py-3">
              <p className="flex items-start text-sm text-yellow-500">
                <AlertTriangle className="mr-2 mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>{intl.formatMessage(i18n.cannotDeleteActive)}</span>
              </p>
            </div>
          ) : (
            <div className="rounded border border-red-500/30 bg-red-900/20 px-4 py-3">
              <p className="text-sm text-red-400">{intl.formatMessage(i18n.deleteConfirmation)}</p>
            </div>
          )}
          <div className="flex justify-end space-x-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowDeleteConfirmation(false)}
            >
              {intl.formatMessage(i18n.cancel)}
            </Button>
            {!isActiveProvider && (
              <Button type="button" variant="destructive" onClick={onDelete}>
                <Trash2 className="mr-2 h-4 w-4" />
                {intl.formatMessage(i18n.confirmDelete)}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex justify-end space-x-2 pt-2">
          <Button type="button" variant="outline" onClick={handleCancel}>
            {intl.formatMessage(i18n.cancel)}
          </Button>
          <Button type="submit">
            {initialData
              ? intl.formatMessage(i18n.updateProvider)
              : intl.formatMessage(i18n.createProvider)}
          </Button>
        </div>
      )}
    </form>
  );
}
