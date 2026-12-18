<div align="center">

<img src="public/icon.png" alt="QuotaBar" width="96" height="96">

# AgentQuota (QuotaBar) — Tauri 2 + Rust 跨平台桌面版

**AI 编码 Agent 额度监控工具——Claude Code、Codex、Cursor、Antigravity 等 33 家服务的剩余额度，在系统托盘、顶部灵动岛、屏幕边缘停靠条或桌面卡片上抬眼即见。**

🌐 官网：https://wxw1212.github.io/agent-quota-windows/ · 📦 [下载最新版](https://github.com/wxw1212/agent-quota-windows/releases/latest)

基于开源项目 [QuotaBar](https://github.com/QuotaBar/QuotaBar)（[quota.bar](https://quota.bar/zh/)，作者 [@gentpan](https://github.com/gentpan) · © GiantAccel, LLC，MIT）移植，**v0.7.0 起全面升级为 Tauri 2 + Rust 原生后端**，同时支持 **Windows** 与 **macOS**。

</div>

---

## ✨ 界面预览与核心形态

### 1. 主面板、桌面卡片与设置总览
- **系统托盘下拉面板（372px）**：11 种托盘图标样式（双层分段、双层横条、分段、横条、圆环、柱形、九宫格、电量、仪表、刻度、数字），顶部花费环形卡片、拖拽排序服务商卡片、展开详情、阶梯/连续进度条、匀速节奏刻度。
- **桌面卡片（Desktop Cards）**：支持无限张卡片，7 种样式（大数字、环形仪表、花费趋势、每日对比、服务商网格、紧迫排行、经典）× 3 种尺寸（小/中/大），自由拖拽定位。

<p align="center">
  <img src="docs/screenshots/showcase.png" alt="QuotaBar 主面板与桌面卡片总览" width="90%" />
</p>

### 2. 顶部灵动岛（Top Island）
- 收起时仅显示图标或双侧数字+轮廓流光，悬停或点击平滑展开为经典或宽版面板，支持「额度 / 用量 / 总览」3 页切换与 4 种图表样式。

<p align="center">
  <img src="docs/screenshots/island.png" alt="QuotaBar 顶部灵动岛" width="75%" />
</p>

### 3. 屏幕边缘停靠条（Edge Dock）
- 停靠屏幕左/右侧边缘，平时自动收起不占空间，鼠标悬停滑出服务商圆环条（连续绿→橄榄→琥珀→红 `UsageRamp` 色阶）与独立悬浮详情卡片（展示 5h / 7d 窗口剩余额度与重置倒计时）。

<p align="center">
  <img src="docs/screenshots/edge-dock.jpg" alt="QuotaBar 屏幕边缘停靠条与悬浮详情卡片" width="85%" />
</p>

### 4. 设置中心（33 家服务商 & 统一配置）
- 自动探测本机 Claude Code、Codex CLI、Cursor、Antigravity、GitHub Copilot 等凭证，手动填写的 API Key / Cookie 通过 **Windows DPAPI**（Rust `CryptProtectData`）加密保存，不写入明文配置。

<p align="center">
  <img src="docs/screenshots/settings.png" alt="QuotaBar 设置面板" width="90%" />
</p>

### 5. 用量热力图与 1080px 分享卡片工作室
- Rust `rayon` 多线程并行扫描本机 `~/.claude/projects/**/*.jsonl` 与 `~/.codex/sessions/**/*.jsonl`（精确去重与缓存 token 扣减），支持 11 种货币实时汇率、全年热力图，以及 **白卡 / 黑卡 / 蓝卡** 一键导出或复制到剪贴板。

<p align="center">
  <img src="docs/screenshots/share-studio.png" alt="QuotaBar 分享卡片工作室" width="90%" />
</p>

---

## 🚀 为什么升级为 Tauri 2 + Rust？

| 维度 | 原 Electron 版 | Tauri 2 + Rust 版（v0.7.0） |
| :--- | :--- | :--- |
| **常驻内存** | 多窗口独立 Chromium 进程（~200–400 MB） | 复用系统 WebView2 / WKWebView（**~35–60 MB**） |
| **安装包体积** | ~100 MB+ | **~8–15 MB** |
| **本地日志扫描** | Node.js 单线程同步读取 | Rust `rayon` + `walkdir` 多线程流式解析，零卡顿 |
| **凭证加密** | Electron `safeStorage` | Rust 原生 Win32 DPAPI（`CryptProtectData`） |
| **跨平台构建** | 仅 Windows | **Windows（NSIS）+ macOS（Universal `.dmg`）** |

---

## 📖 快速上手与操作指南

1. **启动与托盘交互**
   - 启动后自动在系统托盘生成实时配额图标，并弹出主面板；**左键点击托盘图标**可随时呼出/收起主面板，**右键**可快速刷新、打开设置或退出。
2. **添加/管理 AI 服务商**
   - 打开「设置 → 服务商」，已安装的本地工具（Antigravity、Claude Code、Codex、Cursor 等）会自动识别；DeepSeek、OpenRouter、SiliconFlow 等可通过 API Key 添加并支持多账号切换。
3. **切换展示形态**
   - 在「设置 → 展示方式」中可随时切换 **仅托盘栏 / 顶部灵动岛 / 屏幕边缘停靠条**，并开启 **桌面卡片**。
4. **本地 JSON API 与代理**
   - 在「设置 → 通用」中可开启本地回环接口 `http://127.0.0.1:6736/v1/limits` 与 `/v1/spend`，并支持系统代理或自定义 HTTP/HTTPS/SOCKS5 代理。

---

## 🛠️ 本地开发与跨平台打包

### 环境要求
- **Node.js** 20+
- **Rust**（`rustup` stable）
- Windows 需内置 WebView2（Win10/11 默认自带）；macOS 需 Xcode Command Line Tools。

### 常用命令

```powershell
# 1. 安装前端依赖
npm install

# 2. Tauri 2 开发模式启动（热重载）
npm run tauri:dev

# 3. 打包当前平台安装包（Windows NSIS / macOS .dmg）
npm run tauri:build
```

> 仓库已配置 GitHub Actions 工作流 [`.github/workflows/build-release.yml`](.github/workflows/build-release.yml)，推送 `v*` 标签或手动触发即可自动构建 **Windows** 与 **macOS Universal（Apple Silicon + Intel）** 安装包。

---

## 📄 开源许可

MIT License（图标与字体沿用原项目 MIT / SIL OFL 1.1 许可）。
