import { memo } from 'react';
import { GreenCheckButton } from './buttons/CardButtons';
import { ConfiguredProviderTooltipMessage, ProviderDescription } from './utils/StringUtils';
import { useIntl } from '../../../../i18n';

interface CardHeaderProps {
  name: string;
  description: string;
  isConfigured: boolean;
  tag?: string;
}

// Make CardTitle a proper React component
const CardTitle = memo(({ name }: { name: string }) => {
  return <h3 className="text-base font-medium text-text-primary truncate mr-2">{name}</h3>;
});
CardTitle.displayName = 'CardTitle';

// Properly type ProviderNameAndStatus props
interface ProviderNameAndStatusProps {
  name: string;
  isConfigured: boolean;
  tag?: string;
}

const ProviderNameAndStatus = memo(({ name, isConfigured, tag }: ProviderNameAndStatusProps) => {
  const intl = useIntl();
  return (
    <div className="flex items-center justify-between w-full">
      <div className="flex min-w-0 items-center gap-1.5">
        <CardTitle name={name} />
        {tag && (
          <span className="shrink-0 rounded-md border border-border-primary px-1.5 py-0.5 text-[11px] leading-none text-textSubtle">
            {tag}
          </span>
        )}
      </div>

      {/* Configured state: Green check */}
      {isConfigured && <GreenCheckButton tooltip={ConfiguredProviderTooltipMessage(intl, name)} />}
    </div>
  );
});
ProviderNameAndStatus.displayName = 'ProviderNameAndStatus';

// Add a container div to the CardHeader
const CardHeader = memo(function CardHeader({
  name,
  description,
  isConfigured,
  tag,
}: CardHeaderProps) {
  return (
    <>
      <ProviderNameAndStatus name={name} isConfigured={isConfigured} tag={tag} />
      <ProviderDescription description={description} />
    </>
  );
});
CardHeader.displayName = 'CardHeader';

export default CardHeader;
