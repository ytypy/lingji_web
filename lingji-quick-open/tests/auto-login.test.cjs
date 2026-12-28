const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../lib.js');
const auto = require('../auto-login-client.js');

const HOME = 'https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/home';
const LOGIN = 'https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login?appId=CMDEVOPS&t=123';
const SSO_URL = 'http://oa.hq.cmcc/portal-new/?ticket=T1';
const RMS_URL = 'http://rms.hq.cmcc/rms/pc/#/home?ticket=T2';
const MICROPORTAL = 'http://rms.hq.cmcc/moss/microportal/#/home?appId=portal&domain=';
const MICROLOGIN = 'https://rdcloud.4c.hq.cmcc/moss/micrologin/#/login';

function makeChrome(options = {}) {
  const state = {
    tabs: new Map(),
    nextId: 1,
    storage: { ...(options.storage || {}) },
    badge: [],
    helperCalls: [],
    scriptCalls: [],
    scriptDetails: [],
    removed: [],
    updates: [],
  };

  function setUrl(id, url) {
    const tab = state.tabs.get(id);
    if (tab) tab.url = url;
  }

  const chrome = {
    storage: {
      local: {
        async get(key) {
          if (typeof key === 'string') {
            return Object.prototype.hasOwnProperty.call(state.storage, key) ? { [key]: state.storage[key] } : {};
          }
          return { ...state.storage };
        },
        async set(values) {
          Object.assign(state.storage, values);
        },
      },
    },
    tabs: {
      async create(props) {
        const tab = { id: state.nextId++, windowId: 1, url: props.url, active: !!props.active };
        state.tabs.set(tab.id, tab);
        return { ...tab };
      },
      async get(id) {
        const tab = state.tabs.get(id);
        if (!tab) throw new Error('No tab with id ' + id);
        return { ...tab };
      },
      async update(id, props) {
        const tab = state.tabs.get(id);
        if (!tab) throw new Error('No tab with id ' + id);
        state.updates.push({ id, props });
        if (props.active !== undefined) tab.active = props.active;
        if (props.url) {
          setUrl(id, props.url);
          if (options.onNavigate) options.onNavigate(id, props.url, setUrl);
        }
        return { ...tab };
      },
      async remove(id) {
        state.removed.push(id);
        state.tabs.delete(id);
      },
      async query() {
        return [...state.tabs.values()].map((tab) => ({ ...tab }));
      },
    },
    windows: {
      async update(id, props) {
        state.focused = { id, props };
      },
    },
    action: {
      setBadgeText(details) {
        state.badge.push(details.text);
      },
    },
    scripting: {
      async executeScript(details) {
        state.scriptCalls.push(details.func);
        state.scriptDetails.push(details);
        if (options.scripting) return options.scripting(details);
        return [{ result: { ok: false, error: 'UNEXPECTED_SCRIPT' } }];
      },
    },
    runtime: {
      async sendNativeMessage(host, message) {
        state.helperCalls.push({ host, message });
        if (options.helper) return options.helper(host, message, chrome);
        return { ok: false, error: 'NO_HELPER' };
      },
    },
    _state: state,
  };
  return chrome;
}

function ssoFlowOptions(overrides = {}) {
  return {
    onNavigate(id, url, setUrl) {
      if (url === SSO_URL) setUrl(id, 'http://oa.hq.cmcc/portal-new/index?ticket=T1');
      else if (url === RMS_URL) setUrl(id, MICROPORTAL);
      else if (url === LOGIN) setUrl(id, HOME);
      else if (url === core.DEFAULT_ENTRY_URL) {
        // quick path fails and redirects to login page
        if (!overrides.quickSuccess) setUrl(id, MICROLOGIN);
      }
    },
    helper: async (host, message, chrome) => {
      // SIMguard 自己拉起一个已认证的 OA 标签页（共享 OA 会话 Cookie）
      await chrome.tabs.create({
        url: 'http://oa.hq.cmcc/portal-new/index?ticket=T1',
        active: false,
      });
      return { ok: true, url: SSO_URL };
    },
    scripting(details) {
      const fn = details.func;
      if (fn === auto.captureOaAppUrl) return [{ result: { ok: true, url: RMS_URL } }];
      if (fn === auto.captureMicroportalUrl) return [{ result: { ok: true, url: LOGIN } }];
      if (fn === auto.navigateSpaToTarget) {
        return [{ result: { ok: true, url: 'https://rdcloud.4c.hq.cmcc' + details.args[0] } }];
      }
      return [{ result: { ok: false, error: 'UNEXPECTED_SCRIPT' } }];
    },
    ...overrides,
  };
}

const DEEP_PATH = '/base/cmdevops-code-web/devopsTenantProject/codeWarehouseInfo/codeWarehouseMROverview?targetBranch=cmain&sourceBranch=dev_fs_operators&sourceWarehouseBranch=&MR_ID=1&onePr=true&sourceProjectPath=osc/CMSS/kvstorage/kvproto';
const DEEP_URL = 'https://rdcloud.4c.hq.cmcc' + DEEP_PATH;

test('识别灵畿深链，排除登录/首页/其他域名', () => {
  assert.equal(auto.isLingjiDeepLinkUrl(DEEP_URL), true);
  assert.equal(auto.isLingjiDeepLinkUrl('https://rdcloud.4c.hq.cmcc/base/cmdevops-code-web/x'), true);
  assert.equal(auto.isLingjiDeepLinkUrl('https://rdcloud.4c.hq.cmcc/subapp/foo/bar'), true);
  assert.equal(auto.isLingjiDeepLinkUrl('https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/some/page'), true);
  assert.equal(auto.isLingjiDeepLinkUrl(HOME), false);
  assert.equal(auto.isLingjiDeepLinkUrl('https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login?appId=CMDEVOPS'), false);
  assert.equal(auto.isLingjiDeepLinkUrl('https://rdcloud.4c.hq.cmcc/moss/micrologin/#/login'), false);
  assert.equal(auto.isLingjiDeepLinkUrl('https://evil.example/base/x'), false);
});

test('深链：已有会话时先登录到首页，再用 SPA 跳转回目标地址', async () => {
  const appPath = new URL(DEEP_URL).pathname + new URL(DEEP_URL).search;
  const chrome = makeChrome({
    onNavigate(id, url, setUrl) {
      if (url === core.DEFAULT_ENTRY_URL) setUrl(id, HOME);
    },
    scripting(details) {
      assert.equal(details.func, auto.navigateSpaToTarget);
      return [{ result: { ok: true, url: 'https://rdcloud.4c.hq.cmcc' + details.args[0] } }];
    },
  });
  const tab = await chrome.tabs.create({ url: DEEP_URL, active: true });
  const autoLogin = auto.createAutoLogin(chrome, {
    homeStabilityMs: 0,
    core,
    helperName: 'host',
    openDirect: async () => { throw new Error('direct should not be called'); },
    cleanupGraceMs: 0,
  });

  const result = await autoLogin.handleDeepLink(tab.id, DEEP_URL);

  assert.deepEqual(result, { ok: true, mode: 'direct', url: DEEP_URL });
  assert.equal(chrome._state.helperCalls.length, 0);
  assert.equal(chrome._state.scriptCalls.length, 1);
  assert.equal(chrome._state.scriptCalls[0], auto.navigateSpaToTarget);
  const updates = chrome._state.updates.filter((u) => u.props.url);
  assert.deepEqual(updates.map((u) => u.props.url), [core.DEFAULT_ENTRY_URL]);
  assert.equal(chrome._state.scriptDetails.length, 1);
  assert.equal(chrome._state.scriptDetails[0].world, 'MAIN');
  assert.deepEqual(chrome._state.scriptDetails[0].args, [appPath]);
  assert.deepEqual(chrome._state.badge, ['…', '']);
});

test('深链：无会话时走完整 SSO 链路，登录后 SPA 跳转目标页并清理额外 OA 标签页', async () => {
  const chrome = makeChrome(ssoFlowOptions({
    scripting(details) {
      if (details.func === auto.captureOaAppUrl) return [{ result: { ok: true, url: RMS_URL } }];
      if (details.func === auto.captureMicroportalUrl) return [{ result: { ok: true, url: LOGIN } }];
      if (details.func === auto.navigateSpaToTarget) {
        return [{ result: { ok: true, url: 'https://rdcloud.4c.hq.cmcc' + details.args[0] } }];
      }
      return [{ result: { ok: false, error: 'UNEXPECTED_SCRIPT' } }];
    },
  }));
  const tab = await chrome.tabs.create({ url: DEEP_URL, active: true });
  const autoLogin = auto.createAutoLogin(chrome, {
    homeStabilityMs: 0,
    core,
    helperName: 'host',
    openDirect: async () => { throw new Error('direct should not be called'); },
    cleanupGraceMs: 0,
  });

  const result = await autoLogin.handleDeepLink(tab.id, DEEP_URL);

  assert.deepEqual(result, { ok: true, mode: 'sso', url: DEEP_URL });
  assert.equal(chrome._state.helperCalls.length, 1);
  assert.equal(chrome._state.scriptCalls.length, 3);
  assert.equal(chrome._state.scriptCalls[0], auto.captureOaAppUrl);
  assert.equal(chrome._state.scriptCalls[1], auto.captureMicroportalUrl);
  assert.equal(chrome._state.scriptCalls[2], auto.navigateSpaToTarget);
  assert.equal(chrome._state.removed.length, 1);
  const tabs = [...chrome._state.tabs.values()];
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].id, tab.id);
  assert.equal(tabs[0].active, true);
  assert.deepEqual(chrome._state.badge, ['…', '']);
});

test('快速路径：/home 短暂出现后被打回登录页时不误判成功，改走 SSO', async () => {
  const chrome = makeChrome(ssoFlowOptions({
    onNavigate(id, url, setUrl) {
      if (url === core.DEFAULT_ENTRY_URL) {
        setUrl(id, HOME);
        setTimeout(() => setUrl(id, MICROLOGIN), 5);
      } else if (url === RMS_URL) {
        setUrl(id, MICROPORTAL);
      } else if (url === LOGIN) {
        setUrl(id, HOME);
      }
    },
  }));
  const autoLogin = auto.createAutoLogin(chrome, {
    core,
    helperName: 'host',
    homeStabilityMs: 30,
    openDirect: async () => { throw new Error('direct should not be called'); },
  });

  const result = await autoLogin.openLingji();

  assert.deepEqual(result, { ok: true, mode: 'sso' });
  assert.equal(chrome._state.helperCalls.length, 1);
});

test('快速路径：已有会话直接进入 /home，不调用伴侣程序', async () => {
  const chrome = makeChrome({
    onNavigate(id, url, setUrl) {
      if (url === core.DEFAULT_ENTRY_URL) setUrl(id, HOME);
    },
    helper() {
      throw new Error('helper should not be called');
    },
  });
  let directCalled = 0;
  const autoLogin = auto.createAutoLogin(chrome, {
    homeStabilityMs: 0,
    core,
    helperName: 'host',
    openDirect: async () => { directCalled++; },
  });

  const result = await autoLogin.openLingji();

  assert.deepEqual(result, { ok: true, mode: 'direct' });
  assert.equal(directCalled, 0);
  assert.equal(chrome._state.helperCalls.length, 0);
  assert.equal(chrome._state.scriptCalls.length, 0);
  const tabs = [...chrome._state.tabs.values()];
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].active, true);
  assert.equal(tabs[0].url, HOME);
  assert.deepEqual(chrome._state.badge, ['…', '']);
});

test('SSO 链路：快捷入口失败后调用伴侣程序并自动走完 OA→RMS→灵畿', async () => {
  const chrome = makeChrome(ssoFlowOptions());
  let directCalled = 0;
  const autoLogin = auto.createAutoLogin(chrome, {
    homeStabilityMs: 0,
    core,
    helperName: 'com.lingji.quickopen.helper',
    openDirect: async () => { directCalled++; },
    cleanupGraceMs: 0,
  });

  const result = await autoLogin.openLingji();

  assert.deepEqual(result, { ok: true, mode: 'sso' });
  assert.equal(directCalled, 0);
  assert.equal(chrome._state.helperCalls.length, 1);
  assert.equal(chrome._state.helperCalls[0].host, 'com.lingji.quickopen.helper');
  assert.deepEqual(chrome._state.helperCalls[0].message, { action: 'get-sso-url' });
  assert.equal(chrome._state.scriptCalls.length, 2);
  assert.equal(chrome._state.scriptCalls[0], auto.captureOaAppUrl);
  assert.equal(chrome._state.scriptCalls[1], auto.captureMicroportalUrl);
  const urls = chrome._state.updates.map((u) => u.props.url).filter(Boolean);
  assert.deepEqual(urls, [core.DEFAULT_ENTRY_URL, 'http://oa.hq.cmcc/portal-new/appCenter', RMS_URL, LOGIN]);
  const tabs = [...chrome._state.tabs.values()];
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].url, HOME);
  assert.equal(tabs[0].active, true);
  assert.equal(chrome._state.removed.length, 1);
  assert.deepEqual(chrome._state.badge, ['…', '']);
});

test('关闭 SIMguard 自己拉起的 OA 票据标签页，只激活 worker 首页', async () => {
  const chrome = makeChrome(ssoFlowOptions());
  const autoLogin = auto.createAutoLogin(chrome, {
    homeStabilityMs: 0,
    core,
    helperName: 'host',
    openDirect: async () => {
      throw new Error('direct should not be called');
    },
    cleanupGraceMs: 0,
  });

  const result = await autoLogin.openLingji();

  assert.deepEqual(result, { ok: true, mode: 'sso' });
  assert.equal(chrome._state.removed.length, 1);
  assert.equal(chrome._state.removed[0], 2);
  const tabs = [...chrome._state.tabs.values()];
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].id, 1);
  assert.equal(tabs[0].url, HOME);
  assert.equal(tabs[0].active, true);
});

test('伴侣程序失败时关闭后台标签并回退到直达入口', async () => {
  const chrome = makeChrome({
    onNavigate(id, url, setUrl) {
      if (url === core.DEFAULT_ENTRY_URL) setUrl(id, MICROLOGIN);
    },
    helper() {
      return { ok: false, error: 'SSO_URL_TIMEOUT' };
    },
  });
  let directCalled = 0;
  const autoLogin = auto.createAutoLogin(chrome, {
    homeStabilityMs: 0,
    core,
    helperName: 'host',
    openDirect: async () => {
      directCalled++;
      await chrome.tabs.create({ url: core.DEFAULT_ENTRY_URL, active: true });
    },
    cleanupGraceMs: 0,
  });

  const result = await autoLogin.openLingji();

  assert.equal(result.ok, false);
  assert.match(result.error, /HELPER_FAILED:SSO_URL_TIMEOUT/);
  assert.equal(directCalled, 1);
  assert.equal(chrome._state.removed.length, 1);
  const tabs = [...chrome._state.tabs.values()];
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].url, core.DEFAULT_ENTRY_URL);
  assert.equal(tabs[0].active, true);
});

test('OA 阶段抓取失败时同样清理后台标签并回退', async () => {
  const chrome = makeChrome(ssoFlowOptions({
    scripting(details) {
      if (details.func === auto.captureOaAppUrl) {
        return [{ result: { ok: false, error: 'OA_APP_NOT_FOUND' } }];
      }
      return [{ result: { ok: true, url: LOGIN } }];
    },
  }));
  let directCalled = 0;
  const autoLogin = auto.createAutoLogin(chrome, {
    homeStabilityMs: 0,
    core,
    helperName: 'host',
    openDirect: async () => {
      directCalled++;
    },
    cleanupGraceMs: 0,
  });

  const result = await autoLogin.openLingji();

  assert.equal(result.ok, false);
  assert.match(result.error, /OA_CAPTURE_FAILED:OA_APP_NOT_FOUND/);
  assert.equal(directCalled, 1);
  assert.equal(chrome._state.removed.length, 2);
  assert.equal(chrome._state.tabs.size, 0);
});
