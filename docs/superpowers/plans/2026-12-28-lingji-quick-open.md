# 灵畿快捷入口 Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 点击 Edge 扩展图标即新建一个最终落在 `/cmdevops-platform-desktop-web/home` 的灵畿标签页。

**Architecture:** Manifest V3 扩展。`lib.js` 提供入口 URL 归一化/校验；`background.js` 响应图标点击、快捷键和内容脚本消息；`content.js` 从 `/login` 页面学习入口；`options.html/js` 提供设置页。

**Tech Stack:** 原生 JavaScript、Chrome/Edge Extensions MV3、Node 内置测试运行器。

**Spec:** `docs/superpowers/specs/2026-12-28-lingji-quick-open-design.md`

## Global Constraints

- 仅访问 `https://rdcloud.4c.hq.cmcc/*`。
- 默认入口：`https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login?appId=CMDEVOPS`。
- 保存前必须去掉 `targetUrl` / `targeturl`，保证登录后落到 `/home`。
- 不保存 Cookie、token 或页面数据。

## Review Focus

- 入口 URL 带 `targetUrl` 时是否被移除且其余参数保留。
- 存储值损坏/非本站时是否回退默认入口。
- 后台收到非法学习消息时是否不覆盖已有入口。

---

### Task 1: 入口 URL 核心逻辑

**Files:**
- Create: `lingji-quick-open/lib.js`
- Test: `lingji-quick-open/tests/lib.test.cjs`

**Interfaces:**
- Produces: `LingjiQuickOpen.DEFAULT_ENTRY_URL: string`
- Produces: `LingjiQuickOpen.normalizeEntryUrl(raw: string): string | null`
- Produces: `LingjiQuickOpen.resolveEntryUrl(stored: unknown): string`

- [ ] 写 `tests/lib.test.cjs`，覆盖：默认链接、保留 `appId/tenantId`、移除 `targetUrl`、拒绝非登录路径/非本站/缺 `appId`、损坏存储回退。
- [ ] 运行 `node --test tests/`，确认测试失败（`lib.js` 不存在）。
- [ ] 实现 `lib.js`，导出上述三个成员。
- [ ] 再次运行 `node --test tests/`，确认全部通过。

### Task 2: 扩展主体

**Files:**
- Create: `lingji-quick-open/manifest.json`
- Create: `lingji-quick-open/background.js`
- Create: `lingji-quick-open/content.js`
- Test: `lingji-quick-open/tests/background.test.cjs`

**Interfaces:**
- Consumes: Task 1 的 `DEFAULT_ENTRY_URL`、`normalizeEntryUrl`、`resolveEntryUrl`
- Produces: 点击 `action` 或命令 `open-lingji` 时调用 `chrome.tabs.create`；消息 `learn-entry` 保存入口。

- [ ] 写后台测试，模拟 `chrome` API：点击图标使用已保存入口、无存储使用默认入口、合法 `learn-entry` 写入归一化入口、非法消息不覆盖。
- [ ] 实现 `manifest.json`、`background.js`、`content.js`。
- [ ] 运行后台测试通过，并用 `node -e` 校验 `manifest.json` 可解析。

### Task 3: 设置页与说明/打包

**Files:**
- Create: `lingji-quick-open/options.html`
- Create: `lingji-quick-open/options.js`
- Create: `lingji-quick-open/README.md`
- Create: `dist/lingji-quick-open.zip`

- [ ] 实现设置页：显示当前入口与来源、保存自定义入口（归一化校验）、恢复默认、打开新标签。
- [ ] 编写安装与使用说明。
- [ ] 打包 zip 并运行全部测试与静态检查。
