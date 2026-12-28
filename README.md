# 灵畿快捷入口（Edge 扩展 + Windows 伴侣程序）

一个 Windows Edge（Manifest V3）扩展和本机伴侣程序：

- 登录 SIMguard 后，点击 Edge 工具栏扩展（或按 `Alt+Shift+L`），自动新建并激活一个已登录的灵畿首页标签页。
- 会话失效时，本机伴侣程序让 SIMguard 生成一次性 SSO 票据，扩展在后台自动完成 OA → RMS → 灵畿登录。
- 直接粘贴/打开灵畿深链（`/base/...`、`/subapp/...` 等）时，扩展自动完成登录并用 SPA 方式跳回原地址，不再出现“登录失效”。

> 仓库包含公司内网地址与内部系统说明，建议保持为私有仓库。

## Agent 快速安装（Windows 10/11）

按下面顺序执行即可。文中 PowerShell 变量在**同一个 PowerShell 会话**中定义：

```powershell
$Repo = "$env:USERPROFILE\Documents\lingji_web"
$Ext  = Join-Path $Repo "lingji-quick-open"
```

### 前置条件

- Windows 10/11 x64，已安装 Microsoft Edge。
- 已安装 SIMguard 客户端（默认路径 `C:\Program Files (x86)\eTrust\SdpUI.exe`）。
- 系统自带 Windows PowerShell 5.1；无需管理员权限。
- 可选：Node.js 18+（仅用于运行单元测试）。
- 仓库已包含编译好的 `helper\LingjiQuickOpenHelper.exe`；若缺失，安装脚本会自动调用系统自带的 `csc.exe` 编译。

### 1. 把代码放到 Windows 本地磁盘（不要放在 `\\wsl$` 路径）

```powershell
git clone https://github.com/ytypy/lingji_web.git "$env:USERPROFILE\Documents\lingji_web"
```

没有 git 时，也可以下载仓库 ZIP 并解压到 `%USERPROFILE%\Documents\lingji_web`。
如果使用 `dist\lingji-quick-open.zip`，解压后把 `$Ext` 指向解压出的 `lingji-quick-open` 文件夹（必须直接包含 `manifest.json`）。

### 2. 在 Edge 加载解压缩扩展

1. Edge 地址栏打开 `edge://extensions/`。
2. 打开“开发人员模式”。
3. 点击“加载解压缩的扩展”，选择 `$Ext`（即 `...\lingji-quick-open`，文件夹内必须有 `manifest.json`）。
4. 可选：在工具栏扩展菜单中把“灵畿快捷入口”固定（Pin）。不固定也可以用快捷键 `Alt+Shift+L`。
5. 加载后不要移动/重命名 `$Ext` 文件夹；路径变化会导致扩展 ID 变化，需要重新执行下一步。

### 3. 安装本机伴侣程序（Native Messaging Host）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$Ext\helper\install-helper.ps1"
```

脚本自动完成：

- 如 `LingjiQuickOpenHelper.exe` 不存在，则用
  `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe` 编译 `LingjiQuickOpenHelper.cs`；
- 扫描 `%LOCALAPPDATA%\Microsoft\Edge\User Data\*\Secure Preferences`，找到路径与 `$Ext` 匹配的解压缩扩展 ID；
- 生成 `$Ext\helper\com.lingji.quickopen.helper.json`（已加入 `.gitignore`）；
- 写入注册表 `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.lingji.quickopen.helper`。

预期输出：

```text
Native messaging host installed for extension: <32位扩展ID>
Manifest: C:\Users\<用户名>\Documents\lingji_web\lingji-quick-open\helper\com.lingji.quickopen.helper.json
Registry: HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.lingji.quickopen.helper
```

如果自动识别扩展 ID 失败（例如 Edge 使用了非默认用户数据目录），先在 `edge://extensions/` 复制“灵畿快捷入口”的 32 位 ID，然后执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$Ext\helper\install-helper.ps1" -ExtensionId "<32位扩展ID>"
```

安装脚本要求扩展已经加载；如果改了扩展文件或移动了目录，先在 `edge://extensions/` 点击该扩展的“重新加载”，再重新运行 `install-helper.ps1`。

### 4. 验证安装

1. 在 `edge://extensions/` 确认“灵畿快捷入口”已启用；如果刚更新过文件，点一次“重新加载”。
2. 打开扩展设置页：`edge://extensions/` → 灵畿快捷入口 → 详细信息 → 扩展选项。
   - “自动登录助手”应显示 **已就绪**；
   - “当前入口”应为 `https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/login?appId=CMDEVOPS`。
3. 打开并登录 SIMguard，点击工具栏“灵畿快捷入口”或按 `Alt+Shift+L`：
   - 最终应自动激活新标签页 `https://rdcloud.4c.hq.cmcc/cmdevops-platform-desktop-web/home`；
   - 如当前无会话，扩展会自动调用助手完成 SSO，不需要手动点 OA 菜单。
4. 深链验证：新建标签页并粘贴一个灵畿深链（例如 `/base/cmdevops-code-web/...`），加载完成后地址栏应仍是原深链、页面已登录，不再跳到统一登录页。
5. 可选单元测试（需要 Node.js 18+）：

```powershell
Set-Location $Ext
node --test tests/*.test.cjs
```

预期 23 项测试全部通过。

## 工作方式

```text
打开并登录 SIMguard
        ↓
点击 Edge 扩展（或按 Alt+Shift+L）
        ↓
1. 快速路径：打开灵畿登录入口；/home 稳定停留则直接成功
        ↓ 会话无效
2. 扩展通过 Native Messaging 调用本机伴侣程序
        ↓
3. 伴侣程序向 SIMguard 主窗口发送鼠标消息点击“集中化OA门户”
   SIMguard 生成一次性票据并自行用 Edge 打开 OA 票据标签页
        ↓
4. 扩展等待该 OA 标签页完成认证，关闭它并复用共享 OA Cookie，
   在后台标签页自动完成：
   OA 应用中心 → 研发系统 → RMS 统一门户 → 科研平台开发域 → 灵畿登录 → /home
        ↓
5. 激活最终标签页

直接打开深链时：先按上面流程登录，再用 pushState + popstate（SPA 导航）跳回原深链，
不整页刷新，因此不会丢失内存登录态。
```

## 项目结构

```text
lingji_web/
├── README.md                         # 本文件：Agent 安装指南
├── dist/lingji-quick-open.zip         # 可解压的扩展运行包（不含机器相关配置）
├── docs/superpowers/                  # 设计说明与实现计划
└── lingji-quick-open/                 # Edge 扩展源码与安装辅助文件
    ├── manifest.json
    ├── background.js
    ├── background-core.js
    ├── auto-login-client.js
    ├── lib.js
    ├── content.js
    ├── options.html / options.js
    ├── icons/
    ├── helper/
    │   ├── LingjiQuickOpenHelper.cs
    │   ├── LingjiQuickOpenHelper.exe  # 已编译的伴侣程序（csc 编译）
    │   └── install-helper.ps1         # 安装/注册本机消息宿主
    └── tests/                         # Node 内置测试运行器测试
```

## 故障排查

- **设置页“自动登录助手”显示未就绪/未安装**
  - 确认 `install-helper.ps1` 已成功执行，且注册表项存在：
    ```powershell
    Get-ItemProperty 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.lingji.quickopen.helper'
    ```
  - 检查生成的 `com.lingji.quickopen.helper.json` 中 `allowed_origins` 与 `edge://extensions/` 里的扩展 ID 一致、`path` 指向存在的 exe。
  - 在 `edge://extensions/` 重新加载扩展后再打开设置页。
- **点击扩展后停在统一登录页/回退打开登录入口**
  - 确认 SIMguard 已登录且网络正常。
  - 查看 `C:\Program Files (x86)\eTrust\SdpDbg.log` 末尾是否出现 `click nc resource` 和 `sso :http://oa.hq.cmcc/portal-new/?ticket=...`。
  - 若 SIMguard 窗口布局/日志格式变化，需要调整 `helper\LingjiQuickOpenHelper.cs` 中的布局常量（当前按窗口 270×657、`集中化OA门户` 第二行坐标 90,232）和正则，然后用 README 中的 `csc.exe` 命令重新编译并重新加载扩展。
- **Edge 提示开发者模式扩展**
  - 选择保留/继续启用；不要删除 `lingji-quick-open` 文件夹。
- **企业策略禁止开发人员模式或 Native Messaging**
  - 需要联系 Edge/公司策略管理员调整策略，脚本无法绕过。
- **`codeWarehouseMROverview` 链接显示成别的仓库**
  - 这类页面需要 `codeWarehouseId` 和 `codeWarehouseName` 才能定位仓库；请使用带这两个参数的完整链接。
- **重新打包**
  - `dist\lingji-quick-open.zip` 包含扩展运行文件（含 helper exe 与源码/安装脚本），不包含机器生成的 `com.lingji.quickopen.helper.json`。

## 安全说明

- 伴侣程序只在扩展调用时启动，处理一次请求后退出，不常驻、不监听端口。
- 不保存账号、密码或 Cookie；扩展只在本机 `chrome.storage.local` 保存入口 URL。
- 伴侣程序只模拟点击 SIMguard 的“集中化OA门户”并读取其日志中的一次性票据 URL。
