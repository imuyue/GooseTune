import { useEffect, useState, useCallback, useMemo } from 'react';
import { View } from '../../../utils/navigationUtils';
import ModelSettingsButtons from './subcomponents/ModelSettingsButtons';
import { acpListSettingsProviderDetails } from '../../../acp/providers';
import { useModelAndProvider } from '../../ModelAndProviderContext';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../ui/card';
import { Input } from '../../ui/input';
import { Button } from '../../ui/button';
import ResetProviderSection from '../reset_provider/ResetProviderSection';
import { defineMessages, useIntl } from '../../../i18n';
import type { ProviderDetails } from '../../../types/providers';
import { cn } from '../../../utils';

const i18n = defineMessages({
  searchPlaceholder: {
    id: 'modelsSection.searchPlaceholder',
    defaultMessage: 'Search providers or models',
  },
  filterAll: {
    id: 'modelsSection.filterAll',
    defaultMessage: 'All',
  },
  filterCustom: {
    id: 'modelsSection.filterCustom',
    defaultMessage: 'Custom',
  },
  filterBuiltin: {
    id: 'modelsSection.filterBuiltin',
    defaultMessage: 'Built-in',
  },
  groupCustom: {
    id: 'modelsSection.groupCustom',
    defaultMessage: 'Custom providers',
  },
  groupConfigured: {
    id: 'modelsSection.groupConfigured',
    defaultMessage: 'Configured',
  },
  groupAvailable: {
    id: 'modelsSection.groupAvailable',
    defaultMessage: 'Not configured',
  },
  tagConfigured: {
    id: 'modelsSection.tagConfigured',
    defaultMessage: 'Configured',
  },
  tagNotConfigured: {
    id: 'modelsSection.tagNotConfigured',
    defaultMessage: 'Not configured',
  },
  configure: {
    id: 'modelsSection.configure',
    defaultMessage: 'Configure',
  },
  loadingProviders: {
    id: 'modelsSection.loadingProviders',
    defaultMessage: 'Loading providers...',
  },
  noMatchingProviders: {
    id: 'modelsSection.noMatchingProviders',
    defaultMessage: 'No providers match "{query}"',
  },
  resetTitle: {
    id: 'modelsSection.resetTitle',
    defaultMessage: 'Reset Provider and Model',
  },
  resetDescription: {
    id: 'modelsSection.resetDescription',
    defaultMessage: 'Clear your selected model and provider settings to start fresh',
  },
});

type ProviderFilter = 'all' | 'custom' | 'builtin';

interface ProviderModelGroup {
  title: string;
  providers: ProviderDetails[];
}

interface ProviderRowProps {
  provider: ProviderDetails;
  onConfigure: () => void;
  configureLabel: string;
  tagConfigured: string;
  tagNotConfigured: string;
}

function ProviderRow({
  provider,
  onConfigure,
  configureLabel,
  tagConfigured,
  tagNotConfigured,
}: ProviderRowProps) {
  return (
    <div
      className="flex items-center gap-3 rounded-lg border border-border-primary px-3 py-2.5"
      data-testid={`provider-row-${provider.name}`}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-text-primary">
          {provider.metadata.display_name || provider.name}
        </div>
        <div className="truncate text-xs text-text-secondary">{provider.metadata.description}</div>
      </div>
      <span
        className={cn(
          'rounded px-1.5 py-0.5 text-xs',
          provider.is_configured
            ? 'bg-green-500/15 text-green-600 dark:text-green-400'
            : 'bg-background-tertiary text-text-secondary'
        )}
      >
        {provider.is_configured ? tagConfigured : tagNotConfigured}
      </span>
      <Button variant="secondary" size="sm" className="shrink-0" onClick={onConfigure}>
        {configureLabel}
      </Button>
    </div>
  );
}

interface ModelsSectionProps {
  setView: (view: View) => void;
}

export default function ModelsSection({ setView }: ModelsSectionProps) {
  const intl = useIntl();
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [providers, setProviders] = useState<ProviderDetails[]>([]);
  const [filter, setFilter] = useState<ProviderFilter>('all');
  const [query, setQuery] = useState<string>('');
  const { getCurrentModelDisplayName, getCurrentProviderDisplayName } = useModelAndProvider();
  const [modelDisplayName, setModelDisplayName] = useState<string>('');
  const [providerName, setProviderName] = useState<string>('');

  const loadProviders = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await acpListSettingsProviderDetails();
      setProviders(result ?? []);
    } catch (error) {
      console.error('Failed to load providers:', error);
      setProviders([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadCurrentModel = useCallback(async () => {
    try {
      setModelDisplayName(await getCurrentModelDisplayName());
    } catch {
      setModelDisplayName('');
    }
    try {
      const name = await getCurrentProviderDisplayName();
      setProviderName(name ?? '');
    } catch {
      setProviderName('');
    }
  }, [getCurrentModelDisplayName, getCurrentProviderDisplayName]);

  useEffect(() => {
    void loadProviders();
    void loadCurrentModel();
  }, [loadProviders, loadCurrentModel]);

  const groups = useMemo<ProviderModelGroup[]>(() => {
    const q = query.trim().toLowerCase();
    const visible = providers.filter((provider) => {
      if (filter === 'custom' && provider.provider_type !== 'Custom') return false;
      if (filter === 'builtin' && provider.provider_type === 'Custom') return false;
      if (!q) return true;
      return (
        provider.metadata.display_name.toLowerCase().includes(q) ||
        provider.name.toLowerCase().includes(q) ||
        provider.metadata.description.toLowerCase().includes(q)
      );
    });
    const custom = visible.filter((provider) => provider.provider_type === 'Custom');
    const configured = visible.filter(
      (provider) => provider.provider_type !== 'Custom' && provider.is_configured
    );
    const available = visible.filter(
      (provider) => provider.provider_type !== 'Custom' && !provider.is_configured
    );
    const result: ProviderModelGroup[] = [];
    if (custom.length > 0) {
      result.push({ title: intl.formatMessage(i18n.groupCustom), providers: custom });
    }
    if (configured.length > 0) {
      result.push({ title: intl.formatMessage(i18n.groupConfigured), providers: configured });
    }
    if (available.length > 0) {
      result.push({ title: intl.formatMessage(i18n.groupAvailable), providers: available });
    }
    return result;
  }, [providers, filter, query, intl]);

  const rowLabels = {
    configureLabel: intl.formatMessage(i18n.configure),
    tagConfigured: intl.formatMessage(i18n.tagConfigured),
    tagNotConfigured: intl.formatMessage(i18n.tagNotConfigured),
  };

  return (
    <section id="models" className="space-y-4 pr-4">
      <Card className="p-2 pb-4">
        <CardContent className="px-2">
          {isLoading ? (
            <>
              <div className="h-[20px] mb-1"></div>
              <div className="h-[16px]"></div>
            </>
          ) : (
            <div className="animate-in fade-in duration-100">
              <h3 className="text-text-primary">{modelDisplayName}</h3>
              <h4 className="text-xs text-text-secondary">{providerName}</h4>
            </div>
          )}
          <ModelSettingsButtons setView={setView} />
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={intl.formatMessage(i18n.searchPlaceholder)}
            className="h-9 flex-1"
          />
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as ProviderFilter)}
            className="h-9 rounded-md border border-border-primary bg-background-primary px-2 text-sm text-text-secondary"
            aria-label={intl.formatMessage(i18n.searchPlaceholder)}
          >
            <option value="all">{intl.formatMessage(i18n.filterAll)}</option>
            <option value="custom">{intl.formatMessage(i18n.filterCustom)}</option>
            <option value="builtin">{intl.formatMessage(i18n.filterBuiltin)}</option>
          </select>
        </div>
        {isLoading ? (
          <p className="px-1 py-4 text-xs text-text-secondary">
            {intl.formatMessage(i18n.loadingProviders)}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.title} className="space-y-2">
              <h5 className="px-1 text-sm text-text-secondary">{group.title}</h5>
              <div className="space-y-2">
                {group.providers.map((provider) => (
                  <ProviderRow
                    key={provider.name}
                    provider={provider}
                    onConfigure={() => setView('ConfigureProviders')}
                    {...rowLabels}
                  />
                ))}
              </div>
            </div>
          ))
        )}
        {!isLoading && groups.length === 0 && (
          <p className="px-1 py-4 text-xs text-text-secondary">
            {intl.formatMessage(i18n.noMatchingProviders, { query: query.trim() })}
          </p>
        )}
      </div>

      <Card className="pb-2 rounded-lg">
        <CardHeader className="pb-0">
          <CardTitle className="">{intl.formatMessage(i18n.resetTitle)}</CardTitle>
          <CardDescription>{intl.formatMessage(i18n.resetDescription)}</CardDescription>
        </CardHeader>
        <CardContent className="px-2">
          <ResetProviderSection setView={setView} />
        </CardContent>
      </Card>
    </section>
  );
}
