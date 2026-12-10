import type {
  CanonicalModelInfoDto,
  CustomProviderCreateRequest_unstable,
  CustomProviderReadResponse_unstable,
  ProviderSecretDto,
  ProviderInventoryEntryDto,
  ProviderTemplateCatalogEntryDto,
  ProviderTemplateDto,
} from '@aaif/goose-acp-client';
import { methods } from '@agentclientprotocol/sdk/unstable';
import type {
  CustomModelDetails,
  ProviderDetails,
  ThinkingEffort,
  UpdateCustomProviderRequest,
} from '../types/providers';
import { getAcpClient } from './acpConnection';
import { acpReadAllConfig, acpRemoveConfig, acpUpsertConfig } from './config';
import { parseTokenCount } from '../utils/tokenCount';

export type { CanonicalModelInfoDto, ProviderSecretDto };

const INVENTORY_REFRESH_POLL_INTERVAL_MS = 100;
const INVENTORY_REFRESH_TIMEOUT_MS = 30_000;

function throwIfAborted(signal?: globalThis.AbortSignal) {
  if (signal?.aborted) throw new DOMException('The operation was aborted', 'AbortError');
}

function waitForInventoryPoll(signal?: globalThis.AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, INVENTORY_REFRESH_POLL_INTERVAL_MS);
    const abort = () => {
      window.clearTimeout(timeout);
      reject(new DOMException('The operation was aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function providerEntryToDetails(entry: ProviderInventoryEntryDto): ProviderDetails {
  return {
    name: entry.providerId,
    is_configured: entry.configured,
    is_available: entry.available,
    is_refreshing: entry.refreshing,
    last_refresh_error: entry.lastRefreshError ?? null,
    supports_refresh: entry.supportsRefresh,
    visible_in_setup: entry.visibleInSetup,
    deprecated: entry.deprecated,
    replacement: entry.replacement ?? null,
    provider_type: entry.providerType as ProviderDetails['provider_type'],
    uses_acp: entry.acp ?? false,
    metadata: {
      name: entry.providerId,
      display_name: entry.providerName,
      description: entry.description,
      default_model: entry.defaultModel,
      model_doc_link: '',
      config_keys: entry.configKeys.map((key) => ({
        name: key.name,
        required: key.required,
        secret: key.secret,
        default: key.default ?? null,
        oauth_flow: key.oauthFlow ?? false,
        device_code_flow: key.deviceCodeFlow ?? false,
        primary: key.primary ?? false,
      })),
      known_models: entry.models.map((model) => ({
        name: model.id,
        context_limit: model.contextLimit ?? undefined,
        reasoning: model.reasoning ?? undefined,
      })),
      setup_steps: entry.setupSteps,
    },
  };
}

function updateRequestToCreate(
  request: UpdateCustomProviderRequest
): CustomProviderCreateRequest_unstable {
  return {
    engine: request.engine,
    displayName: request.display_name,
    apiUrl: request.api_url,
    apiKey: request.api_key || null,
    models: request.models,
    supportsStreaming: request.supports_streaming ?? null,
    headers: request.headers ?? undefined,
    requiresAuth: request.requires_auth,
    catalogProviderId: request.catalog_provider_id ?? null,
    basePath: request.base_path ?? null,
    toolshim: request.toolshim,
    preservesThinking: request.preserves_thinking ?? null,
  };
}

export async function acpListProviderDetails(): Promise<ProviderDetails[]> {
  const client = await getAcpClient();
  const { entries } = await client.goose.providersList_unstable({});
  return entries.map(providerEntryToDetails);
}

export async function acpListSetupProviderDetails(): Promise<ProviderDetails[]> {
  const providers = await acpListProviderDetails();
  return providers.filter((provider) => provider.visible_in_setup);
}

export async function acpListSettingsProviderDetails(): Promise<ProviderDetails[]> {
  const providers = await acpListProviderDetails();
  return providers.filter((provider) => provider.visible_in_setup || provider.is_configured);
}

export async function acpGetProviderDetails(providerId: string): Promise<ProviderDetails> {
  const client = await getAcpClient();
  const { entries } = await client.goose.providersList_unstable({ providerIds: [providerId] });
  const entry = entries.find((candidate) => candidate.providerId === providerId);
  if (!entry) throw new Error(`Unknown provider: ${providerId}`);
  return providerEntryToDetails(entry);
}

async function waitForProviderInventoryRefresh(
  client: Awaited<ReturnType<typeof getAcpClient>>,
  providerId: string,
  shouldWait: boolean,
  signal?: globalThis.AbortSignal
): Promise<ProviderDetails> {
  let entry: ProviderInventoryEntryDto | undefined;
  const attempts = shouldWait
    ? INVENTORY_REFRESH_TIMEOUT_MS / INVENTORY_REFRESH_POLL_INTERVAL_MS
    : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    throwIfAborted(signal);
    const response = await client.goose.providersList_unstable({ providerIds: [providerId] });
    throwIfAborted(signal);
    entry = response.entries.find((candidate) => candidate.providerId === providerId);
    if (!entry) throw new Error(`Unknown provider: ${providerId}`);
    if (!entry.refreshing) return providerEntryToDetails(entry);
    await waitForInventoryPoll(signal);
  }

  if (!entry) throw new Error(`Unknown provider: ${providerId}`);
  throw new Error(`Timed out while checking ${entry.providerName}`);
}

export async function acpRefreshProviderDetails(
  providerId: string,
  signal?: globalThis.AbortSignal
): Promise<{
  provider: ProviderDetails;
  connectionChecked: boolean;
  readinessError: string | null;
}> {
  const client = await getAcpClient();
  throwIfAborted(signal);
  let { entries } = await client.goose.providersList_unstable({ providerIds: [providerId] });
  throwIfAborted(signal);
  let entry = entries.find((candidate) => candidate.providerId === providerId);
  if (!entry) throw new Error(`Unknown provider: ${providerId}`);

  if (!entry.available) {
    return {
      provider: providerEntryToDetails(entry),
      connectionChecked: false,
      readinessError: null,
    };
  }

  const readiness = await client.goose.providersReadinessCheck_unstable({ providerId });
  throwIfAborted(signal);
  if (!readiness.ready) {
    return {
      provider: providerEntryToDetails(entry),
      connectionChecked: true,
      readinessError: readiness.error ?? 'Provider is not ready',
    };
  }

  if (entry.supportsRefresh) {
    const refresh = await client.goose.providersInventoryRefresh_unstable({
      providerIds: [providerId],
    });
    const shouldWait =
      refresh.refreshed.includes(providerId) ||
      (refresh.skipped ?? []).some(
        (skip) => skip.providerId === providerId && skip.reason === 'already_refreshing'
      );
    const provider = await waitForProviderInventoryRefresh(client, providerId, shouldWait, signal);
    return { provider, connectionChecked: true, readinessError: null };
  }

  return {
    provider: providerEntryToDetails(entry),
    connectionChecked: true,
    readinessError: null,
  };
}

export async function acpListProviderModels(providerId: string) {
  const client = await getAcpClient();
  const { entries } = await client.goose.providersList_unstable({ providerIds: [providerId] });
  return entries.find((e) => e.providerId === providerId)?.models ?? [];
}

/**
 * Provider ids that goose records as genuinely configured (enabled and with
 * their required credentials present). The inventory `configured` flag also
 * reports true for built-ins whose config keys merely have defaults —
 * Amazon Bedrock's AWS_REGION=us-east-1 and ChatGPT Codex's token — so the
 * pickers must consult the `providers` map instead of that flag.
 */
export async function acpReadConfiguredProviderIds(): Promise<Set<string>> {
  const config = await acpReadAllConfig();
  const providers = config.providers;
  const configured = new Set<string>();
  if (!providers || typeof providers !== 'object' || Array.isArray(providers)) {
    return configured;
  }
  for (const [id, value] of Object.entries(providers as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as { enabled?: unknown; configured?: unknown };
    if (entry.configured === true && entry.enabled === true) configured.add(id);
  }
  return configured;
}

/** Keeps only providers goose considers configured, plus any custom providers
 *  the user declared, whose config entry may not exist until first use. */
export async function filterConfiguredProviders<
  T extends { name: string; provider_type?: string },
>(providers: T[]): Promise<T[]> {
  const configured = await acpReadConfiguredProviderIds();
  return providers.filter(
    (provider) => configured.has(provider.name) || provider.provider_type === 'Custom'
  );
}

export async function acpListProviderCatalogEntries(
  format?: string
): Promise<ProviderTemplateCatalogEntryDto[]> {
  const client = await getAcpClient();
  const { providers } = await client.goose.providersCatalogList_unstable(format ? { format } : {});
  return providers;
}

export async function acpGetProviderTemplate(providerId: string): Promise<ProviderTemplateDto> {
  const client = await getAcpClient();
  const { template } = await client.goose.providersCatalogTemplate_unstable({ providerId });
  return template;
}

export async function acpGetCustomProvider(
  providerId: string
): Promise<CustomProviderReadResponse_unstable> {
  const client = await getAcpClient();
  return client.goose.providersCustomRead_unstable({ providerId });
}

const CUSTOM_MODEL_DETAILS_KEY = 'goose.ui.customModelDetails';

type CustomModelDetailsMap = Record<string, CustomModelDetails[]>;

function readCustomModelDetailsMap(): CustomModelDetailsMap {
  try {
    const raw = window.localStorage.getItem(CUSTOM_MODEL_DETAILS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as CustomModelDetailsMap)
      : {};
  } catch {
    return {};
  }
}

export async function acpReadCustomModelDetails(
  providerId: string
): Promise<CustomModelDetails[] | null> {
  const details = await readCustomModelDetailsMap();
  const normalizedId = providerId.trim().toLowerCase();
  const exact = details[providerId];
  if (exact) return exact;
  const alias = Object.entries(details).find(([key]) => key.trim().toLowerCase() === normalizedId);
  return alias?.[1] ?? null;
}

async function saveCustomModelDetails(
  providerId: string,
  details: CustomModelDetails[] | undefined
): Promise<void> {
  if (!details) return;
  const all = await readCustomModelDetailsMap();
  all[providerId] = details;
  window.localStorage.setItem(CUSTOM_MODEL_DETAILS_KEY, JSON.stringify(all));
}

export function forgetCustomModelDetails(providerId: string): void {
  const all = readCustomModelDetailsMap();
  if (!(providerId in all)) return;
  delete all[providerId];
  window.localStorage.setItem(CUSTOM_MODEL_DETAILS_KEY, JSON.stringify(all));
}

export async function acpReadConfiguredContextWindow(
  providerId: string,
  modelId: string
): Promise<number | undefined> {
  const all = await readCustomModelDetailsMap();
  const normalizedModelId = modelId.trim().toLowerCase();
  const modelOf = (details: CustomModelDetails[] | undefined) =>
    details?.find((entry) => entry.id.trim().toLowerCase() === normalizedModelId);

  const configured =
    modelOf(all[providerId]) ??
    Object.values(all)
      .map(modelOf)
      .find((model) => model !== undefined);

  return parseTokenCount(configured?.context);
}

const CONTEXT_LIMIT_KEY = 'GOOSE_CONTEXT_LIMIT';
const CONTEXT_LIMIT_FLAG_KEY = 'goose.ui.contextLimitOverride';

/**
 * Pushes the model's configured context window into the live goose config so the
 * session runs with the window the provider form shows; without it the backend has
 * no per-model window and falls back to its 128K default. The override is removed
 * again once the active model has no configured window, but only if this app wrote it.
 */
export async function acpSyncContextWindowOverride(
  providerId: string,
  modelId: string
): Promise<number | undefined> {
  const limit = await acpReadConfiguredContextWindow(providerId, modelId);

  if (limit) {
    if (window.localStorage.getItem(CONTEXT_LIMIT_FLAG_KEY) !== String(limit)) {
      await acpUpsertConfig(CONTEXT_LIMIT_KEY, limit);
      window.localStorage.setItem(CONTEXT_LIMIT_FLAG_KEY, String(limit));
    }
    return limit;
  }

  if (window.localStorage.getItem(CONTEXT_LIMIT_FLAG_KEY) !== null) {
    await acpRemoveConfig(CONTEXT_LIMIT_KEY, false);
    window.localStorage.removeItem(CONTEXT_LIMIT_FLAG_KEY);
  }
  return undefined;
}

export async function acpReadModelThinkingLevels(
  providerId: string,
  modelId: string
): Promise<{ id: string; api_value: string }[] | null> {
  const all = await readCustomModelDetailsMap();
  const exact = all[providerId];
  const model = exact?.find((entry) => entry.id === modelId);
  if (model && model.reasoning_enabled && model.levels.length > 0) {
    return model.levels;
  }
  // The provider id in a running session can drift from the key used when the
  // model was configured (renames, aliases), so fall back to any provider that
  // configured the same model id.
  const normalizedModelId = modelId.trim().toLowerCase();
  for (const details of Object.values(all)) {
    const candidate = details.find((entry) => entry.id.trim().toLowerCase() === normalizedModelId);
    if (candidate && candidate.reasoning_enabled && candidate.levels.length > 0) {
      return candidate.levels;
    }
  }
  return null;
}

const MODEL_EFFORT_KEY = 'goose.ui.modelThinkingEffort';

type ModelEffortMap = Record<string, string>;

function modelEffortKey(providerId: string, modelId: string) {
  return `${providerId}\u0000${modelId}`;
}

function readModelEffortMap(): ModelEffortMap {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(MODEL_EFFORT_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as ModelEffortMap)
      : {};
  } catch {
    return {};
  }
}

export function readModelThinkingEffort(providerId: string, modelId: string): string | null {
  return readModelEffortMap()[modelEffortKey(providerId, modelId)] ?? null;
}

export function saveModelThinkingEffort(providerId: string, modelId: string, effort: string): void {
  const map = readModelEffortMap();
  const key = modelEffortKey(providerId, modelId);
  if (effort === 'off') {
    delete map[key];
  } else {
    map[key] = effort;
  }
  window.localStorage.setItem(MODEL_EFFORT_KEY, JSON.stringify(map));
}

export async function acpCreateCustomProviderFromRequest(
  request: UpdateCustomProviderRequest
): Promise<{ provider_name: string }> {
  const client = await getAcpClient();
  const response = await client.goose.providersCustomCreate_unstable(
    updateRequestToCreate(request)
  );
  await saveCustomModelDetails(response.providerId, request.model_details);
  return { provider_name: response.providerId };
}

export async function acpUpdateCustomProviderFromRequest(
  providerId: string,
  request: UpdateCustomProviderRequest
): Promise<void> {
  const client = await getAcpClient();
  await client.goose.providersCustomUpdate_unstable({
    providerId,
    ...updateRequestToCreate(request),
  });
  await saveCustomModelDetails(providerId, request.model_details);
}

export async function acpDeleteCustomProvider(providerId: string): Promise<void> {
  const client = await getAcpClient();
  await client.goose.providersCustomDelete_unstable({ providerId });
  forgetCustomModelDetails(providerId);
}

export async function acpReadProviderConfig(providerId: string) {
  const client = await getAcpClient();
  const { fields } = await client.goose.providersConfigRead_unstable({ providerId });
  return fields;
}

export async function acpDeleteProviderConfig(providerId: string): Promise<void> {
  const client = await getAcpClient();
  await client.goose.providersConfigDelete_unstable({ providerId });
}

export async function acpSaveProviderConfig(
  providerId: string,
  fields: { key: string; value: string }[]
): Promise<void> {
  const client = await getAcpClient();
  await client.goose.providersConfigSave_unstable({ providerId, fields });
}

export async function acpEnableProvider(
  providerId: string,
  signal?: globalThis.AbortSignal
): Promise<ProviderDetails> {
  const client = await getAcpClient();
  throwIfAborted(signal);
  await client.goose.providersConfigSave_unstable({
    providerId,
    fields: [],
  });
  throwIfAborted(signal);
  return waitForProviderInventoryRefresh(client, providerId, true, signal);
}

export async function acpAuthenticateProvider(providerId: string): Promise<void> {
  const client = await getAcpClient();
  await client.goose.providersConfigAuthenticate_unstable({ providerId });
}

export async function acpListProviderSecrets(): Promise<ProviderSecretDto[]> {
  const client = await getAcpClient();
  const { secrets } = await client.goose.providersSecretsList_unstable({});
  return secrets;
}

export async function acpDeleteProviderSecret(id: string): Promise<void> {
  const client = await getAcpClient();
  await client.goose.providersSecretsDelete_unstable({ id });
}

export async function acpGetCanonicalModelInfo(
  provider: string,
  model: string
): Promise<CanonicalModelInfoDto | null> {
  const client = await getAcpClient();
  const { modelInfo } = await client.goose.providersCanonicalModelInfo_unstable({
    provider,
    model,
  });
  return modelInfo ?? null;
}

export async function acpReadDefaults(): Promise<{
  providerId: string | null;
  modelId: string | null;
}> {
  const client = await getAcpClient();
  const response = await client.goose.defaultsRead_unstable({});
  return {
    providerId: response.providerId ?? null,
    modelId: response.modelId ?? null,
  };
}

export async function acpSaveDefaults(providerId: string, modelId: string | null): Promise<void> {
  const client = await getAcpClient();
  await client.goose.defaultsSave_unstable({ providerId, modelId });
}

export async function acpClearDefaults(): Promise<void> {
  const client = await getAcpClient();
  await client.goose.defaultsClear_unstable({});
}

export async function acpReadThinkingEffort(): Promise<ThinkingEffort | null> {
  const client = await getAcpClient();
  const response = await client.goose.preferencesRead_unstable({ keys: ['gooseThinkingEffort'] });
  const value = response.values.find((v) => v.key === 'gooseThinkingEffort')?.value;
  return typeof value === 'string' ? (value as ThinkingEffort) : null;
}

export async function acpSaveThinkingEffort(effort: ThinkingEffort): Promise<void> {
  const client = await getAcpClient();
  await client.goose.preferencesSave_unstable({
    values: [{ key: 'gooseThinkingEffort', value: effort }],
  });
}

export async function acpSetSessionThinkingEffort(
  sessionId: string,
  effort: ThinkingEffort
): Promise<void> {
  const client = await getAcpClient();
  await client.connection.agent.request(methods.agent.session.setConfigOption, {
    sessionId,
    configId: 'thinking_effort',
    value: effort,
  });
}

export type AppliedSessionProviderModel = {
  providerId?: string;
  modelId?: string;
};

function extractAppliedSessionProviderModel(configOptions: unknown): AppliedSessionProviderModel {
  if (!Array.isArray(configOptions)) {
    return {};
  }

  const applied: AppliedSessionProviderModel = {};

  for (const option of configOptions) {
    if (!option || typeof option !== 'object') {
      continue;
    }

    const id = 'id' in option ? option.id : undefined;
    if (id !== 'provider' && id !== 'model') {
      continue;
    }

    const currentValue = selectCurrentValue(option);
    if (typeof currentValue !== 'string') {
      continue;
    }

    if (id === 'provider') {
      applied.providerId = currentValue;
    } else {
      applied.modelId = currentValue;
    }
  }

  return applied;
}

function selectCurrentValue(kind: unknown): unknown {
  if (!kind || typeof kind !== 'object') {
    return undefined;
  }

  if ('type' in kind && kind.type === 'select' && 'currentValue' in kind) {
    return kind.currentValue;
  }

  return undefined;
}

/**
 * Switch the provider (and model) for an active session via ACP config options.
 *
 * Changing the provider on the server resets the session's model, so the model
 * is applied as a follow-up step when supplied.
 */
export async function acpSetSessionProviderModel(
  sessionId: string,
  providerId: string,
  modelId?: string | null,
  thinkingEffort?: ThinkingEffort | null
): Promise<AppliedSessionProviderModel> {
  const client = await getAcpClient();
  let response = await client.connection.agent.request(methods.agent.session.setConfigOption, {
    sessionId,
    configId: 'provider',
    value: providerId,
  });
  if (modelId) {
    response = await client.connection.agent.request(methods.agent.session.setConfigOption, {
      sessionId,
      configId: 'model',
      value: modelId,
    });
  }
  if (thinkingEffort != null) {
    response = await client.connection.agent.request(methods.agent.session.setConfigOption, {
      sessionId,
      configId: 'thinking_effort',
      value: thinkingEffort,
    });
  }

  return extractAppliedSessionProviderModel(response.configOptions);
}
