# 灵畿快捷入口（Edge 扩展 + Windows 伴侣程序）

打开并登录 SIMguard 后，点击 Edge 工具栏的扩展图标（或按 `Alt+Shift+L`），自动新建一个已登录的灵畿标签页，最终停在：

`https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/home`

## 工作方式

```text
打开并登录 SIMguard
        ↓
点击 Edge 扩展
        ↓
1. 先尝试直接打开灵畿登录入口（已有会话时 1~2 秒进入 /home）
        ↓ 会话不存在/已过期
2. 扩展通过本机消息通道调用 Windows 伴侣程序
        ↓
3. 伴侣程序让 SIMguard 生成一次性 SSO 票据（SIMguard 同时会自己用 Edge 打开带票据的 OA 标签页）；
        ↓
4. 扩展等待 SIMguard 的 OA 标签页完成票据认证、关闭该标签页，并复用共享的 OA 会话 Cookie，在后台标签页自动完成：
     OA 应用中心 → 研发系统 → RMS 统一门户 → 科研平台开发域 → 灵畿登录 → /home
        ↓
5. 激活最终标签页（不抢占票据、不留下多余 OA 标签页）
```

如果伴侣程序不可用，扩展会回退为“直接打开灵畿登录入口”。如果此时没有有效会话，需要按原路径从 OA 进入一次。

### 直接粘贴/打开深链

直接复制任意灵畿深链（如 `/base/cmdevops-code-web/...`、`/subapp/...`）在新标签页打开时：

1. 扩展在页面加载前拦截，记录目标地址；
2. 复用上文“已有会话直达 / 会话失效自动 SSO”流程完成登录，落到已登录页面；
3. 用 SPA 导航（`pushState` + `popstate`）跳回原始目标地址，避免整页刷新再次丢失 `sessionStorage` 登录态。

注意：部分灵畿链接（例如 `codeWarehouseMROverview`）的业务页面还需要 `codeWarehouseId`、`codeWarehouseName` 参数才能定位到具体仓库；如果复制的链接本身缺少这两个参数，登录问题解决后页面可能显示默认/上次仓库。可从正常页面地址栏复制带 `codeWarehouseId=...&codeWarehouseName=...` 的完整链接。

## 目录结构

- `manifest.json`：MV3 清单，申请 `storage`、`scripting`、`nativeMessaging` 权限，以及 `rdcloud.4c.hq.cmcc`、`oa.hq.cmcc`、`rms.hq.cmcc` 主机权限。
- `background.js`：Service Worker 入口，装配后台逻辑。
- `background-core.js`：点击图标、快捷键、入口学习消息处理。
- `auto-login-client.js`：快速路径 + 伴侣程序调用 + 后台自动登录流程。
- `lib.js`：入口 URL 校验与归一化（移除 `targetUrl`、`t`）。
- `content.js`：拦截直接打开的灵畿深链；记录灵畿登录入口。
- `options.html` / `options.js`：设置页（入口管理 + 伴侣程序状态检测）。
- `helper/LingjiQuickOpenHelper.cs`：伴侣程序源码（C#，.NET Framework，无需额外安装）。
- `helper/LingjiQuickOpenHelper.exe`：编译后的伴侣程序。
- `helper/install-helper.ps1`：编译（如需要）并注册本机消息宿主；自动识别扩展 ID。
- `helper/com.lingji.quickopen.helper.json`：安装脚本在目标机器上生成的清单（不入库）。
- `tests/`：Node 内置测试运行器测试。

## 安装

仓库根目录的 [`../README.md`](../README.md) 是给 Agent 使用的完整 Windows 安装指南，按其中的步骤执行即可，核心只有两步：

1. 在 Edge `edge://extensions/` 开启开发人员模式并加载本目录（包含 `manifest.json` 的 `lingji-quick-open` 文件夹）。
2. 在 PowerShell 中执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "<仓库目录>\lingji-quick-open\helper\install-helper.ps1"
```

`install-helper.ps1` 会自动：

- 在 `LingjiQuickOpenHelper.exe` 缺失时用 `csc.exe` 编译 `LingjiQuickOpenHelper.cs`；
- 从 Edge 的 `Secure Preferences` 中自动识别当前解压缩扩展的 ID；
- 生成本机的 `com.lingji.quickopen.helper.json`；
- 写入 `HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.lingji.quickopen.helper`。

如果自动识别失败，可从 `edge://extensions/` 复制扩展 ID 并传入：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "<仓库目录>\lingji-quick-open\helper\install-helper.ps1" -ExtensionId "<32位扩展ID>"
```

重新编译 C# 源码的命令：

```powershell
C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:exe /out:"<仓库目录>\lingji-quick-open\helper\LingjiQuickOpenHelper.exe" "<仓库目录>\lingji-quick-open\helper\LingjiQuickOpenHelper.cs"
```

## 使用

1. 打开并登录 SIMguard。
2. 点击工具栏上的“灵畿快捷入口”图标，或按 `Alt+Shift+L`。
3. 等待 1~4 秒，新标签页会激活并停在 `/cmdevops-platform-desktop-web/home`。
4. 可在扩展设置页查看：
   - 自动登录助手状态（已就绪 / 未安装）；
   - 当前入口链接；可恢复默认或手动修改。

## 安全与限制

- 伴侣程序只在点击扩展时由 Edge 启动，执行一次请求后退出，不常驻、不监听端口。
- 它不保存账号、密码或 Cookie；只是模拟点击 SIMguard 的“集中化OA门户”资源，让 SIMguard 按正常流程生成一次性 SSO 票据。
- 自动登录高度依赖当前 SIMguard 界面布局（窗口 270×657 下“集中化OA门户”位于第二行）和 `SdpDbg.log` 日志格式；SIMguard 升级后可能需要调整伴侣程序。
- 如果 SIMguard 未登录/未连接，或伴侣程序找不到票据，扩展会回退到直接打开登录入口。
- Edge 企业策略禁止开发人员模式/本机消息宿主时，需要联系管理员调整策略或换用企业发布方式。

## 开发与测试

```bash
cd lingji-quick-open
node --test tests/*.test.cjs
```

测试覆盖：

- 入口 URL 归一化/校验（去 `targetUrl`、`t`，拒绝非本站/非登录路径）；
- 后台消息与图标点击；
- 快速路径、完整 SSO 链路、SIMguard 额外 OA 标签页清理、失败回退。
