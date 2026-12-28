(function () {
  'use strict';

  var core = globalThis.LingjiQuickOpen;
  var input = document.getElementById('entryInput');
  var badge = document.getElementById('badge');
  var helperBadge = document.getElementById('helperBadge');
  var message = document.getElementById('message');
  var savedMeta = document.getElementById('savedMeta');
  var saveBtn = document.getElementById('saveBtn');
  var resetBtn = document.getElementById('resetBtn');
  var openBtn = document.getElementById('openBtn');

  function showMessage(text, kind) {
    message.textContent = text || '';
    message.className = 'message' + (kind ? ' ' + kind : '');
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleString('zh-CN', { hour12: false });
    } catch (err) {
      return '';
    }
  }

  function render(entryUrl, savedAt) {
    var normalized = core.normalizeEntryUrl(entryUrl);
    if (normalized) {
      input.value = normalized;
      var isDefault = normalized === core.DEFAULT_ENTRY_URL;
      badge.textContent = isDefault ? '默认入口' : '已记住入口';
      badge.className = 'badge' + (isDefault ? '' : ' learned');
      savedMeta.textContent = savedAt ? '最近更新：' + formatTime(savedAt) : '';
    } else {
      input.value = core.DEFAULT_ENTRY_URL;
      badge.textContent = '默认入口';
      badge.className = 'badge';
      savedMeta.textContent = '';
    }
  }

  async function load() {
    try {
      var result = await chrome.storage.local.get(['entryUrl', 'entryUrlSavedAt']);
      render(result.entryUrl, result.entryUrlSavedAt);
    } catch (err) {
      render('', 0);
      showMessage('读取设置失败：' + err.message, 'error');
    }
  }

  saveBtn.addEventListener('click', async function () {
    var normalized = core.normalizeEntryUrl(input.value);
    if (!normalized) {
      showMessage(
        '入口链接不合法：需要是 https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login 开头且带 appId 的地址。',
        'error'
      );
      return;
    }
    try {
      await chrome.storage.local.set({ entryUrl: normalized, entryUrlSavedAt: Date.now() });
      render(normalized, Date.now());
      showMessage('已保存。', 'ok');
    } catch (err) {
      showMessage('保存失败：' + err.message, 'error');
    }
  });

  resetBtn.addEventListener('click', async function () {
    try {
      await chrome.storage.local.remove(['entryUrl', 'entryUrlSavedAt']);
      render('', 0);
      showMessage('已恢复默认入口。', 'ok');
    } catch (err) {
      showMessage('恢复默认失败：' + err.message, 'error');
    }
  });

  openBtn.addEventListener('click', async function () {
    try {
      var result = await chrome.storage.local.get('entryUrl');
      var url = core.resolveEntryUrl(result.entryUrl);
      await chrome.tabs.create({ url: url });
      showMessage('已在新标签页打开。', 'ok');
    } catch (err) {
      showMessage('打开失败：' + err.message, 'error');
    }
  });

  async function checkHelper() {
    try {
      var response = await chrome.runtime.sendNativeMessage('com.lingji.quickopen.helper', { action: 'ping' });
      if (response && response.ok && response.pong) {
        helperBadge.textContent = '已就绪';
        helperBadge.className = 'badge learned';
      } else {
        helperBadge.textContent = '未就绪';
        helperBadge.className = 'badge';
      }
    } catch (err) {
      helperBadge.textContent = '未安装';
      helperBadge.className = 'badge';
    }
  }

  load();
  checkHelper();
})();
