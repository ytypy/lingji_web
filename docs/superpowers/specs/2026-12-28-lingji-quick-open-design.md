# 灵畿快捷入口 Edge 扩展设计

## 目标

登录 simguard 后（或登录过一次灵畿后），点击 Edge 工具栏扩展图标，直接新建一个已登录的灵畿标签页，最终地址为 `https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/home`。

## 现状与约束

- 灵畿前端把用户、租户和请求头放在 `sessionStorage`，新标签默认为空。
- 服务器会话由共享 Cookie 维持；从 OA 进入灵畿的链接形如 `/cmdevops-platform-desktop-web/login?appId=CMDEVOPS&...`，由 `/login` 调用用户信息接口并重建 `sessionStorage`。
- 直接打开 `/home` 在未初始化登录态时会被路由守卫重定向到统一登录页，因此扩展必须打开 `/login?appId=CMDEVOPS` 入口，由前端自动落到 `/home`。
- Edge 扩展不能操作 Windows 上的 simguard 界面；simguard 已建立会话后，扩展负责直达入口。
- 不收集、不上传任何数据；只在本机 `chrome.storage.local` 保存一个入口 URL。

## 方案

1. **点击直达**：工具栏图标（无弹窗）或快捷键 `Alt+Shift+L` 创建新标签，打开已保存入口；无保存时打开默认入口 `/cmdevops-platform-desktop-web/login?appId=CMDEVOPS`。
2. **自动学习入口**：内容脚本在灵畿 `/login` 页面加载时读取 URL，交给后台归一化（校验来源与路径、去掉 `targetUrl` 以确保落到首页）后保存。
3. **设置页**：可查看/修改/恢复默认入口，可一键打开新标签。

## 非目标

- 不自动点击 OA 门户菜单，不模拟 simguard。
- 不保存或复制 `MOSS_SESSION`、access token 等敏感凭证。
- 不修改灵畿页面行为。

## 验收

- 点击扩展图标新建标签，最终停在 `/cmdevops-platform-desktop-web/home`（登录态有效时）。
- 从 OA 登录一次后，设置页显示的入口不再包含 `targetUrl`。
- 非法入口 URL 被拒绝，损坏的存储值回退到默认入口。

## 后续扩展：方案 1（Windows 伴侣程序）

为满足“打开 SIMguard 后不走 OA、点击扩展直接进首页”，增加本机 Native Messaging 伴侣程序 `LingjiQuickOpenHelper.exe`：

1. 扩展先尝试直接入口；失败则通过 `chrome.runtime.sendNativeMessage` 请求伴侣程序。
2. 伴侣程序向 SIMguard 主窗口发送鼠标消息点击“集中化OA门户”，读取 `SdpDbg.log` 新增的 `sso :http://oa.hq.cmcc/portal-new/?ticket=...` 返回给扩展。
3. 扩展在后台标签页依次：票据入口 → OA 应用中心（MAIN world 拦截 `window.open` 点击“研发系统”取得 RMS 票据）→ RMS 统一门户（关闭提示并拦截“科研平台开发域”打开链接）→ 灵畿登录 → `/home`，最后激活该标签页。
4. 关闭 SIMguard 自行拉起的 OA 票据标签页，避免抢占焦点。
5. 失败时回退为直接入口。
