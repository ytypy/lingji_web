const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_ENTRY_URL, normalizeEntryUrl, resolveEntryUrl } = require('../lib.js');

const LOGIN_BASE = 'https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login';

test('默认入口指向带 appId 的登录入口', () => {
  assert.equal(DEFAULT_ENTRY_URL, `${LOGIN_BASE}?appId=CMDEVOPS`);
  assert.equal(normalizeEntryUrl(DEFAULT_ENTRY_URL), DEFAULT_ENTRY_URL);
});

test('保留 appId、tenantId 等参数并移除 targetUrl', () => {
  const raw = `${LOGIN_BASE}?appId=CMDEVOPS&tenantId=ENTP1&domain=space&spaceCode=CMSSRD1`
    + '&targetUrl=%2Fcmdevops-req%2Fitem%2FCMSSRD1-12%3Fworkspace%3DCMSSRD1';
  assert.equal(
    normalizeEntryUrl(raw),
    `${LOGIN_BASE}?appId=CMDEVOPS&tenantId=ENTP1&domain=space&spaceCode=CMSSRD1`,
  );
});

test('移除 targetUrl 与时间戳参数 t，未知参数保留', () => {
  const raw = `${LOGIN_BASE}?appId=CMDEVOPS&targeturl=%2Fx&foo=bar&t=1798452541427#section`;
  assert.equal(normalizeEntryUrl(raw), `${LOGIN_BASE}?appId=CMDEVOPS&foo=bar`);
});

test('登录路径末尾斜杠归一化，兼容 appld 拼写', () => {
  assert.equal(
    normalizeEntryUrl(`${LOGIN_BASE}/?appld=CMDEVOPS`),
    `${LOGIN_BASE}?appld=CMDEVOPS`,
  );
});

test('拒绝非本站、非 https、带凭据的地址', () => {
  assert.equal(normalizeEntryUrl(`http://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login?appId=CMDEVOPS`), null);
  assert.equal(normalizeEntryUrl(`https://rdcloud.4c.hq.cmcc.evil.com/cmdevops-platform-desktop-web/login?appId=CMDEVOPS`), null);
  assert.equal(normalizeEntryUrl(`https://user:pass@rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login?appId=CMDEVOPS`), null);
});

test('拒绝 /home、相似路径与缺少 appId 的地址', () => {
  assert.equal(normalizeEntryUrl('https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/home'), null);
  assert.equal(normalizeEntryUrl(`${LOGIN_BASE}-extra?appId=CMDEVOPS`), null);
  assert.equal(normalizeEntryUrl(`${LOGIN_BASE}?targetUrl=%2Fhome`), null);
  assert.equal(normalizeEntryUrl(`${LOGIN_BASE}?appId=`), null);
  assert.equal(normalizeEntryUrl('not a url'), null);
  assert.equal(normalizeEntryUrl(null), null);
});

test('resolveEntryUrl 损坏或空存储时回退默认入口', () => {
  assert.equal(resolveEntryUrl(undefined), DEFAULT_ENTRY_URL);
  assert.equal(resolveEntryUrl(''), DEFAULT_ENTRY_URL);
  assert.equal(resolveEntryUrl('https://evil.example/login?appId=CMDEVOPS'), DEFAULT_ENTRY_URL);
  assert.equal(
    resolveEntryUrl(`${LOGIN_BASE}?appId=CMDEVOPS&targetUrl=%2Fdeep`),
    DEFAULT_ENTRY_URL,
  );
  assert.equal(
    resolveEntryUrl(`${LOGIN_BASE}?appId=OTHER`),
    `${LOGIN_BASE}?appId=OTHER`,
  );
});
