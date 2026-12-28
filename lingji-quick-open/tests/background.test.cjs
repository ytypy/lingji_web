const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../lib.js');
const { createBackground } = require('../background-core.js');

const LOGIN_BASE = 'https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login';

function makeFakeChrome(initialStore = {}) {
  const store = { ...initialStore };
  const listeners = {};
  const createdTabs = [];
  return {
    storage: {
      local: {
        async get(key) {
          if (typeof key === 'string') {
            return Object.prototype.hasOwnProperty.call(store, key) ? { [key]: store[key] } : {};
          }
          return { ...store };
        },
        async set(values) {
          Object.assign(store, values);
        },
      },
    },
    tabs: {
      async create(options) {
        const tab = { id: createdTabs.length + 1, ...options };
        createdTabs.push(tab);
        return tab;
      },
    },
    action: {
      onClicked: {
        addListener(fn) {
          listeners.actionClicked = fn;
        },
      },
    },
    commands: {
      onCommand: {
        addListener(fn) {
          listeners.command = fn;
        },
      },
    },
    runtime: {
      onMessage: {
        addListener(fn) {
          listeners.message = fn;
        },
      },
    },
    _store: store,
    _listeners: listeners,
    _createdTabs: createdTabs,
  };
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test('未学习入口时点击图标打开默认登录入口', async () => {
  const chrome = makeFakeChrome();
  const bg = createBackground(chrome, core);
  bg.register();

  chrome._listeners.actionClicked();
  await flush();

  assert.equal(chrome._createdTabs.length, 1);
  assert.equal(chrome._createdTabs[0].url, core.DEFAULT_ENTRY_URL);
});

test('每次点击都创建全新标签，并使用已保存入口', async () => {
  const saved = `${LOGIN_BASE}?appId=CMDEVOPS&tenantId=ENTP1`;
  const chrome = makeFakeChrome({ entryUrl: saved });
  const bg = createBackground(chrome, core);
  bg.register();

  chrome._listeners.actionClicked();
  chrome._listeners.actionClicked();
  await flush();

  assert.equal(chrome._createdTabs.length, 2);
  assert.notEqual(chrome._createdTabs[0].id, chrome._createdTabs[1].id);
  assert.equal(chrome._createdTabs[0].url, saved);
  assert.equal(chrome._createdTabs[1].url, saved);
});

test('存储值带 targetUrl 时打开前会被归一化，保证落到首页', async () => {
  const stale = `${LOGIN_BASE}?appId=CMDEVOPS&targetUrl=%2Fcmdevops-req%2Fitem%2F1`;
  const chrome = makeFakeChrome({ entryUrl: stale });
  const bg = createBackground(chrome, core);

  await bg.openLingjiTab();

  assert.equal(chrome._createdTabs[0].url, `${LOGIN_BASE}?appId=CMDEVOPS`);
});

test('存储值损坏时回退默认入口', async () => {
  const chrome = makeFakeChrome({ entryUrl: 'https://evil.example/login?appId=CMDEVOPS' });
  const bg = createBackground(chrome, core);

  await bg.openLingjiTab();

  assert.equal(chrome._createdTabs[0].url, core.DEFAULT_ENTRY_URL);
});

test('学习合法入口：去掉 targetUrl 并保存', async () => {
  const chrome = makeFakeChrome();
  const bg = createBackground(chrome, core);
  const raw = `${LOGIN_BASE}?appId=CMDEVOPS&domain=space&spaceCode=CMSSRD1&targetUrl=%2Fhome`;

  const result = await bg.handleMessage({ type: 'learn-entry', url: raw }, {});

  assert.deepEqual(result, {
    ok: true,
    unchanged: false,
    entryUrl: `${LOGIN_BASE}?appId=CMDEVOPS&domain=space&spaceCode=CMSSRD1`,
  });
  assert.equal(chrome._store.entryUrl, `${LOGIN_BASE}?appId=CMDEVOPS&domain=space&spaceCode=CMSSRD1`);
  assert.equal(typeof chrome._store.entryUrlSavedAt, 'number');
});

test('学习非法入口不会覆盖已有入口', async () => {
  const existing = `${LOGIN_BASE}?appId=CMDEVOPS&tenantId=KEEP`;
  const chrome = makeFakeChrome({ entryUrl: existing });
  const bg = createBackground(chrome, core);

  const wrongOrigin = await bg.handleMessage(
    { type: 'learn-entry', url: `${LOGIN_BASE.replace('rdcloud.4c.hq.cmcc', 'evil.example')}?appId=CMDEVOPS` },
    {},
  );
  const home = await bg.handleMessage({ type: 'learn-entry', url: 'https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/home' }, {});
  const unrelated = await bg.handleMessage({ type: 'other', url: `${LOGIN_BASE}?appId=OTHER` }, {});

  assert.equal(wrongOrigin.ok, false);
  assert.equal(home.ok, false);
  assert.equal(unrelated.ok, false);
  assert.equal(chrome._store.entryUrl, existing);
});

test('消息监听器异步回复，快捷键 open-lingji 生效且忽略其他命令', async () => {
  const saved = `${LOGIN_BASE}?appId=CMDEVOPS&tenantId=ENTP1`;
  const chrome = makeFakeChrome({ entryUrl: saved });
  const bg = createBackground(chrome, core);
  bg.register();

  const response = await new Promise((resolve) => {
    const keepAlive = chrome._listeners.message(
      { type: 'learn-entry', url: `${LOGIN_BASE}?appId=CMDEVOPS&targetUrl=%2Fx` },
      {},
      resolve,
    );
    assert.equal(keepAlive, true);
  });
  assert.equal(response.ok, true);

  chrome._listeners.command('other-command');
  chrome._listeners.command('open-lingji');
  await flush();

  assert.equal(chrome._createdTabs.length, 1);
  assert.equal(chrome._createdTabs[0].url, `${LOGIN_BASE}?appId=CMDEVOPS`);
});
