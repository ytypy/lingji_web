importScripts('lib.js', 'background-core.js', 'auto-login-client.js');

(function () {
  'use strict';
  var background = LingjiQuickOpenBackground.createBackground(chrome, LingjiQuickOpen);
  var autoLogin = LingjiQuickOpenAutoLogin.createAutoLogin(chrome, {
    core: LingjiQuickOpen,
    helperName: 'com.lingji.quickopen.helper',
    openDirect: background.openLingjiTab,
  });
  var backgroundWithAuto = LingjiQuickOpenBackground.createBackground(chrome, LingjiQuickOpen, autoLogin);
  backgroundWithAuto.register();
})();
