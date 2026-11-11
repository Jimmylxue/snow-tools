# 微信表情包标注：技术说明

> 本文是功能实现文档，面向后续维护。推文版见 [wechat-sticker-feature.md](./wechat-sticker-feature.md)。

## 需求

截图工具 snow-tool 的标注工具栏新增「表情包」工具，支持把用户微信收藏的表情贴到截图选区上，并可二次拖动、等比缩放、旋转。

## 核心结论

微信没有开放接口读取用户收藏表情，但**收藏表情的原图 URL 以明文形式存在于本机 `Stickers/fav.archive` 中**，可直接下载，无需授权、解密或 hook。

## 数据源

```
~/Library/Containers/com.tencent.xinWeChat/Data/Library/Application Support/
  com.tencent.xinWeChat/<版本>/<账号hash>/Stickers/fav.archive
```

Windows 对应 `Documents/WeChat Files/<wxid>/Stickers/` 或 `xwechat_files/`。

`fav.archive` 是 NSKeyedArchiver 归档的 binary plist，包含字段：

| 字段 | 说明 |
| --- | --- |
| `md5` | 表情文件标识，兼作去重键 |
| `cdnurl` | 腾讯 CDN 直链，含 `filekey` 签名 |
| `customtype` | 表情类型 |
| `type` | 记录类型 |

同目录下的 `Persistence/`、`NonPersistence/` 是加密缓存，`stickers.db` 非标准 SQLite，**本方案均不依赖**。

## 提取方式

binary plist 中的 URL 为明文 ASCII，用正则直接提取，无需 plist 解析依赖：

```ts
const STICKER_URL_RE =
  /http:\/\/[A-Za-z0-9._/]+stodownload[A-Za-z0-9._~:/?#@!$&*+,;=%-]*/g
const MD5_RE = /[?&]m=([a-f0-9]{32})/
```

注意点：

- 用 `latin1` 读文件，避免 UTF-8 解码破坏二进制段
- 正则用字符白名单而非排除终止符，binary plist 字符串后紧跟长度字节，可能夹控制字符

## 目录扫描

递归深度上限 6，跳过 `Message` / `FileStorage` / `Cache` 等大目录。实测微信目录 593 个文件夹，剪枝后扫描耗时 279ms。

## 多账号处理

同一台机器登录过多个微信账号时，每个账号有独立的数据目录和 `fav.archive`。

实测样本：

```
5d2d2b41   725 张   mtime 2026-10-12   ← 当前账号
4d07bbe4   125 张   mtime 2025-02-02   ← 旧账号
合并去重后 848 张
```

实现上按账号分组返回，UI 默认只选最近活跃的账号。合并时按活跃度降序，重复 md5 归属更活跃账号，保证「只导当前账号」能拿到完整份数。

`keepOnlyAccounts()` 支持清理库中属于其它账号的记录，按 md5 反查归属，手动导入（剪贴板/文件）的记录不受影响。

## 权限诊断

macOS 上微信数据位于沙盒容器内，读取需要「完全磁盘访问权限」。

`probeRoots()` 分别记录每个候选根目录的 `exists` 与 `readable`：

- 目录不存在 → 提示「请先登录微信」
- 目录存在但不可读 → 判定权限问题，UI 提供跳转到
  `x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles` 的按钮

## 下载

- 6 并发限流
- 单请求 15s 超时
- 单文件 4MB 上限
- 格式通过魔数判断，不信任 `Content-Type`

实测：40 张耗时 2.6s，848 张约 45s。

体积分布（40 张采样）：

```
P50   36KB   P75  328KB   P90 1922KB   P99 4846KB
848 张估算 ≈ 448MB，15% 超过 1MB
```

## 存储

Dexie（IndexedDB）表 `stickers`：

```ts
type TStickerRecord = {
  id: string          // 微信表情为 md5，手动导入为 uuid
  blob: Blob          // 原图，动图保留完整 GIF
  mime: string
  width: number
  height: number
  addedAt: number
  uses: number        // 按使用频率排序
  source: 'wechat' | 'clipboard' | 'file'
  accountId?: string  // 来源账号，用于清理
}
```

`meta` 表增量维护总体积，避免每次遍历。硬上限 512MB。

## 画布模型

贴纸不能塞进 `TPaintStroke`（一条路径画完即定死），需独立对象数组支持二次变换：

```ts
type TStickerAnnotation = {
  id: string
  src: string        // blob: URL
  x: number
  y: number
  width: number
  height: number
  rotation: number
}
```

绘制绕中心旋转，与 DOM 控制框 `transform-origin: center` 对齐。

图片缓存 `loadStickerImage()` 在解码完成后触发回调补一帧重绘，否则插入瞬间 `drawImage` 拿到的是空图。

贴纸层叠顺序在文字之上（最后绘制）。

## 已知限制

| 限制 | 说明 |
| --- | --- |
| GIF 仅首帧 | 导出为静态 PNG，动图在画布上定格 |
| 剪贴板降级 | macOS 上 `readBuffer('image/gif')` 返回空，退回 `nativeImage` 转 PNG |
| Windows 未实测 | 路径已按两种形态探测，`fav.archive` 存在性待验证 |
| filekey 过期 | 下载失败会计入失败数，下次导入自动重试，已成功的跳过 |

## 未实现

「表情专辑」（整套表情包）不在 `fav.archive` 中，需解析 `StickerStoreData` 与加密的 `stickers.db`，当前未支持。
