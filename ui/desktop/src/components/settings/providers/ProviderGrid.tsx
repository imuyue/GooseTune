import React, { memo, useMemo, useCallback, useState } from 'react';
import { ProviderCard } from './subcomponents/ProviderCard';
import CardContainer from './subcomponents/CardContainer';
import ProviderConfigurationModal from './modal/ProviderConfigurationModal';
import type { CustomProviderConfigDto } from '@aaif/goose-acp-client';
import type {
  ProviderDetails,
  UpdateCustomProviderRequest,
  CustomModelDetails,
} from '../../../types/providers';
import {
  acpCreateCustomProviderFromRequest,
  acpGetCustomProvider,
  acpDeleteCustomProvider,
  acpUpdateCustomProviderFromRequest,
  acpReadCustomModelDetails,
} from '../../../acp/providers';
import { Plus, Search } from 'lucide-react';
import { Input } from '../../ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../ui/dialog';
import CustomProviderForm from './modal/subcomponents/forms/CustomProviderForm';
import { SwitchModelModal } from '../models/subcomponents/SwitchModelModal';
import { useModelAndProvider } from '../../ModelAndProviderContext';
import type { View } from '../../../utils/navigationUtils';
import { defineMessages, useIntl } from '../../../i18n';

const i18n = defineMessages({
  addProvider: {
    id: 'providerGrid.addProvider',
    defaultMessage: 'Add Provider',
  },
  fromTemplateOrManual: {
    id: 'providerGrid.fromTemplateOrManual',
    defaultMessage: 'From template or manual setup',
  },
  editProvider: {
    id: 'providerGrid.editProvider',
    defaultMessage: 'Edit  Provider',
  },
  configureProvider: {
    id: 'providerGrid.configureProvider',
    defaultMessage: 'Configure  Provider',
  },
  addProviderTitle: {
    id: 'providerGrid.addProviderTitle',
    defaultMessage: 'Add  Provider',
  },
  chooseModel: {
    id: 'providerGrid.chooseModel',
    defaultMessage: 'Choose Model',
  },
  searchPlaceholder: {
    id: 'providerGrid.searchPlaceholder',
    defaultMessage: 'Search providers...',
  },
  noMatch: {
    id: 'providerGrid.noMatch',
    defaultMessage: 'No providers match "{query}"',
  },
  groupConfigured: {
    id: 'providerGrid.groupConfigured',
    defaultMessage: 'Configured',
  },
  groupCustom: {
    id: 'providerGrid.groupCustom',
    defaultMessage: 'Custom',
  },
  groupAvailable: {
    id: 'providerGrid.groupAvailable',
    defaultMessage: 'Not configured',
  },
});

const GridLayout = memo(function GridLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="grid gap-4 [&_*]:z-20 p-1"
      style={{
        gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 200px))',
        justifyContent: 'center',
      }}
    >
      {children}
    </div>
  );
});

const CustomProviderCard = memo(function CustomProviderCard({ onClick }: { onClick: () => void }) {
  const intl = useIntl();
  return (
    <CardContainer
      testId="add-custom-provider-card"
      onClick={onClick}
      header={null}
      body={
        <div className="flex flex-col items-center justify-center min-h-[200px]">
          <Plus className="w-8 h-8 text-gray-400 mb-2" />
          <div className="text-sm text-gray-600 dark:text-gray-400 text-center">
            <div className="font-medium">{intl.formatMessage(i18n.addProvider)}</div>
            <div className="text-xs text-gray-500 mt-1">
              {intl.formatMessage(i18n.fromTemplateOrManual)}
            </div>
          </div>
        </div>
      }
      grayedOut={false}
      borderStyle="dashed"
    />
  );
});

function ProviderCards({
  providers,
  isOnboarding,
  refreshProviders,
  setView,
}: {
  providers: ProviderDetails[];
  isOnboarding: boolean;
  refreshProviders: () => void;
  setView: (view: View) => void;
}) {
  const intl = useIntl();
  const [searchQuery, setSearchQuery] = useState('');
  const [configuringProvider, setConfiguringProvider] = useState<ProviderDetails | null>(null);
  const [showCustomProviderModal, setShowCustomProviderModal] = useState(false);
  const [showSwitchModelModal, setShowSwitchModelModal] = useState(false);
  const [switchModelProvider, setSwitchModelProvider] = useState<string | null>(null);
  const [isActiveProvider, setIsActiveProvider] = useState(false);
  const { getCurrentModelAndProvider } = useModelAndProvider();
  const [editingProvider, setEditingProvider] = useState<{
    id: string;
    config: CustomProviderConfigDto;
    isEditable: boolean;
    providerType: string;
    modelDetails: CustomModelDetails[] | null;
  } | null>(null);

  const handleProviderLaunchWithModelSelection = useCallback((provider: ProviderDetails) => {
    setSwitchModelProvider(provider.name);
    setShowSwitchModelModal(true);
  }, []);

  const openModal = useCallback(
    (provider: ProviderDetails) => setConfiguringProvider(provider),
    []
  );

  const configureProviderViaModal = useCallback(
    async (provider: ProviderDetails) => {
      if (provider.provider_type === 'Custom') {
        const result = await acpGetCustomProvider(provider.name);

        if (result) {
          const modelDetails = await acpReadCustomModelDetails(provider.name).catch(() => null);
          setEditingProvider({
            id: provider.name,
            config: result.provider,
            isEditable: result.editable,
            providerType: provider.provider_type,
            modelDetails,
          });

          // Check if this is the active provider
          try {
            const providerModel = await getCurrentModelAndProvider();
            setIsActiveProvider(provider.name === providerModel.provider);
          } catch {
            setIsActiveProvider(false);
          }

          setShowCustomProviderModal(true);
        }
      } else {
        openModal(provider);
      }
    },
    [openModal, getCurrentModelAndProvider]
  );

  const handleUpdateCustomProvider = useCallback(
    async (data: UpdateCustomProviderRequest) => {
      if (!editingProvider) return;

      await acpUpdateCustomProviderFromRequest(editingProvider.id, data);
      const providerId = editingProvider.id;
      setShowCustomProviderModal(false);
      setEditingProvider(null);
      refreshProviders();
      setSwitchModelProvider(providerId);
      setShowSwitchModelModal(true);
    },
    [editingProvider, refreshProviders]
  );

  const handleDeleteCustomProvider = useCallback(async () => {
    if (!editingProvider) return;

    await acpDeleteCustomProvider(editingProvider.id);
    setShowCustomProviderModal(false);
    setEditingProvider(null);
    setIsActiveProvider(false);
    refreshProviders();
  }, [editingProvider, refreshProviders]);

  const handleCloseModal = useCallback(() => {
    setShowCustomProviderModal(false);
    setEditingProvider(null);
    setIsActiveProvider(false);
  }, []);

  const onCloseProviderConfig = useCallback(() => {
    setConfiguringProvider(null);
    refreshProviders();
  }, [refreshProviders]);

  const onProviderConfigured = useCallback(
    async (provider: ProviderDetails) => {
      setConfiguringProvider(null);
      await refreshProviders();
      setSwitchModelProvider(provider.name);
      setShowSwitchModelModal(true);
    },
    [refreshProviders]
  );

  const onCloseSwitchModelModal = useCallback(() => {
    setShowSwitchModelModal(false);
  }, []);

  const handleSetView = useCallback(
    (view: View) => {
      setShowSwitchModelModal(false);
      setView(view);
    },
    [setView]
  );

  const handleCreateCustomProvider = useCallback(
    async (data: UpdateCustomProviderRequest) => {
      const result = await acpCreateCustomProviderFromRequest(data);
      const providerId = result.provider_name;
      setShowCustomProviderModal(false);
      await refreshProviders();
      setSwitchModelProvider(providerId);
      setShowSwitchModelModal(true);
    },
    [refreshProviders]
  );

  const query = searchQuery.trim().toLowerCase();

  const groups = useMemo(() => {
    const providersArray = Array.isArray(providers) ? providers : [];
    const seen = new Set<string>();
    const uniqueProviders = providersArray.filter((provider) => {
      if (seen.has(provider.name)) return false;
      seen.add(provider.name);
      return true;
    });
    const filtered = query
      ? uniqueProviders.filter(
          (provider) =>
            provider.metadata.display_name.toLowerCase().includes(query) ||
            provider.metadata.description.toLowerCase().includes(query)
        )
      : uniqueProviders;
    const byName = (a: ProviderDetails, b: ProviderDetails) =>
      a.metadata.display_name.localeCompare(b.metadata.display_name);
    const custom = filtered.filter((provider) => provider.provider_type === 'Custom').sort(byName);
    const configured = filtered
      .filter((provider) => provider.provider_type !== 'Custom' && provider.is_configured)
      .sort(byName);
    const available = filtered
      .filter((provider) => provider.provider_type !== 'Custom' && !provider.is_configured)
      .sort(byName);

    return [
      { key: 'configured', title: intl.formatMessage(i18n.groupConfigured), providers: configured },
      { key: 'custom', title: intl.formatMessage(i18n.groupCustom), providers: custom },
      { key: 'available', title: intl.formatMessage(i18n.groupAvailable), providers: available },
    ].filter((group) => group.providers.length > 0);
  }, [providers, query, intl]);

  const renderCard = useCallback(
    (provider: ProviderDetails) => (
      <ProviderCard
        key={provider.name}
        provider={provider}
        onConfigure={() => configureProviderViaModal(provider)}
        onLaunch={() => handleProviderLaunchWithModelSelection(provider)}
        isOnboarding={isOnboarding}
      />
    ),
    [configureProviderViaModal, handleProviderLaunchWithModelSelection, isOnboarding]
  );

  const hasNoMatches = query.length > 0 && groups.length === 0;

  const initialData = editingProvider && {
    engine: editingProvider.config.engine,
    display_name: editingProvider.config.displayName,
    api_url: editingProvider.config.apiUrl,
    base_path: editingProvider.config.basePath ?? undefined,
    api_key: '',
    models: editingProvider.config.models ?? [],
    model_details: editingProvider.modelDetails ?? undefined,
    supports_streaming: editingProvider.config.supportsStreaming ?? true,
    requires_auth: editingProvider.config.requiresAuth,
    headers: editingProvider.config.headers ?? undefined,
    catalog_provider_id: editingProvider.config.catalogProviderId ?? undefined,
    toolshim: editingProvider.config.toolshim,
  };

  const editable = editingProvider ? editingProvider.isEditable : true;
  const title = editingProvider
    ? editable
      ? intl.formatMessage(i18n.editProvider)
      : intl.formatMessage(i18n.configureProvider)
    : intl.formatMessage(i18n.addProviderTitle);
  return (
    <>
      <div className="mx-auto mb-4 max-w-md px-1">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={intl.formatMessage(i18n.searchPlaceholder)}
            className="pl-9"
            data-testid="provider-search-input"
          />
        </div>
      </div>
      <div className="space-y-6">
        {groups.map((group) => (
          <section key={group.key} data-testid={`provider-group-${group.key}`}>
            <div className="mb-2 flex items-center gap-2 px-1">
              <h3 className="text-sm font-medium text-textStandard">{group.title}</h3>
              <span className="rounded-full border border-border-primary px-1.5 text-[11px] leading-5 text-textSubtle">
                {group.providers.length}
              </span>
            </div>
            <GridLayout>
              {group.providers.map(renderCard)}
              {group.key === 'custom' && !query && (
                <CustomProviderCard onClick={() => setShowCustomProviderModal(true)} />
              )}
            </GridLayout>
          </section>
        ))}
        {groups.length === 0 && !hasNoMatches && (
          <GridLayout>
            <CustomProviderCard onClick={() => setShowCustomProviderModal(true)} />
          </GridLayout>
        )}
      </div>
      {hasNoMatches && (
        <div className="mt-2 text-center text-sm text-text-secondary">
          {intl.formatMessage(i18n.noMatch, { query: searchQuery.trim() })}
        </div>
      )}
      <Dialog open={showCustomProviderModal} onOpenChange={handleCloseModal}>
        <DialogContent className="sm:max-w-[760px] max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <CustomProviderForm
            initialData={initialData}
            isEditable={editable}
            onSubmit={editingProvider ? handleUpdateCustomProvider : handleCreateCustomProvider}
            onCancel={handleCloseModal}
            onDelete={
              editingProvider?.providerType === 'Custom' ? handleDeleteCustomProvider : undefined
            }
            isActiveProvider={isActiveProvider}
            providerId={editingProvider?.id}
          />
        </DialogContent>
      </Dialog>
      {configuringProvider && (
        <ProviderConfigurationModal
          provider={configuringProvider}
          onClose={onCloseProviderConfig}
          onConfigured={onProviderConfigured}
        />
      )}
      {showSwitchModelModal && (
        <SwitchModelModal
          sessionId={null}
          onClose={onCloseSwitchModelModal}
          setView={handleSetView}
          initialProvider={switchModelProvider}
          titleOverride={intl.formatMessage(i18n.chooseModel)}
        />
      )}
    </>
  );
}

export default function ProviderGrid({
  providers,
  isOnboarding,
  refreshProviders,
  setView,
}: {
  providers: ProviderDetails[];
  isOnboarding: boolean;
  refreshProviders: () => void;
  setView: (view: View) => void;
}) {
  return (
    <ProviderCards
      providers={providers}
      isOnboarding={isOnboarding}
      refreshProviders={refreshProviders}
      setView={setView}
    />
  );
}
