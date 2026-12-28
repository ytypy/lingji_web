(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LingjiQuickOpenBackground = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createBackground(chromeApi, core, autoLogin) {
    async function getEntryUrl() {
      const result = await chromeApi.storage.local.get('entryUrl');
      return core.resolveEntryUrl(result && result.entryUrl);
    }

    async function openLingjiTab() {
      const url = await getEntryUrl();
      return chromeApi.tabs.create({ url: url });
    }

    function openLingji() {
      if (autoLogin && typeof autoLogin.openLingji === 'function') {
        return autoLogin.openLingji();
      }
      return openLingjiTab();
    }

    async function handleMessage(message, sender) {
      if (message && message.type === 'deep-link') {
        if (autoLogin
          && autoLogin.handleDeepLink
          && autoLogin.canHandleDeepLink
          && autoLogin.canHandleDeepLink(message.url)
          && sender
          && sender.tab
          && sender.tab.id != null) {
          Promise.resolve(autoLogin.handleDeepLink(sender.tab.id, message.url)).catch(function () {});
          return { ok: true, accepted: true };
        }
        return { ok: false, ignored: true };
      }

      if (!message || message.type !== 'learn-entry') {
        return { ok: false, ignored: true };
      }

      const normalized = core.normalizeEntryUrl(message.url);
      if (!normalized) {
        return { ok: false };
      }

      const result = await chromeApi.storage.local.get('entryUrl');
      const current = core.resolveEntryUrl(result && result.entryUrl);
      if (current === normalized) {
        return { ok: true, unchanged: true, entryUrl: normalized };
      }

      await chromeApi.storage.local.set({
        entryUrl: normalized,
        entryUrlSavedAt: Date.now(),
      });
      return { ok: true, unchanged: false, entryUrl: normalized };
    }

    function reportError(err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[灵畿快捷入口]', err);
      }
    }

    function register() {
      chromeApi.action.onClicked.addListener(function () {
        Promise.resolve(openLingji()).catch(reportError);
      });

      if (chromeApi.commands && chromeApi.commands.onCommand) {
        chromeApi.commands.onCommand.addListener(function (command) {
          if (command === 'open-lingji') {
            Promise.resolve(openLingji()).catch(reportError);
          }
        });
      }

      chromeApi.runtime.onMessage.addListener(function (message, sender, sendResponse) {
        handleMessage(message, sender)
          .then(sendResponse)
          .catch(function (err) {
            reportError(err);
            sendResponse({ ok: false });
          });
        return true;
      });
    }

    return {
      getEntryUrl: getEntryUrl,
      openLingjiTab: openLingjiTab,
      openLingji: openLingji,
      handleMessage: handleMessage,
      register: register,
    };
  }

  return {
    createBackground: createBackground,
  };
});
