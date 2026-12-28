(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LingjiQuickOpenAutoLogin = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var OA_PORTAL_PREFIX = 'http://oa.hq.cmcc/portal-new';
  var OA_APPCENTER_URL = 'http://oa.hq.cmcc/portal-new/appCenter';
  var RMS_MICROPORTAL_MARK = 'rms.hq.cmcc/moss/microportal';

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function isHomeUrl(url) {
    if (typeof url !== 'string' || !url) return false;
    try {
      var u = new URL(url);
      return u.origin === 'https://rdcloud.4c.hq.cmcc'
        && (u.pathname === '/cmdevops-platform-desktop-web/home'
          || u.pathname.indexOf('/cmdevops-platform-desktop-web/home') === 0);
    } catch (err) {
      return false;
    }
  }

  function isLoginRedirect(url) {
    return typeof url === 'string' && url.indexOf('/moss/micrologin') >= 0;
  }

  // 注入到已登录的灵畿页面（MAIN world）：用 SPA 方式跳到目标深链，避免整页刷新丢失内存登录态。
  async function navigateSpaToTarget(target) {
    function sleep(ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }
    try {
      history.pushState(history.state, '', target);
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
      await sleep(1200);
      return { ok: true, url: location.href };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  function isLingjiDeepLinkUrl(url) {
    if (typeof url !== 'string' || !url) return false;
    try {
      var u = new URL(url);
      if (u.origin !== 'https://rdcloud.4c.hq.cmcc') return false;
      var p = u.pathname;
      if (p.indexOf('/base/') === 0 || p.indexOf('/subapp/') === 0) return true;
      if (p.indexOf('/cmdevops-platform-desktop-web/') === 0) {
        if (p.indexOf('/cmdevops-platform-desktop-web/login') === 0) return false;
        if (p.indexOf('/cmdevops-platform-desktop-web/home') === 0) return false;
        return true;
      }
      return false;
    } catch (err) {
      return false;
    }
  }

  function toAppPath(rawUrl) {
    var u = new URL(rawUrl);
    return u.pathname + u.search + u.hash;
  }

  // 注入到 OA 应用中心页面（MAIN world）：点击“研发系统”，拦截 OA 自己生成的 RMS SSO 链接。
  async function captureOaAppUrl() {
    function sleep(ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }
    var target = '研发系统';
    var item = null;
    var start = Date.now();
    while (Date.now() - start < 12000) {
      item = Array.prototype.slice.call(document.querySelectorAll('.app-item')).find(function (el) {
        var titleEl = el.querySelector('.title');
        var title = (titleEl && (titleEl.getAttribute('title') || titleEl.innerText)) || el.innerText || '';
        return String(title).trim() === target;
      });
      if (item) break;
      await sleep(150);
    }
    if (!item) {
      return { ok: false, error: 'OA_APP_NOT_FOUND' };
    }

    var origOpen = window.open;
    var captured = null;
    window.open = function (url) {
      captured = String(url);
      return { closed: false, close: function () {} };
    };
    try {
      item.click();
      var t0 = Date.now();
      while (!captured && Date.now() - t0 < 10000) {
        await sleep(100);
      }
      if (!captured) return { ok: false, error: 'OA_APP_URL_TIMEOUT' };
      if (captured.indexOf('http://rms.hq.cmcc/') !== 0) {
        return { ok: false, error: 'OA_APP_URL_UNEXPECTED', url: captured };
      }
      return { ok: true, url: captured };
    } finally {
      window.open = origOpen;
    }
  }

  // 注入到 RMS 统一门户页面（MAIN world）：关闭登录提示，点击“科研平台开发域”，拦截灵畿入口链接。
  async function captureMicroportalUrl() {
    function sleep(ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }
    var menu = null;
    var start = Date.now();
    while (Date.now() - start < 12000) {
      var okBtn = Array.prototype.slice.call(document.querySelectorAll('button, .el-button')).find(function (btn) {
        return (btn.innerText || '').trim() === '我知道了';
      });
      if (okBtn) {
        okBtn.click();
        await sleep(250);
      }
      menu = Array.prototype.slice.call(document.querySelectorAll('span.menu-btn')).find(function (span) {
        return (span.innerText || '').trim() === '科研平台开发域';
      });
      if (menu) break;
      await sleep(150);
    }
    if (!menu) {
      return { ok: false, error: 'MICROPORTAL_MENU_NOT_FOUND' };
    }

    await sleep(250);
    var origOpen = window.open;
    var captured = null;
    window.open = function (url) {
      captured = String(url);
      return { closed: false, close: function () {} };
    };
    try {
      menu.click();
      var t0 = Date.now();
      while (!captured && Date.now() - t0 < 8000) {
        await sleep(100);
      }
      if (!captured) return { ok: false, error: 'MICROPORTAL_URL_TIMEOUT' };
      if (captured.indexOf('https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/') !== 0) {
        return { ok: false, error: 'MICROPORTAL_URL_UNEXPECTED', url: captured };
      }
      return { ok: true, url: captured };
    } finally {
      window.open = origOpen;
    }
  }

  function createAutoLogin(chromeApi, deps) {
    var core = deps.core;
    var helperName = deps.helperName || 'com.lingji.quickopen.helper';
    var openDirect = deps.openDirect;
    var quickTimeoutMs = deps.quickTimeoutMs || 6000;
    var homeStabilityMs = deps.homeStabilityMs == null ? 1000 : deps.homeStabilityMs;
    var cleanupGraceMs = deps.cleanupGraceMs == null ? 2500 : deps.cleanupGraceMs;
    var running = null;
    var deepLinkRunning = new Set();

    async function getEntryUrl() {
      var result = await chromeApi.storage.local.get('entryUrl');
      return core.resolveEntryUrl(result && result.entryUrl);
    }

    function setBadge(text) {
      try {
        if (chromeApi.action && chromeApi.action.setBadgeText) {
          chromeApi.action.setBadgeText({ text: text || '' });
        }
      } catch (err) {
        // ignore badge failures
      }
    }

    async function getTab(tabId) {
      try {
        return await chromeApi.tabs.get(tabId);
      } catch (err) {
        return null;
      }
    }

    async function waitForTab(tabId, evaluator, timeoutMs) {
      var start = Date.now();
      while (Date.now() - start < timeoutMs) {
        var tab = await getTab(tabId);
        if (!tab) return { kind: 'closed', url: '' };
        var url = tab.url || tab.pendingUrl || '';
        var kind = evaluator(url, tab);
        if (kind) return { kind: kind, url: url, tab: tab };
        await sleep(200);
      }
      var last = await getTab(tabId);
      return { kind: 'timeout', url: last ? (last.url || last.pendingUrl || '') : '' };
    }

    async function execCapture(tabId, func, retries, arg) {
      var lastError = null;
      for (var i = 0; i < retries; i++) {
        try {
          var results = await chromeApi.scripting.executeScript({
            target: { tabId: tabId },
            world: 'MAIN',
            func: func,
            args: arg === undefined ? [] : [arg],
          });
          var first = results && results[0] && results[0].result;
          if (first !== undefined && first !== null) return first;
          lastError = 'NO_RESULT';
        } catch (err) {
          lastError = err && err.message ? err.message : String(err);
        }
        await sleep(400);
      }
      return { ok: false, error: 'INJECT_FAILED', detail: lastError };
    }

    async function requestSsoUrl() {
      try {
        var response = await chromeApi.runtime.sendNativeMessage(helperName, { action: 'get-sso-url' });
        if (!response) return { ok: false, error: 'HELPER_NO_RESPONSE' };
        return response;
      } catch (err) {
        return {
          ok: false,
          error: 'NATIVE_MESSAGE_FAILED',
          detail: err && err.message ? err.message : String(err),
        };
      }
    }

    function isSdpPortalTab(url) {
      return typeof url === 'string'
        && url.indexOf('http://oa.hq.cmcc/portal-new') === 0;
    }

    function isOaAuthenticatedUrl(url) {
      try {
        var u = new URL(url);
        if (u.origin !== 'http://oa.hq.cmcc') return false;
        if (u.pathname.indexOf('/portal-new/login') === 0) return false;
        if (u.pathname.indexOf('/portal-new/index') === 0) return true;
        if (u.pathname.indexOf('/portal-new/appCenter') === 0) return true;
        if (u.pathname === '/portal-new/' || u.pathname === '/portal-new') {
          return u.searchParams.get('ticket') === null;
        }
        return false;
      } catch (err) {
        return false;
      }
    }

    // SIMguard 自己会用 Edge 打开一个带 ticket 的 OA 标签页。
    // 不要和它抢同一张一次性票据：等那个标签页完成 SSO 后关掉它，OA 会话 Cookie 会共享给 worker 标签页。
    async function establishOaSession(workerId, knownIds, ssoUrl) {
      if (!chromeApi.tabs.query) {
        await chromeApi.tabs.update(workerId, { url: ssoUrl });
        var fallbackStep = await waitForTab(workerId, function (url) {
          return url.indexOf(OA_PORTAL_PREFIX) === 0 ? 'oa' : null;
        }, 12000);
        if (fallbackStep.kind !== 'oa') throw new Error('OA_TICKET_NOT_ACCEPTED:' + fallbackStep.kind);
        return;
      }

      var start = Date.now();
      var seenPortalTab = false;
      while (Date.now() - start < 12000) {
        var tabs;
        try {
          tabs = await chromeApi.tabs.query({});
        } catch (err) {
          tabs = [];
        }
        var extra = (tabs || []).find(function (tab) {
          if (!tab || tab.id == null || tab.id === workerId || knownIds.has(tab.id)) return false;
          return isSdpPortalTab(tab.url || tab.pendingUrl || '');
        });
        if (extra) {
          seenPortalTab = true;
          var url = extra.url || extra.pendingUrl || '';
          if (url.indexOf('/portal-new/login') >= 0) {
            throw new Error('OA_TICKET_REJECTED');
          }
          if (isOaAuthenticatedUrl(url)) {
            await sleep(400);
            try {
              await chromeApi.tabs.remove(extra.id);
            } catch (removeErr) {
              // ignore
            }
            return;
          }
        } else if (!seenPortalTab && Date.now() - start > 7000) {
          // SIMguard 没有额外弹出标签页时，回退为 worker 自己使用票据。
          break;
        }
        await sleep(200);
      }

      if (seenPortalTab) throw new Error('OA_TICKET_TIMEOUT');

      await chromeApi.tabs.update(workerId, { url: ssoUrl });
      var step = await waitForTab(workerId, function (url) {
        return url.indexOf(OA_PORTAL_PREFIX) === 0 ? 'oa' : null;
      }, 12000);
      if (step.kind !== 'oa') throw new Error('OA_TICKET_NOT_ACCEPTED:' + step.kind);
    }

    // 收尾清理：关掉残留的 SIMguard 自建 OA 标签页，避免抢焦点/留垃圾标签。
    async function closeExtraOaTabs(workerId, knownIds) {
      if (!chromeApi.tabs.query || !chromeApi.tabs.remove) return;
      var tabs;
      try {
        tabs = await chromeApi.tabs.query({});
      } catch (err) {
        return;
      }
      for (var i = 0; i < (tabs || []).length; i++) {
        var tab = tabs[i];
        if (!tab || tab.id == null) continue;
        if (tab.id === workerId || knownIds.has(tab.id)) continue;
        var url = tab.url || tab.pendingUrl || '';
        if (isSdpPortalTab(url)) {
          try {
            await chromeApi.tabs.remove(tab.id);
          } catch (removeErr) {
            // ignore
          }
        }
      }
    }

    async function activateTab(tab) {
      if (!tab || tab.id == null) return;
      try {
        await chromeApi.tabs.update(tab.id, { active: true });
      } catch (err) {
        // ignore activation failures
      }
      if (tab.windowId != null && chromeApi.windows && chromeApi.windows.update) {
        try {
          await chromeApi.windows.update(tab.windowId, { focused: true });
        } catch (err) {
          // ignore focus failures
        }
      }
    }

    async function attemptQuickLogin(tabId, entryUrl) {
      await chromeApi.tabs.update(tabId, { url: entryUrl });
      var start = Date.now();
      while (Date.now() - start < quickTimeoutMs) {
        var tab = await getTab(tabId);
        if (!tab) return false;
        var url = tab.url || tab.pendingUrl || '';
        if (isHomeUrl(url)) {
          // 无效会话会短暂经过 /home 再被 405 打回 micrologin，必须确认首页稳定停留。
          if (homeStabilityMs > 0) await sleep(homeStabilityMs);
          var settled = await getTab(tabId);
          var settledUrl = settled ? (settled.url || settled.pendingUrl || '') : '';
          return isHomeUrl(settledUrl);
        }
        if (isLoginRedirect(url)) return false;
        await sleep(150);
      }
      return false;
    }

    async function runSsoChain(tabId, ssoUrl, knownIds) {
      await establishOaSession(tabId, knownIds, ssoUrl);

      await chromeApi.tabs.update(tabId, { url: OA_APPCENTER_URL });
      var step = await waitForTab(tabId, function (url) {
        if (url.indexOf('oa.hq.cmcc/portal-new/login') >= 0) return 'login';
        return url.indexOf('oa.hq.cmcc/portal-new/appCenter') >= 0 ? 'appcenter' : null;
      }, 12000);
      if (step.kind === 'login') throw new Error('OA_TICKET_REJECTED');
      if (step.kind !== 'appcenter') throw new Error('OA_APPCENTER_FAILED:' + step.kind);

      var oaCapture = await execCapture(tabId, captureOaAppUrl, 3);
      if (!oaCapture || !oaCapture.ok || !oaCapture.url) {
        throw new Error('OA_CAPTURE_FAILED:' + (oaCapture && oaCapture.error || 'unknown'));
      }

      await chromeApi.tabs.update(tabId, { url: oaCapture.url });
      step = await waitForTab(tabId, function (url) {
        return url.indexOf(RMS_MICROPORTAL_MARK) >= 0 ? 'microportal' : null;
      }, 15000);
      if (step.kind !== 'microportal') throw new Error('RMS_SSO_FAILED:' + step.kind);

      var rmsCapture = await execCapture(tabId, captureMicroportalUrl, 3);
      if (!rmsCapture || !rmsCapture.ok || !rmsCapture.url) {
        throw new Error('RMS_CAPTURE_FAILED:' + (rmsCapture && rmsCapture.error || 'unknown'));
      }

      await chromeApi.tabs.update(tabId, { url: rmsCapture.url });
      step = await waitForTab(tabId, function (url) {
        return isHomeUrl(url) ? 'home' : null;
      }, 18000);
      if (step.kind !== 'home') throw new Error('LINGJI_LOGIN_FAILED:' + step.kind);

      return true;
    }

    async function runOpen() {
      setBadge('…');
      var worker = null;
      try {
        worker = await chromeApi.tabs.create({ url: 'about:blank', active: false });
        var entryUrl = await getEntryUrl();
        var quickOk = await attemptQuickLogin(worker.id, entryUrl);
        if (quickOk) {
          await activateTab(worker);
          return { ok: true, mode: 'direct' };
        }

        var knownIds = new Set();
        if (chromeApi.tabs.query) {
          try {
            var beforeTabs = await chromeApi.tabs.query({});
            (beforeTabs || []).forEach(function (tab) {
              if (tab && tab.id != null) knownIds.add(tab.id);
            });
          } catch (err) {
            // ignore snapshot failure
          }
        }

        var sso = await requestSsoUrl();
        if (!sso.ok || !sso.url) {
          throw new Error('HELPER_FAILED:' + (sso.error || 'unknown'));
        }

        await runSsoChain(worker.id, sso.url, knownIds);
        await closeExtraOaTabs(worker.id, knownIds);
        var finalTab = await getTab(worker.id);
        await activateTab(finalTab || worker);
        return { ok: true, mode: 'sso' };
      } catch (err) {
        if (worker && worker.id != null) {
          try {
            await chromeApi.tabs.remove(worker.id);
          } catch (removeErr) {
            // ignore
          }
        }
        try {
          if (openDirect) await openDirect();
        } catch (directErr) {
          // ignore
        }
        return {
          ok: false,
          error: err && err.message ? err.message : String(err),
        };
      } finally {
        setBadge('');
      }
    }

    async function handleDeepLink(tabId, rawUrl) {
      if (tabId == null || !isLingjiDeepLinkUrl(rawUrl)) {
        return { ok: false, error: 'NOT_DEEP_LINK' };
      }
      if (deepLinkRunning.has(tabId)) {
        return { ok: false, error: 'ALREADY_RUNNING' };
      }
      deepLinkRunning.add(tabId);
      setBadge('…');
      var entryUrl = null;
      var knownIds = null;
      try {
        entryUrl = await getEntryUrl();
        var quickOk = await attemptQuickLogin(tabId, entryUrl);
        if (!quickOk) {
          knownIds = new Set();
          if (chromeApi.tabs.query) {
            try {
              var beforeTabs = await chromeApi.tabs.query({});
              (beforeTabs || []).forEach(function (tab) {
                if (tab && tab.id != null) knownIds.add(tab.id);
              });
            } catch (err) {
              // ignore snapshot failure
            }
          }
          var sso = await requestSsoUrl();
          if (!sso.ok || !sso.url) {
            throw new Error('HELPER_FAILED:' + (sso.error || 'unknown'));
          }
          await runSsoChain(tabId, sso.url, knownIds);
          await closeExtraOaTabs(tabId, knownIds);
        }

        var appPath = toAppPath(rawUrl);
        var nav = await execCapture(tabId, navigateSpaToTarget, 3, appPath);
        if (!nav || !nav.ok) {
          throw new Error('SPA_NAVIGATE_FAILED:' + (nav && nav.error || 'unknown'));
        }
        await activateTab((await getTab(tabId)) || { id: tabId });
        return { ok: true, mode: quickOk ? 'direct' : 'sso', url: nav.url };
      } catch (err) {
        if (entryUrl) {
          try {
            await chromeApi.tabs.update(tabId, { url: entryUrl });
          } catch (fallbackErr) {
            // ignore
          }
        }
        return { ok: false, error: err && err.message ? err.message : String(err) };
      } finally {
        deepLinkRunning.delete(tabId);
        setBadge('');
      }
    }

    function openLingji() {
      if (running) return running;
      running = runOpen().then(function (result) {
        running = null;
        return result;
      }, function (err) {
        running = null;
        throw err;
      });
      return running;
    }

    return {
      openLingji: openLingji,
      handleDeepLink: handleDeepLink,
      canHandleDeepLink: isLingjiDeepLinkUrl,
      getEntryUrl: getEntryUrl,
      requestSsoUrl: requestSsoUrl,
    };
  }

  return {
    createAutoLogin: createAutoLogin,
    isHomeUrl: isHomeUrl,
    isLingjiDeepLinkUrl: isLingjiDeepLinkUrl,
    captureOaAppUrl: captureOaAppUrl,
    captureMicroportalUrl: captureMicroportalUrl,
    navigateSpaToTarget: navigateSpaToTarget,
  };
});
