import type { useIntl } from '../i18n';

type IntlShape = ReturnType<typeof useIntl>;
import { defineMessages } from '../i18n';
import { snakeToTitleCase } from '../utils';

const i18n = defineMessages({
  toolShell: { id: 'toolConfirmation.toolShell', defaultMessage: 'Shell command' },
  toolReadFile: { id: 'toolConfirmation.toolReadFile', defaultMessage: 'Read file' },
  toolWriteFile: { id: 'toolConfirmation.toolWriteFile', defaultMessage: 'Write file' },
  toolEditFile: { id: 'toolConfirmation.toolEditFile', defaultMessage: 'Edit file' },
  toolListFiles: { id: 'toolConfirmation.toolListFiles', defaultMessage: 'List files' },
  toolSearchFiles: { id: 'toolConfirmation.toolSearchFiles', defaultMessage: 'Search files' },
  toolReadImage: { id: 'toolConfirmation.toolReadImage', defaultMessage: 'Read image' },
  toolTodo: { id: 'toolConfirmation.toolTodo', defaultMessage: 'Task list' },
  toolDelegate: { id: 'toolConfirmation.toolDelegate', defaultMessage: 'Subagent' },
  toolApps: { id: 'toolConfirmation.toolApps', defaultMessage: 'App management' },
  toolExtensions: {
    id: 'toolConfirmation.toolExtensions',
    defaultMessage: 'Extension management',
  },
  toolAnalyze: { id: 'toolConfirmation.toolAnalyze', defaultMessage: 'Analyze code' },
  toolChatRecall: { id: 'toolConfirmation.toolChatRecall', defaultMessage: 'Chat recall' },
  toolListFunctions: { id: 'toolConfirmation.toolListFunctions', defaultMessage: 'List functions' },
  toolFunctionDetails: {
    id: 'toolConfirmation.toolFunctionDetails',
    defaultMessage: 'Function details',
  },
  toolExecuteJavaScript: {
    id: 'toolConfirmation.toolExecuteJavaScript',
    defaultMessage: 'Execute JavaScript',
  },
  toolLoadKnowledge: { id: 'toolConfirmation.toolLoadKnowledge', defaultMessage: 'Load knowledge' },
  toolSummarize: { id: 'toolConfirmation.toolSummarize', defaultMessage: 'Summarize files' },
  toolManageSchedule: {
    id: 'toolConfirmation.toolManageSchedule',
    defaultMessage: 'Schedule management',
  },
  toolResources: { id: 'toolConfirmation.toolResources', defaultMessage: 'Resource management' },
});

const TOOL_NAME_MESSAGES: Record<string, (typeof i18n)[keyof typeof i18n]> = {
  shell: i18n.toolShell,
  read_file: i18n.toolReadFile,
  write: i18n.toolWriteFile,
  write_file: i18n.toolWriteFile,
  edit: i18n.toolEditFile,
  edit_file: i18n.toolEditFile,
  str_replace: i18n.toolEditFile,
  tree: i18n.toolListFiles,
  list_files: i18n.toolListFiles,
  grep: i18n.toolSearchFiles,
  search: i18n.toolSearchFiles,
  read_image: i18n.toolReadImage,
  todo_write: i18n.toolTodo,
  todo_read: i18n.toolTodo,
  delegate: i18n.toolDelegate,
  apps_create_app: i18n.toolApps,
  apps_delete_app: i18n.toolApps,
  apps_list_apps: i18n.toolApps,
  apps_iterate_app: i18n.toolApps,
  create_app: i18n.toolApps,
  delete_app: i18n.toolApps,
  list_apps: i18n.toolApps,
  iterate_app: i18n.toolApps,
  create_app_content: i18n.toolApps,
  update_app_content: i18n.toolApps,
  manage_extensions: i18n.toolExtensions,
  search_available_extensions: i18n.toolExtensions,
  list_resources: i18n.toolResources,
  read_resource: i18n.toolResources,
  analyze: i18n.toolAnalyze,
  chatrecall: i18n.toolChatRecall,
  list_functions: i18n.toolListFunctions,
  get_function_details: i18n.toolFunctionDetails,
  execute_javascript: i18n.toolExecuteJavaScript,
  load: i18n.toolLoadKnowledge,
  summarize: i18n.toolSummarize,
  manage_schedule: i18n.toolManageSchedule,
};

export function toolShortName(fullName: string): string {
  const delimiterIndex = fullName.lastIndexOf('__');
  const withoutExtension = delimiterIndex === -1 ? fullName : fullName.substring(delimiterIndex + 2);
  return withoutExtension.split('.').pop() ?? withoutExtension;
}

export function toolDisplayName(fullName: string, intl: IntlShape): string {
  const shortName = toolShortName(fullName);
  const normalizedName = shortName.toLowerCase().replaceAll('-', '_');
  const message = TOOL_NAME_MESSAGES[normalizedName];
  return message ? intl.formatMessage(message) : snakeToTitleCase(shortName);
}
