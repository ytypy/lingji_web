(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LingjiQuickOpen = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ORIGIN = 'https://rdcloud.4c.hq.cmcc';
  var LOGIN_PATH = '/cmdevops-platform-desktop-web/login';
  var DEFAULT_ENTRY_URL = ORIGIN + LOGIN_PATH + '?appId=CMDEVOPS';

  /**
   * 校验并归一化从 OA 学到的登录入口。
   * 去掉 targetUrl（保证每次点击后落到 /home），拒绝非本站或非登录路径。
   */
  function normalizeEntryUrl(raw) {
    if (typeof raw !== 'string') return null;
    var candidate = raw.trim();
    if (!candidate) return null;

    var url;
    try {
      url = new URL(candidate);
    } catch (err) {
      return null;
    }

    if (url.protocol !== 'https:') return null;
    if (url.origin !== ORIGIN) return null;
    if (url.username || url.password) return null;

    var path = url.pathname.replace(/\/+$/, '');
    if (path !== LOGIN_PATH) return null;

    var appId = url.searchParams.get('appId') || url.searchParams.get('appld');
    if (!appId || !appId.trim()) return null;

    url.pathname = LOGIN_PATH;
    url.hash = '';
    url.searchParams.delete('targetUrl');
    url.searchParams.delete('targeturl');
    url.searchParams.delete('t');

    return url.toString();
  }

  function resolveEntryUrl(stored) {
    return normalizeEntryUrl(stored) || DEFAULT_ENTRY_URL;
  }

  return {
    DEFAULT_ENTRY_URL: DEFAULT_ENTRY_URL,
    normalizeEntryUrl: normalizeEntryUrl,
    resolveEntryUrl: resolveEntryUrl,
  };
});
