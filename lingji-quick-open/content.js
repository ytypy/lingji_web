(function () {
  'use strict';

  var href = window.location.href;
  var path = window.location.pathname;

  var isLoginPath = path === '/cmdevops-platform-desktop-web/login'
    || path.indexOf('/cmdevops-platform-desktop-web/login/') === 0;
  var isHomePath = path === '/cmdevops-platform-desktop-web/home'
    || path.indexOf('/cmdevops-platform-desktop-web/home/') === 0;
  var isDeepPath = path.indexOf('/base/') === 0
    || path.indexOf('/subapp/') === 0
    || (path.indexOf('/cmdevops-platform-desktop-web/') === 0 && !isLoginPath && !isHomePath);

  if (isDeepPath) {
    // 直接打开/粘贴深链时页面内存登录态为空，先停住当前加载并交给后台自动登录后 SPA 跳回目标页。
    try {
      window.stop();
    } catch (stopErr) {
      // ignore
    }
    try {
      chrome.runtime.sendMessage({ type: 'deep-link', url: href }, function () {
        void chrome.runtime.lastError;
      });
    } catch (err) {
      // 扩展更新或卸载时忽略
    }
    return;
  }

  if (!isLoginPath) return;

  var core = globalThis.LingjiQuickOpen;
  if (!core) return;

  var lastReported = '';

  function report(url) {
    if (!url || url === lastReported) return;
    if (!core.normalizeEntryUrl(url)) return;
    lastReported = url;
    try {
      chrome.runtime.sendMessage({ type: 'learn-entry', url: url }, function () {
        // 读取 lastError 避免未处理扩展上下文失效警告
        void chrome.runtime.lastError;
      });
    } catch (err) {
      // 扩展更新或卸载时忽略
    }
  }

  report(window.location.href);
  setTimeout(function () {
    report(window.location.href);
  }, 1000);
  window.addEventListener('hashchange', function () {
    report(window.location.href);
  });
  window.addEventListener('popstate', function () {
    report(window.location.href);
  });
})();
