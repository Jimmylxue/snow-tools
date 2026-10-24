<br>

<div align="center">
  <img width="120" alt="SnowTools" src="https://github.com/user-attachments/assets/d91ce132-a32d-4a22-a7c7-00388eec41ca" />
  <h1>SnowTools</h1>
  <p><strong>轻量、快速、键盘优先的开发者效率工具集</strong></p>

  <p>
    <a href="https://github.com/Jimmylxue/snow-tools/releases"><img src="https://img.shields.io/github/v/release/Jimmylxue/snow-tools?style=flat-square&label=release" alt="release" /></a>
    <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-1f6feb?style=flat-square" alt="platform" />
    <img src="https://img.shields.io/badge/Electron-30-47848f?style=flat-square" alt="electron" />
    <img src="https://img.shields.io/badge/React-18-61dafb?style=flat-square" alt="react" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square" alt="typescript" />
  </p>

  <p>
    <a href="#功能速览">功能</a> ·
    <a href="#快捷键">快捷键</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#开发与构建">开发</a> ·
    <a href="./CHANGELOG.md">更新日志</a>
  </p>
</div>

<br>

**SnowTools** 是一款面向开发者的桌面效率工具集。按下全局快捷键唤起启动器，搜索工具、打开本机应用、顺手算个算式，或者直接输入时间戳、颜色、Base64 等内容立即拿到结果；翻译、截屏、剪贴板、Gitmoji、图床、Hosts、JSON 等常用工具也都收在同一个入口里。

应用常驻菜单栏 / 系统托盘，随用随唤。除翻译、图床和 Hosts 的域名解析外，其余计算与数据都保留在本地。

![SnowTools 主界面](https://github.com/user-attachments/assets/e7fa8b74-8a15-4319-ab67-6d7a7344be49)

https://github.com/user-attachments/assets/34a5f217-7ece-4ea1-b136-8eef449a0031

## 功能速览

| 入口 | 能做什么 |
| --- | --- |
| 🚀 **启动器** | 全局快捷键唤起；搜索工具与 macOS 应用；算式计算；时间戳 / 进制 / 颜色 / Base64 / 哈希即时换算 |
| 🔒 **截屏** | 区域截屏、选区拖动与八向缩放、矩形 / 涂鸦 / 文字 / 马赛克 / 橡皮擦标注、取色、贴图置顶 |
| 📋 **剪贴板** | 文本与图片历史、搜索筛选、收藏、自动清理，数据只保存在本地 |
| 📖 **翻译** | 多语言互译，Enter 翻译，再按 Enter 复制译文 |
| 😜 **Gitmoji** | 关键词搜索 Gitmoji，回车即复制 |
| 🖼 **图床** | 拖拽或选择图片上传（≤ 10 MB），拿到可复制的链接 |
| 🌐 **Hosts** | 多方案管理、条目开关、写入系统 hosts、备份还原、DNS 刷新、导入导出 |
| `{}` **JSON** | 格式化 / 压缩 / 排序 / 缩进、折叠预览、错误定位、转义、生成 TypeScript 类型、历史记录 |
| ⏱ **小工具** | 时间戳、进制、颜色、Base64、哈希（MD5 / SHA-256 / SHA-512）独立窗口 |
| 🔧 **设置** | 自定义全局快捷键、开机自启、释放 macOS 的 `⌘Space` |

## 工具详解

### 🚀 启动器

启动器是所有工具的入口，也是日常使用频率最高的部分：

- **搜索**：输入关键词过滤工具，同时支持搜索 macOS 已安装应用并直接打开。
- **输入即工具**：在搜索框里直接输入内容即可得到结果，回车复制。
  - 算式：`12 * 8`、`(3 + 5) / 2`，支持括号、`^` 乘方、`%` 百分比与 `sqrt` / `abs` / `round` / `min` / `max` 等函数
  - 时间戳：`1716000000`（秒）或 `1716000000000`（毫秒），同时给出本地时间、ISO 8601、相对时间等
  - 进制：`0b1010`、`0o755`、`0xff`，附带字符视图
  - 颜色：`#1E90FF`，输出 HEX / RGB / HSL 与实际色块
  - Base64：`base64 hello`、`unbase64 aGVsbG8=`
  - 哈希：`md5 hello`、`sha256 hello`、`sha512 hello`
- **键盘优先**：方向键在工具网格间移动，`Enter` 打开选中项，`Esc` 逐级返回或收起面板。

### 🔒 截屏

![截屏](https://github.com/user-attachments/assets/5009b978-84d0-4d3f-a4ec-d0b4a91a158b)

https://github.com/user-attachments/assets/871cda24-18cd-4f21-b457-594a0cb0728c

- 框选区域后可拖动整体移动，也可拖拽四角 / 四边手柄八向缩放，选区尺寸实时显示。
- 标注工具：矩形、涂鸦、文字、马赛克、橡皮擦。支持调整颜色、线宽、字号；文字标注可移动、缩放、旋转。
- 鼠标悬停即可查看像素颜色，支持 RGB / HEX 切换并一键复制。
- **贴图**：把选区贴成置顶悬浮窗，可拖动、滚轮缩放。
- `Enter` 保存到剪贴板，`Esc` 取消。支持多显示器与 Retina 高分屏。

### 📋 剪贴板

![剪贴板](https://github.com/user-attachments/assets/bfb44bc6-b41b-43e1-a488-88f8f6ad0437)

- 记录文本与图片的复制历史，支持关键词搜索、按类型筛选、收藏常用内容。
- 文本默认保留 3 天；图片同样保留 3 天，并额外受 **120 MB / 200 张** 上限约束，超出后按时间清理最旧的未收藏项。收藏内容不会被自动清理。
- 图片落盘保存在应用数据目录，数据库中只存元数据，避免占用渲染进程内存。
- 所有数据仅存于本机，不会上传。

### 📖 翻译

![翻译](https://github.com/user-attachments/assets/3535e020-540e-4182-9205-577719a2d04f)

- 选择源语言与目标语言，输入文本后按 `Enter` 翻译。
- 再次按 `Enter` 直接复制译文，适合连续取词。
- 支持语言互换，适合中英日韩等常见语言。

### 😜 Gitmoji

![Gitmoji](https://github.com/user-attachments/assets/d2aeaf81-d788-413f-80fb-f50b5ab509f2)

- 按名称或关键词搜索 Gitmoji。
- 回车复制选中的 emoji，方便直接粘进 commit message。

### 🖼 图床

![图床](https://github.com/user-attachments/assets/bf3d4147-0fa5-42ce-b04b-7de73f8e5372)

- 拖拽或点击选择图片，单张不超过 10 MB。
- 上传成功后自动得到图片链接，点击即可复制。
- 上传走远程服务，请勿上传敏感或违规内容。

### 🌐 Hosts

- 多套 Hosts 方案管理，可新建、复制、重命名、删除，快速切换。
- 每条记录独立启停，支持搜索、备注。
- 一键写入系统 hosts（需要管理员授权），自动备份原始文件，最多保留 20 份备份，可随时还原。
- 检测系统 hosts 是否被外部修改，覆盖前给出提示并自动备份。
- 支持导入 / 导出 hosts 文件、按域名查询解析结果、刷新 DNS 缓存，以及应用后自动刷新 DNS。

### `{}` JSON

- 格式化、压缩、按 key 排序（升序 / 降序）、2 / 4 空格或 Tab 缩进。
- 树形折叠预览，大文件自动关闭折叠以保证流畅度。
- 语法错误定位到行列并高亮，附中文错误说明。
- JSON 字符串转义 / 反转义。
- 从 JSON 生成 TypeScript 类型。
- 保存最近 20 条操作历史，支持打开本地文件（≤ 5 MB）或直接拖入文件，结果可另存为 `.json` / `.ts`。

### ⏱ 独立小工具

时间戳、进制、颜色、Base64、哈希各自拥有独立窗口，输入后实时出结果，每一行结果都可以单独复制：

| 工具 | 示例输入 | 输出 |
| --- | --- | --- |
| 时间戳 | `1716000000` | 本地时间、ISO 8601、日期、时间、时区、相对现在 |
| 进制转换 | `0xff` | 十进制、二进制、八进制、十六进制、字符 |
| 颜色转换 | `#1E90FF` | HEX、RGB / RGBA、HSL、数值 |
| Base64 | `hello` / `aGVsbG8=` | 编码 / 解码结果、字节数、十六进制 |
| 哈希 | `hello` | MD5 / SHA-256 / SHA-512（纯本地计算） |

### 🔧 设置

- 自定义「唤起启动器」与「截屏」两个全局快捷键，注册冲突会给出提示。
- 开机自启开关，登录启动时只保留托盘与快捷键，不弹出面板。
- macOS 专属：一键关闭系统聚焦搜索的 `⌘Space`，把它让给启动器使用。

## 快捷键

| 操作 | macOS | Windows |
| --- | --- | --- |
| 唤起 / 隐藏启动器 | `Command + K` | `Ctrl + K` |
| 直接截屏 | `Command + 2` | `Ctrl + 2` |
| 打开选中项 / 执行 | `Enter` | `Enter` |
| 复制结果 | `Enter` | `Enter` |
| 返回 / 关闭当前窗口 | `Esc` | `Esc` |
| 在工具网格中移动 | 方向键 | 方向键 |

> 以上为生产版本默认值，可在「设置 → 全局快捷键」中修改。开发模式读取 `.env.development`，默认是 `Command + M` / `Ctrl + M` 与 `Command + 3` / `Ctrl + 3`。

## 快速开始

### 安装

前往 [Release 页面](https://github.com/Jimmylxue/snow-tools/releases) 下载对应平台的安装包：

- macOS：`SnowTools-Mac-<version>-Installer.dmg`
- Windows：`SnowTools-Windows-<version>-Setup.exe`

> 最新发布版本为 **v0.1.1**。当前源码还包含尚未发版的新功能（Hosts、JSON、独立小工具等），想第一时间体验可以按下方步骤从源码运行。

### 从源码运行

环境要求：

- **Node.js** ≥ 18（推荐 20 LTS）
- **pnpm** ≥ 8
- **macOS**：安装 Xcode Command Line Tools（编译原生剪贴板监听模块）
- **Windows**：安装 Visual Studio Build Tools（含 C++ 桌面开发负载）

```bash
# 1. 克隆项目
git clone https://github.com/Jimmylxue/snow-tools.git
cd snow-tools

# 2. 安装依赖
pnpm install

# 3. 编译原生剪贴板监听模块（首次运行必须，macOS / Windows）
pnpm prebuild

# 4. 启动开发环境
pnpm dev
```

> `pnpm dev` 不会自动编译原生模块，首次克隆后请先执行 `pnpm prebuild`，否则应用启动时会因为加载不到 `nsevent_listener.node` 而失败。之后只在原生模块源码变更时需要重新编译。

> **依赖管理器说明**：仓库实际使用 pnpm（见 `pnpm-lock.yaml`），但 `package.json` 的 `packageManager` 字段仍是历史遗留的 yarn 配置，较新版本的 pnpm 会据此拒绝执行命令。可以临时使用 `COREPACK_ENABLE_STRICT=0 pnpm install`，或把该字段改成 pnpm 版本后再正常使用。

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 以 development 配置启动开发环境 |
| `pnpm dev:prod` | 以 production 配置启动开发环境（用于验证线上默认值） |
| `pnpm prebuild` | 单独编译原生剪贴板监听模块 |
| `pnpm lint` | ESLint 检查（零警告） |
| `pnpm commit` | 使用 Commitizen 按 Conventional Commits 规范提交 |
| `pnpm release` | 使用 standard-version 生成版本号与 CHANGELOG |
| `pnpm build` | 类型检查 + 构建 + 通过 electron-builder 打包 |
| `pnpm preview` | 预览 Vite 构建产物 |

## 开发与构建

### 配置文件

环境变量位于 `.env.development` 与 `.env.production`：

```bash
VITE_APP_API_BASE_URL=...          # 翻译等接口地址
VITE_APP_API_WSL_BASE_URL=...      # 图床上传接口地址
VITE_APP_MAC_OPEN_HOT_KEY=...      # 默认唤起快捷键（macOS）
VITE_APP_WINDOWS_OPEN_HOT_KEY=...  # 默认唤起快捷键（Windows）
VITE_APP_MAC_CAPTURER_HOT_KEY=...  # 默认截屏快捷键（macOS）
```

修改默认快捷键时记得同时更新两个环境文件；用户已在设置中自定义的值保存在 `localStorage`，会优先于环境变量。

### 打包

```bash
pnpm build
```

流程为 `tsc` 类型检查 → `vite build` → `electron-builder`，产物输出到 `release/<version>/`。

注意事项：

- `electron-builder.json5` 中固定了 macOS 签名证书（`mac.identity`）并开启了 `forceCodeSigning: true`，在没有对应证书的机器上打包会直接失败，需按自己的证书调整该配置。
- 原生模块会通过 `extraResources` 一并打进安装包。`pnpm build` 会自动先执行 `prebuild`，请留意这一步是否编译成功。
- 支持 macOS（dmg）、Windows（nsis）、Linux（AppImage）三种构建目标；macOS 与 Windows 为当前主要验证平台。

## 项目结构

```text
snow-tools/
├── electron/                  # 主进程
│   ├── biz/                   # 业务能力：应用搜索、剪贴板、Hosts、JSON、开机自启、Spotlight
│   ├── config/                # 全局快捷键与系统托盘
│   ├── constant/              # 主进程常量
│   ├── ipc/                   # 屏幕等 IPC 封装
│   ├── modules/               # 原生模块（macOS NSEvent / Windows 监听）
│   ├── router/                # 各功能窗口的创建与路由
│   ├── utils/                 # 截图、存储、显示器等工具
│   ├── main.ts                # 主进程入口
│   └── preload.ts             # 预加载脚本
├── src/                       # 渲染进程
│   ├── api/                   # 翻译、图床接口
│   ├── assets/                # 图标与图片
│   ├── components/            # 通用组件与 shadcn/ui 组件
│   ├── hooks/                 # IPC、剪贴板、本地数据库
│   ├── pages/                 # 各功能页面（base / capturer / jsonTool / hosts ...）
│   ├── store/                 # MobX 状态
│   └── utils/                 # 渲染进程工具函数
├── public/                    # 托盘图标等静态资源
├── electron-builder.json5     # 打包配置
└── vite.config.ts             # Vite + Electron 构建配置
```

## 技术栈

- **运行时**：Electron 30、Node.js
- **界面**：React 18、TypeScript 5、Tailwind CSS、shadcn/ui、Radix UI、lucide-react、cmdk
- **状态与数据**：MobX、TanStack Query、Dexie（IndexedDB）
- **构建**：Vite 5、electron-builder、node-gyp / node-addon-api
- **工程化**：ESLint、Husky、commitlint、Commitizen、standard-version

## 权限与隐私

### macOS

| 权限 | 用途 | 未授权时 |
| --- | --- | --- |
| 辅助功能 | 监听全局复制事件，记录剪贴板历史 | 剪贴板页面会提示手动申请 |
| 屏幕录制 | 截取屏幕画面 | 无法截屏，应用会引导前往系统设置 |
| 管理员授权 | 写入 `/etc/hosts` | 仅影响 Hosts 写入与 DNS 刷新，每次操作时弹窗申请 |

- 开发模式下，截屏权限属于**启动 `pnpm dev` 的终端**：需要在「系统设置 → 隐私与安全性 → 屏幕录制」中勾选该终端，然后重启 `pnpm dev`。
- 如果系统设置里已勾选却仍无法截屏，应用提供了清除旧授权记录的入口（签名证书更换后可能出现该问题）。

### Windows

- 修改 hosts 需要管理员权限，会弹出 UAC 确认；DNS 刷新通常无需提权，失败时会再申请一次。
- 剪贴板监听使用原生模块，首次运行前需完成 `pnpm prebuild`。

### 隐私

- 剪贴板历史、图片、Hosts 方案、JSON 历史均只保存在本机。
- 翻译内容会发送到翻译接口；图床图片会上传到远程服务；Hosts 的域名查询会向 DNS 服务器发起请求。除此之外没有数据上报。
- Hosts 写入前会自动备份原始文件，可随时还原。

## 常见问题

**按快捷键没有反应？**
快捷键可能被其他应用占用。打开「设置 → 全局快捷键」重新录制一个组合键，注册失败时界面会有提示。

**剪贴板不记录内容？**
macOS 需要在「系统设置 → 隐私与安全性 → 辅助功能」中允许 SnowTools，授权后重启应用。

**截屏黑屏或提示没有权限？**
在「系统设置 → 隐私与安全性 → 屏幕录制」中允许 SnowTools；开发模式下请授权运行 `pnpm dev` 的终端。

**Hosts 写入失败？**
确认在管理员授权弹窗中点了允许；部分安全软件会拦截对系统 hosts 的写入，需要临时放行。

**`pnpm prebuild` 编译失败？**
先确认已安装 Xcode Command Line Tools（macOS）或 Visual Studio Build Tools（Windows），以及 Python 3。`.npmrc` 中的 `python` 指向本机 Python 解释器，换机器时需按实际路径修改。

**开发环境打不开开机自启？**
开发环境注册的是 Electron 本身，只有在打包安装后才可设置开机自启，这是预期行为。

**应用启动后没有窗口？**
应用默认常驻托盘，使用快捷键唤起；开机自启场景下会静默启动，只保留托盘与快捷键。

## 贡献

欢迎任何形式的贡献：提交 issue、发起 pull request，或直接反馈使用体验。

1. Fork 并创建特性分支：`git checkout -b feat/your-feature`
2. 提交前运行 `pnpm lint` 保证零警告
3. 使用 `pnpm commit` 按 Conventional Commits 规范提交
4. 发起 Pull Request，并描述改动内容与验证方式

## 联系

- 邮箱：[1002661758@qq.com](mailto:1002661758@qq.com)
- GitHub：[@Jimmylxue](https://github.com/Jimmylxue)
- 问题反馈：[Issues](https://github.com/Jimmylxue/snow-tools/issues)
- 更新日志：[CHANGELOG.md](./CHANGELOG.md)

## 致谢

- 组件库：[shadcn/ui](https://ui.shadcn.com/)
- 图标：[lucide](https://lucide.dev/)
- 翻译服务：百度翻译

## License

本项目暂未声明开源许可证，如需商用或二次分发请先联系作者。
