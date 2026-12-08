import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { useIntl } from '../../i18n';
import { toolDisplayName, toolShortName } from '../toolDisplayName';

function intlFor(messages: Record<string, string>) {
  return renderHook(() => useIntl(), {
    wrapper: ({ children }) => (
      <IntlProvider locale="zh-CN" defaultLocale="zh-CN" messages={messages}>
        {children}
      </IntlProvider>
    ),
  }).result.current;
}

describe('toolDisplayName', () => {
  it('strips the extension prefix and translates known tools', () => {
    const intl = intlFor({
      'toolConfirmation.toolShell': '终端命令',
      'toolConfirmation.toolReadFile': '读取文件',
      'toolConfirmation.toolWriteFile': '写入文件',
    });
    expect(toolShortName('developer__shell')).toBe('shell');
    expect(toolDisplayName('developer__shell', intl)).toBe('终端命令');
    expect(toolDisplayName('read_file', intl)).toBe('读取文件');
    expect(toolDisplayName('functions.developer.shell', intl)).toBe('终端命令');
    expect(toolDisplayName('Write', intl)).toBe('写入文件');
  });

  it('translates current platform extension tools', () => {
    const intl = intlFor({
      'toolConfirmation.toolAnalyze': '分析代码',
      'toolConfirmation.toolChatRecall': '检索历史对话',
      'toolConfirmation.toolExecuteJavaScript': '执行 JavaScript',
      'toolConfirmation.toolManageSchedule': '计划任务管理',
      'toolConfirmation.toolResources': '资源管理',
    });
    expect(toolDisplayName('analyze__analyze', intl)).toBe('分析代码');
    expect(toolDisplayName('chatrecall__chatrecall', intl)).toBe('检索历史对话');
    expect(toolDisplayName('code_execution__execute_javascript', intl)).toBe('执行 JavaScript');
    expect(toolDisplayName('platform__manage_schedule', intl)).toBe('计划任务管理');
    expect(toolDisplayName('platform__read_resource', intl)).toBe('资源管理');
  });

  it('keeps unknown tools readable', () => {
    const intl = intlFor({});
    expect(toolDisplayName('some_extension__some_tool', intl)).toBe('Some Tool');
  });
});
