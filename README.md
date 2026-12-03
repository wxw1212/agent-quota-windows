<div align="center">

<img src="public/icon.png" alt="QuotaBar" width="96" height="96">

# AgentQuota for Windows

**AI 编码 Agent 额度监控工具——Claude Code、Codex、Cursor、Antigravity 等 33 家服务的剩余额度，在 Windows 托盘、顶部灵动岛、屏幕边缘停靠条或桌面卡片上抬眼即见。**

🌐 官网：https://wxw1212.github.io/agent-quota-windows/ · 📦 [下载最新版](https://github.com/wxw1212/agent-quota-windows/releases/latest)

基于开源项目 [QuotaBar](https://github.com/QuotaBar/QuotaBar)（[quota.bar](https://quota.bar/zh/)，作者 [@gentpan](https://github.com/gentpan) · © GiantAccel, LLC，MIT）移植的 Windows 桌面版，复刻原版功能、设计语言与视觉规范。macOS 用户请使用原版。

</div>

---

## 核心功能

- **33 个 AI 编码服务商**：Codex、Claude、Cursor、Kimi Code、z.ai、OpenCode Go、MiniMax、Antigravity、Manus、DeepSeek、Grok、千问、阿里云百炼、火山方舟、智谱 GLM、GitHub Copilot、OpenRouter、小米 MiMo、Qoder、Windsurf、Kiro、Claude Platform、OpenAI API、Trae 国内版、硅基流动、Cline、Kilo Code、Zed、Warp、JetBrains AI、Augment、Amp、Factory Droid。
- **4 种展示形态**：
  - **系统托盘与下拉面板（372px）**：11 种托盘图标样式（双层分段、双层横条、分段、横条、圆环、柱形、九宫格、电量、仪表、刻度、数字），顶部花费环形卡片、拖拽排序服务商卡片、展开详情、阶梯/连续进度条、匀速节奏刻度、点击切换已用/剩余及倒计时/具体时间。
  - **顶部灵动岛（Top Island）**：收起时支持仅显示图标或双侧数字+轮廓流光，悬停/点击平滑展开为经典或 800px 简洁宽版，支持「额度 / 用量 / 总览」3 页切换与 4 种图表样式。
  - **屏幕边缘停靠条（Edge Dock）**：停靠左/右侧边缘，悬停滑出圆环条（连续绿→橄榄→琥珀→红 `UsageRamp` 色阶）+ 独立悬浮详情卡片（支持额度/用量翻转）。
  - **桌面卡片（Desktop Cards）**：支持无限张卡片，7 种样式（大数字、环形仪表、花费趋势、每日对比、服务商网格、紧迫排行、经典）× 3 种尺寸（小/中/大），自由拖拽定位、右键切换样式或置顶。
- **本地会话日志估算与全年热力图**：读取本机 `%USERPROFILE%\.claude\projects\**\*.jsonl` 与 `%USERPROFILE%\.codex\sessions\**\rollout-*.jsonl`（带精确去重与缓存 token 扣减），支持 11 种货币实时汇率、全年热力图、按模型明细及 **1080px 分享卡片工作室**（白卡 / 黑卡 / 蓝卡）。
- **服务状态监控**：读取官方 Statuspage / Google Cloud 编程组件状态与 30 天可用性条。
- **本地安全与开发者接口**：
  - 手动填写的 API Key / Cookie 通过 **Windows DPAPI**（Electron `safeStorage`）加密保存，不写入明文配置文件；无任何遥测。
  - 可开启本地 JSON API：`http://127.0.0.1:6736/v1/limits` 与 `/v1/spend`（仅本机回环访问，无 CORS）。
  - 支持 Windows 系统代理或自定义 HTTP / HTTPS / SOCKS5 代理、全局快捷键（默认 `Ctrl+Alt+Q`）、中英文双语与浅/深色设置窗口。

## 运行与打包

```powershell
# 安装依赖
npm install

# 构建并直接启动 Windows 应用
npm start

# 开发模式（热重载）
npm run dev

# 打包 Windows 安装包（NSIS .exe 与便携版）
npm run dist:win
```

## 更新日志

### v0.6.9（2026-12-03）
- 修复：顶部灵动岛 / 边缘停靠条 / 悬浮卡片的透明区域会挡住下方窗口的点击（例如设置里部分切换按钮点不动）。
- 修复：灵动岛面板、停靠条悬浮卡片在鼠标移开后不会自动收起。
- 修复：边缘停靠条悬浮卡片高度固定导致内容显示不全，现在随额度窗口数量自适应。
- 修复：停靠条在白色背景下出现灰白色阴影底边。
- 优化：设置中分段按钮补齐悬停/按下状态；去掉停靠条把手上的系统提示框。

### v0.6.8（2026-12-02）
- 首个 Windows 版本。

## 开源许可

MIT License（图标与字体沿用原项目 MIT / SIL OFL 1.1 许可）。
