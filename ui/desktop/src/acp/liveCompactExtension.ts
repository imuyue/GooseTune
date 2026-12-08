import type { ExtensionConfig } from '../types/extensions';
import { addConfigExtension, getConfiguredExtensions, removeConfigExtension } from './extensions';
import { setToolPermissions } from './permissions';

export const LIVE_COMPACT_EXTENSION_NAME = 'live-compact';
export const LIVE_COMPACT_CARD_TOOL = 'live_compact_recall';
export const LIVE_COMPACT_LIST_TOOL = 'live_compact_cards';

export function liveCompactToolName(tool: string): string {
  return `${LIVE_COMPACT_EXTENSION_NAME}__${tool}`;
}

function extensionConfig(mcpUrl: string): ExtensionConfig {
  return {
    type: 'streamable_http',
    name: LIVE_COMPACT_EXTENSION_NAME,
    description: 'Reads back the original text Live Compact replaced with compact cards.',
    uri: mcpUrl,
    timeout: 30,
    bundled: false,
    available_tools: [LIVE_COMPACT_CARD_TOOL, LIVE_COMPACT_LIST_TOOL],
  };
}

export interface LiveCompactExtensionStatus {
  registered: boolean;
  mcpUrl: string | null;
  error?: string;
}

export async function ensureLiveCompactExtension(
  mcpUrl: string | null
): Promise<LiveCompactExtensionStatus> {
  if (!mcpUrl) {
    const removed = await removeLiveCompactExtension();
    return { registered: false, mcpUrl: null, error: removed.error };
  }

  try {
    const configured = await getConfiguredExtensions();
    const existing = configured.extensions.find(
      (extension) => extension.name === LIVE_COMPACT_EXTENSION_NAME
    );

    if (existing) {
      const existingUri = existing.type === 'streamable_http' ? existing.uri : null;
      if (existingUri === mcpUrl && existing.enabled) {
        await allowRecallTools();
        return { registered: true, mcpUrl };
      }
      if (existing.configKey) await removeConfigExtension(existing.configKey);
    }

    await addConfigExtension(extensionConfig(mcpUrl), true);
    await allowRecallTools();
    return { registered: true, mcpUrl };
  } catch (error) {
    return {
      registered: false,
      mcpUrl,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function removeLiveCompactExtension(): Promise<{ error?: string }> {
  try {
    const configured = await getConfiguredExtensions();
    const existing = configured.extensions.find(
      (extension) => extension.name === LIVE_COMPACT_EXTENSION_NAME
    );
    if (existing?.configKey) await removeConfigExtension(existing.configKey);
    return {};
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

async function allowRecallTools(): Promise<void> {
  await setToolPermissions([
    {
      toolName: liveCompactToolName(LIVE_COMPACT_CARD_TOOL),
      permission: 'always_allow',
    },
    {
      toolName: liveCompactToolName(LIVE_COMPACT_LIST_TOOL),
      permission: 'always_allow',
    },
  ]);
}
