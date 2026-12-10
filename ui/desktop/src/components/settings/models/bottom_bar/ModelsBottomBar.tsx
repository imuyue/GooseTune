import { Sliders, Bot, LoaderCircle, Settings, History } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModelAndProvider } from '../../../ModelAndProviderContext';
import { SwitchModelModal } from '../subcomponents/SwitchModelModal';
import { View } from '../../../../utils/navigationUtils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../../ui/dropdown-menu';
import { Input } from '../../../ui/input';
import {
  getProviderMetadata,
  fetchModelReasoning,
  fetchModelsForProviders,
} from '../modelInterface';
import { getModelDisplayName } from '../predefinedModelsUtils';
import {
  acpListProviderDetails,
  acpReadThinkingEffort,
  filterConfiguredProviders,
} from '../../../../acp/providers';
import { cn } from '../../../../utils';

import { ModelSettingsPanel } from '../../localInference/ModelSettingsPanel';
import { ScrollArea } from '../../../ui/scroll-area';
import { defineMessages, useIntl } from '../../../../i18n';
import type { Message } from '../../../../types/message';
import type { RecentModel } from '../../../../utils/settings';
import { addToRecentModels } from '../../../../utils/recentModels';
import { trackModelChanged } from '../../../../utils/analytics';

const i18n = defineMessages({
  selectModel: {
    id: 'modelsBottomBar.selectModel',
    defaultMessage: 'Select Model',
  },
  currentModel: {
    id: 'modelsBottomBar.currentModel',
    defaultMessage: 'Current model',
  },
  loadingModel: {
    id: 'modelsBottomBar.loadingModel',
    defaultMessage: 'Loading model...',
  },
  changeModel: {
    id: 'modelsBottomBar.changeModel',
    defaultMessage: 'Change Model',
  },
  localModelSettings: {
    id: 'modelsBottomBar.localModelSettings',
    defaultMessage: 'Local Model Settings',
  },
  localModelSettingsTitle: {
    id: 'modelsBottomBar.localModelSettingsTitle',
    defaultMessage: 'Local Model Settings — {modelName}',
  },
  resolvedModel: {
    id: 'modelsBottomBar.resolvedModel',
    defaultMessage: 'Resolved model',
  },
  recentModels: {
    id: 'modelsBottomBar.recentModels',
    defaultMessage: 'Recent',
  },
  searchModels: {
    id: 'modelsBottomBar.searchModels',
    defaultMessage: 'Search models or providers',
  },
  noMatchingModels: {
    id: 'modelsBottomBar.noMatchingModels',
    defaultMessage: 'No matching models',
  },
});

interface ProviderModelGroup {
  provider: string;
  providerName: string;
  models: { name: string; label: string }[];
}

interface ModelsBottomBarProps {
  sessionId: string | null;
  dropdownRef: React.RefObject<HTMLDivElement>;
  setView: (view: View) => void;
  sessionModel?: string | null;
  sessionProvider?: string | null;
  latestInference?: Message['metadata']['inference'] | null;
  onModelChanged: (override: { model: string; provider: string }) => void;
  sessionLoaded?: boolean;
  disabled: boolean;
}

type ModelMenuModal = 'switch-model' | 'local-model-settings';

export default function ModelsBottomBar({
  sessionId,
  dropdownRef,
  setView,
  sessionModel,
  sessionProvider,
  latestInference,
  onModelChanged,
  sessionLoaded,
  disabled,
}: ModelsBottomBarProps) {
  // ChatInput owns the override state and passes effective model/provider as sessionModel/sessionProvider.
  // Fall back to config defaults when no session-specific model is available.
  const {
    currentModel: configModel,
    currentProvider: configProvider,
    changeModel,
  } = useModelAndProvider();
  const currentModel = sessionModel ?? configModel;
  const currentProvider = sessionProvider ?? configProvider;

  const intl = useIntl();
  const [displayProvider, setDisplayProvider] = useState<string | null>(null);
  const [displayModelName, setDisplayModelName] = useState<string>(
    intl.formatMessage(i18n.selectModel)
  );
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const pendingModalRef = useRef<ModelMenuModal | null>(null);
  const [isAddModelModalOpen, setIsAddModelModalOpen] = useState(false);
  const [isLocalModelSettingsOpen, setIsLocalModelSettingsOpen] = useState(false);
  const [providerDefaultModel, setProviderDefaultModel] = useState<string | null>(null);
  const [recentModels, setRecentModels] = useState<RecentModel[]>([]);
  const [providerGroups, setProviderGroups] = useState<ProviderModelGroup[]>([]);
  const [modelSearch, setModelSearch] = useState('');
  const [isLoadingGroups, setIsLoadingGroups] = useState(false);

  const loadRecentModels = useCallback(async () => {
    const stored = (await window.electron.getSetting('recentModels')) ?? [];
    setRecentModels(stored);
  }, []);

  useEffect(() => {
    void loadRecentModels();
  }, [loadRecentModels]);

  // Load the configured providers and their models while the popover is open so
  // the egui-style list can group every choice under a dashed provider heading.
  useEffect(() => {
    if (!isModelMenuOpen) return;
    let cancelled = false;
    setModelSearch('');
    setIsLoadingGroups(true);
    (async () => {
      try {
        const providers = await acpListProviderDetails();
        const configured = await filterConfiguredProviders(providers);
        const results = await fetchModelsForProviders(configured);
        if (cancelled) return;
        setProviderGroups(
          results
            .filter(({ models }) => models && models.length > 0)
            .map(({ provider, models }) => ({
              provider: provider.name,
              providerName: provider.metadata.display_name || provider.name,
              models: (models ?? []).map((m) => ({
                name: m.name,
                label: getModelDisplayName(m.name) || m.name,
              })),
            }))
        );
      } catch (error) {
        console.error('Failed to load model switch list:', error);
        if (!cancelled) setProviderGroups([]);
      } finally {
        if (!cancelled) setIsLoadingGroups(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isModelMenuOpen]);

  // Show a visible loading placeholder while session metadata is still being fetched,
  // rather than flashing the config default or leaving the footer blank.
  const isModelLoading = Boolean(sessionId && !sessionLoaded);
  const displayModel = currentModel || providerDefaultModel || displayModelName;
  const resolvedModel = latestInference?.resolvedModel ?? null;
  const shouldShowResolvedModel = Boolean(
    !isModelLoading &&
    resolvedModel &&
    latestInference?.provider === currentProvider &&
    latestInference?.requestedModel === currentModel &&
    resolvedModel !== currentModel
  );
  const loadingModelLabel = intl.formatMessage(i18n.loadingModel);
  const triggerLabel = isModelLoading ? loadingModelLabel : displayModel;
  const triggerProvider =
    currentProvider && (currentModel || providerDefaultModel) ? currentProvider : null;
  const triggerTitle = triggerProvider ? `${triggerProvider}/${triggerLabel}` : triggerLabel;
  const menuModelLabel = isModelLoading ? loadingModelLabel : displayModelName;

  useEffect(() => {
    if (!currentProvider) return;
    getProviderMetadata(currentProvider)
      .then((metadata) => {
        setDisplayProvider(metadata.display_name || currentProvider);
      })
      .catch(() => {
        setDisplayProvider(currentProvider);
      });
  }, [currentProvider, currentModel]);

  // Fetch provider default model when provider changes and no current model
  useEffect(() => {
    if (currentProvider && !currentModel) {
      (async () => {
        try {
          const metadata = await getProviderMetadata(currentProvider);
          setProviderDefaultModel(metadata.default_model);
        } catch (error) {
          console.error('Failed to get provider default model:', error);
          setProviderDefaultModel(null);
        }
      })();
    } else if (currentModel) {
      setProviderDefaultModel(null);
    }
  }, [currentProvider, currentModel]);

  useEffect(() => {
    if (!currentModel) return;
    setDisplayModelName(getModelDisplayName(currentModel));
  }, [currentModel]);

  const resolvedDisplayModelName = useMemo(
    () => (resolvedModel ? getModelDisplayName(resolvedModel) : null),
    [resolvedModel]
  );

  const handleModelSelected = (model: string, provider: string) => {
    void loadRecentModels();
    onModelChanged({ model, provider });
  };

  const openModalAfterMenuCloses = (modal: ModelMenuModal) => {
    pendingModalRef.current = modal;
    setIsModelMenuOpen(false);
  };

  const handleModelMenuCloseAutoFocus = (event: Event) => {
    const pendingModal = pendingModalRef.current;
    if (!pendingModal) return;

    pendingModalRef.current = null;
    if (pendingModal === 'switch-model') {
      event.preventDefault();
      setIsAddModelModalOpen(true);
    } else {
      setIsLocalModelSettingsOpen(true);
    }
  };

  const handleModelClick = async (model: string, provider: string) => {
    const previousModel = currentModel;
    const previousProvider = currentProvider;

    const [reasoning, savedEffort] = await Promise.all([
      fetchModelReasoning(provider, model),
      acpReadThinkingEffort().catch(() => null),
    ]);
    const modelArg = reasoning
      ? {
          name: model,
          provider,
          request_params: { thinking_effort: savedEffort ?? 'off' },
        }
      : { name: model, provider };
    const success = await changeModel(sessionId, modelArg);
    if (success) {
      trackModelChanged(provider, model);
      if (previousModel && previousProvider) {
        const updated = addToRecentModels(recentModels, previousProvider, previousModel);
        await window.electron.setSetting('recentModels', updated);
        setRecentModels(updated);
      }
      onModelChanged({ model, provider });
    }
  };

  const handleRecentModelClick = (recent: RecentModel) =>
    handleModelClick(recent.model, recent.provider);

  const filteredRecentModels = recentModels.filter(
    (r) => !(r.model === currentModel && r.provider === currentProvider)
  );

  const query = modelSearch.trim().toLowerCase();
  const filteredGroups = query
    ? providerGroups
        .map((group) => {
          const providerMatches =
            group.providerName.toLowerCase().includes(query) ||
            group.provider.toLowerCase().includes(query);
          const models = providerMatches
            ? group.models
            : group.models.filter(
                (m) => m.label.toLowerCase().includes(query) || m.name.toLowerCase().includes(query)
              );
          return { ...group, models };
        })
        .filter((group) => group.models.length > 0)
    : providerGroups;

  return (
    <div className="relative flex items-center" ref={dropdownRef}>
      <DropdownMenu open={isModelMenuOpen} onOpenChange={setIsModelMenuOpen}>
        <DropdownMenuTrigger
          disabled={disabled}
          className="flex items-center hover:cursor-pointer max-w-[180px] md:max-w-[200px] lg:max-w-[380px] min-w-0 text-text-primary/70 hover:text-text-primary transition-colors disabled:cursor-not-allowed disabled:opacity-50"
        >
          <div className="flex items-center truncate max-w-[130px] md:max-w-[200px] lg:max-w-[360px] min-w-0">
            <Bot className="mr-1 h-4 w-4 flex-shrink-0" />
            {isModelLoading ? (
              <span
                data-testid="model-loading-state"
                className="inline-flex items-center gap-1 truncate text-xs"
              >
                <LoaderCircle className="h-3 w-3 animate-spin flex-shrink-0" />
                <span className="truncate">{triggerLabel}</span>
              </span>
            ) : (
              <span
                className="grid min-w-0 grid-cols-[minmax(0,max-content)_auto_minmax(0,max-content)] text-xs"
                title={triggerTitle}
              >
                {triggerProvider && (
                  <>
                    <bdi dir="auto" className="truncate">
                      {triggerProvider}
                    </bdi>
                    <span>/</span>
                  </>
                )}
                <bdi dir="auto" className="truncate">
                  {triggerLabel}
                </bdi>
              </span>
            )}
          </div>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="center"
          className="w-80 text-sm"
          onCloseAutoFocus={handleModelMenuCloseAutoFocus}
        >
          <div className="px-2 pt-2 pb-1">
            <Input
              value={modelSearch}
              onChange={(e) => setModelSearch(e.target.value)}
              placeholder={intl.formatMessage(i18n.searchModels)}
              className="h-8 text-xs"
              autoFocus
            />
          </div>
          {!query && (
            <>
              <h6 className="text-xs text-text-primary mt-1 ml-2">
                {intl.formatMessage(i18n.currentModel)}
              </h6>
              <p className="flex items-center justify-between text-sm mx-2 pb-2 border-b mb-2">
                {menuModelLabel}
                {!isModelLoading && displayProvider && ` — ${displayProvider}`}
              </p>
              {shouldShowResolvedModel && resolvedDisplayModelName && (
                <div className="mx-2 pb-2 border-b mb-2">
                  <h6 className="text-xs text-text-primary">
                    {intl.formatMessage(i18n.resolvedModel)}
                  </h6>
                  <p
                    className="text-xs text-text-primary truncate"
                    title={resolvedModel ?? undefined}
                  >
                    {resolvedDisplayModelName}
                  </p>
                </div>
              )}
              {filteredRecentModels.length > 0 && (
                <>
                  <h6 className="text-xs text-text-primary mt-2 ml-2">
                    {intl.formatMessage(i18n.recentModels)}
                  </h6>
                  {filteredRecentModels.map((recent) => (
                    <DropdownMenuItem
                      key={`${recent.provider}/${recent.model}`}
                      onClick={() => void handleRecentModelClick(recent)}
                    >
                      <History className="mr-2 h-3.5 w-3.5 flex-shrink-0 text-text-secondary" />
                      <span className="truncate">
                        {getModelDisplayName(recent.model)} — {recent.provider}
                      </span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </>
              )}
            </>
          )}
          <div className="max-h-80 overflow-y-auto" data-testid="model-switch-list">
            {filteredGroups.map((group, groupIndex) => (
              <div key={group.provider}>
                <div
                  className={cn(
                    'px-2 pt-2 pb-1 text-xs text-text-secondary',
                    groupIndex > 0 && 'border-t border-dashed border-border-primary'
                  )}
                >
                  {group.providerName}
                </div>
                {group.models.map((model) => {
                  const active = model.name === currentModel && group.provider === currentProvider;
                  return (
                    <DropdownMenuItem
                      key={`${group.provider}/${model.name}`}
                      onClick={() => void handleModelClick(model.name, group.provider)}
                      className="justify-between"
                      disabled={isModelLoading}
                    >
                      <span
                        className={cn(
                          'truncate',
                          active ? 'text-text-primary' : 'text-text-secondary'
                        )}
                        title={model.name}
                      >
                        {model.label}
                      </span>
                      {active && <span className="ml-2 text-text-primary">✓</span>}
                    </DropdownMenuItem>
                  );
                })}
              </div>
            ))}
            {!isLoadingGroups && filteredGroups.length === 0 && (
              <p className="py-5 text-center text-xs text-text-secondary">
                {intl.formatMessage(i18n.noMatchingModels)}
              </p>
            )}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => openModalAfterMenuCloses('switch-model')}>
            <span>{intl.formatMessage(i18n.changeModel)}</span>
            <Sliders className="ml-auto h-4 w-4 rotate-90" />
          </DropdownMenuItem>
          {currentProvider === 'local' && currentModel && (
            <DropdownMenuItem onSelect={() => openModalAfterMenuCloses('local-model-settings')}>
              <span>{intl.formatMessage(i18n.localModelSettings)}</span>
              <Settings className="ml-auto h-4 w-4" />
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {isAddModelModalOpen ? (
        <SwitchModelModal
          sessionId={sessionId}
          setView={setView}
          onClose={() => setIsAddModelModalOpen(false)}
          sessionModel={currentModel}
          sessionProvider={currentProvider}
          onModelSelected={(model, provider) => handleModelSelected(model, provider)}
        />
      ) : null}

      {isLocalModelSettingsOpen && currentModel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background-primary border border-border-primary rounded-lg shadow-lg w-[480px] max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-text-default">
                {intl.formatMessage(i18n.localModelSettingsTitle, {
                  modelName: getModelDisplayName(currentModel),
                })}
              </h3>
              <button
                onClick={() => setIsLocalModelSettingsOpen(false)}
                className="text-text-muted hover:text-text-default text-lg leading-none"
              >
                ×
              </button>
            </div>
            <ScrollArea className="flex-1 px-4 py-3 overflow-y-auto max-h-[calc(80vh-52px)]">
              <ModelSettingsPanel modelId={currentModel} />
            </ScrollArea>
          </div>
        </div>
      )}
    </div>
  );
}
