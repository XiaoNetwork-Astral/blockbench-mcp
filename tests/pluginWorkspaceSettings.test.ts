import {afterEach, describe, expect, test} from 'bun:test';
import path from 'node:path';
import {PLUGIN_WORKSPACE_SETTING} from '@/lib/pluginSettings';
import {createHostMocks} from './helpers/host';
import {
  choosePluginWorkspace,
  getInitialPluginWorkspaceRoot,
  getPluginWorkspaceRoot,
  setPluginWorkspaceRoot,
  syncPluginWorkspaceRootFromSetting,
  teardownPluginWorkspace,
} from '@/lib/pluginWorkspace';

const {setGlobal, restore} = createHostMocks();

afterEach(() => {
  syncPluginWorkspaceRootFromSetting('');
  teardownPluginWorkspace();
  restore();
});

describe('plugin workspace setting', () => {
  test("reads Blockbench's persisted object shape when restoring the directory", () => {
    setGlobal('PathModule', path.win32);
    setGlobal('Settings', {
      stored: {[PLUGIN_WORKSPACE_SETTING]: {value: 'D:\\persisted-temp'}},
      get() {
        return undefined;
      },
    });
    setGlobal('localStorage', {
      getItem() {
        return null;
      },
      removeItem() {},
    });

    expect(getInitialPluginWorkspaceRoot()).toBe('D:\\persisted-temp');
  });

  test('migrates the former YSM directory setting', () => {
    setGlobal('PathModule', path.win32);
    setGlobal('Settings', {
      stored: {codex_mcp_temporary_directory: {value: 'D:\\legacy-setting'}},
      get() {
        return undefined;
      },
    });
    setGlobal('localStorage', {
      getItem() {
        return null;
      },
      removeItem() {},
    });

    expect(getInitialPluginWorkspaceRoot()).toBe('D:\\legacy-setting');
  });

  test('migrates the old localStorage path and keeps MCP changes in the native setting', () => {
    let configured: unknown;
    let legacy = 'D:\\legacy-ysm';
    setGlobal('PathModule', path.win32);
    setGlobal('Settings', {
      stored: {},
      get(id: string) {
        return id === PLUGIN_WORKSPACE_SETTING ? configured : undefined;
      },
    });
    setGlobal('localStorage', {
      getItem() {
        return legacy;
      },
      removeItem() {
        legacy = '';
      },
    });
    setGlobal('settings', {
      [PLUGIN_WORKSPACE_SETTING]: {
        set(value: unknown) {
          configured = value;
        },
      },
    });

    expect(getInitialPluginWorkspaceRoot()).toBe('D:\\legacy-ysm');
    expect(legacy).toBe('');

    expect(setPluginWorkspaceRoot('D:\\new-temp', false)).toBe(true);
    expect(configured).toBe('D:\\new-temp');
    expect(getPluginWorkspaceRoot()).toBe('D:\\new-temp');
  });

  test('updates the visible setting without showing a redundant success message', () => {
    let configured: unknown;
    let quickMessages = 0;
    setGlobal('PathModule', path.win32);
    setGlobal('Settings', {
      stored: {},
      get(id: string) {
        return id === PLUGIN_WORKSPACE_SETTING ? configured : undefined;
      },
    });
    setGlobal('settings', {
      [PLUGIN_WORKSPACE_SETTING]: {
        set(value: unknown) {
          configured = value;
        },
      },
    });
    setGlobal('Blockbench', {
      pickDirectory() {
        return 'D:\\selected-temp';
      },
      showQuickMessage() {
        quickMessages += 1;
      },
    });
    setGlobal('requireNativeModule', () => ({}));
    setGlobal('tl', (key: string) => key);

    expect(choosePluginWorkspace()).toBe(true);
    expect(configured).toBe('D:\\selected-temp');
    expect(getPluginWorkspaceRoot()).toBe('D:\\selected-temp');
    expect(quickMessages).toBe(0);
  });
});
