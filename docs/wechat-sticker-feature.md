# 我给截图工具加了「微信表情包」标注，顺手把微信收藏的 725 张表情全扒出来了

> 一句话总结：微信没有任何开放接口能读用户收藏的表情，但**本机已经躺着 725 个 CDN 直链**——不需要授权、不需要解密、不需要 hook。

## 起因

我的开源截图工具 snow-tool 想做一件事：截图后能贴表情包。

需求很朴素 —— 截了个报错图，想在上面盖一张「就这？」的熊猫头。但这里有个前提问题：

> 用户的表情包从哪来？

答案显然是他微信里的收藏。所以第一个念头是：**让用户绑定微信，授权后拉取收藏表情**。

## 第一版判断：这条路走不通（这个判断是对的）

我把所有可能的通道列了一遍：

| 通道 | 能不能拿到个人收藏表情 |
| --- | --- |
| 微信开放平台网站授权（扫码登录） | ❌ 只返回 openid / 昵称 / 头像 |
| 公众号、小程序接口 | ❌ 素材库是运营方自己的 |
| 企业微信会话存档 | ❌ 企业环境，不覆盖个人号表情 |
| 微信 Mac/Windows 客户端 | ❌ 没有公开 API |

结论：**「点一下授权，自动拉取收藏表情」在微信生态里不存在。**

于是退而求其次，设计了三条降级路径：剪贴板导入、扫描本地目录、文件夹拖入。

## 转折：被用户按在地上摩擦

我把方案交出去之后，用户回了一句：

> 「我电脑有个软件叫『导出微信表情包』，人家就能做到获取登录用户收藏的表情包，为什么我们不行？」

这个反问是对的。我当时把「扫描本地目录」估成了 60% 成功率、只能做兜底。

于是我不猜了，直接上机验证。

## 实测：真相在 fav.archive 里

打开 macOS 的微信沙盒目录：

```
~/Library/Containers/com.tencent.xinWeChat/Data/Library/Application Support/
  com.tencent.xinWeChat/<版本号>/<账号 hash>/Stickers/
    ├── fav.archive      ← 352KB，收藏列表
    ├── Persistence/     ← 1394 个密文文件
    ├── NonPersistence/  ← 5554 个文件
    └── stickers.db      ← 不是 SQLite，校验和都不对
```

第一眼看 `Persistence/` 那 1394 个文件：首字节统一是 `0x46`，明显加密过。如果目标目录在这里，那就得做解密，工作量直接翻倍。

但 `fav.archive` 不一样。`file` 命令告诉我它是 `bplist`（binary plist），`plutil` 能直接转成 XML：

```bash
plutil -convert xml1 -o /tmp/fav.xml fav.archive
```

解析出来 **725 条记录**，每条长这样：

```json
{
  "md5": "f958f934965544b10fc19f5f0d0fed1c",
  "cdnurl": "http://wxapp.tc.qq.com/262/20304/stodownload?m=f958f934...&filekey=...",
  "customtype": "2",
  "type": "2"
}
```

**md5 和完整 CDN 直链，全是明文。**

那就直接 curl 那个地址试试：

```bash
$ curl -o test.bin -w "%{http_code} %{size_download}\n" "<上面那个URL>"
200 3530301

$ file test.bin
GIF image data, version 89a, 400 x 400
```

**HTTP 200，返回的是原图，还是 400×400 的动图。**

批量抽 12 条验证：**12/12 全部成功**，格式是 GIF / PNG / JPEG 混合。

我完全想错了。**收藏表情的原图根本不在本地加密目录里，在腾讯 CDN 上。** 本地那个 `fav.archive` 只是把「我收藏了哪些」的索引留在那儿了。

## 那个软件的原理

所谓「获取登录用户收藏的表情」，本质是：

1. 找到本机微信数据目录
2. 读 `Stickers/fav.archive`
3. 按里面的 md5 + cdnurl 下载，或者解密本地缓存

它**不需要任何授权**，因为它读的是「用户已经在这台电脑上登录过的微信留下的本地数据」。这就是为什么它必须要求「本机装过微信并且登录过」——换台电脑，一条都拿不到。

关键洞察：**没有授权接口 ≠ 拿不到数据。** 数据早就在本地明文躺着了，只是没人告诉你它在哪。

## 实现：零依赖，不上 plist 解析库

binary plist 里的 URL 是明文 ASCII，正则直接抠，不需要引入 `bplist-parser`：

```ts
const STICKER_URL_RE =
  /http:\/\/[A-Za-z0-9._/]+stodownload[A-Za-z0-9._~:/?#@!$&*+,;=%-]*/g
const MD5_RE = /[?&]m=([a-f0-9]{32})/

export async function scanWechatStickers(): Promise<TStickerScanResult> {
  const archives = await findFavArchives()
  const merged = new Map<string, TWechatSticker>()

  for (const archive of archives) {
    // latin1 读，避免 UTF-8 解码把二进制段弄坏
    const raw = await fs.readFile(archive, 'latin1')

    for (const url of raw.match(STICKER_URL_RE) ?? []) {
      const md5 = MD5_RE.exec(url)?.[1]
      if (!md5 || merged.has(md5)) continue
      merged.set(md5, { md5, url })
    }
  }

  return { stickers: [...merged.values()] }
}
```

几个必须做的细节：

**1. 目录递归要剪枝**

微信数据目录下 593 个文件夹，不剪枝慢得离谱。`Message` / `FileStorage` / `Cache` 这些又大又不可能放表情，直接跳过。剪完之后 **279ms 扫完**。

**2. 格式靠魔数判断，不信 Content-Type**

服务端返回的 `Content-Type` 不可靠，直接看字节头：

```ts
function sniffMime(buf: Buffer): TStickerMime | null {
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif'
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e) return 'image/png'
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  // ...
}
```

**3. 限并发**

6 并发，实测 40 张耗时 2.6 秒，848 张约 45 秒。

## 挖出来的第二个坑：848 ≠ 725

功能上线后用户反馈：

> 「一口气能导入 800 多个，但是我只想要我自己收藏的。」

查了一下，**这台机器上有两个微信号的数据目录**：

```
5d2d2b41   725 张   最后活跃 2026-10-12   ← 当前号
4d07bbe4   125 张   最后活跃 2025-02-02   ← 一年多前的旧号
```

`848 = 725 + 125 - 2`（两个号碰巧收藏了同样的 2 张）。

我第一版写的是「合并所有账号」，所以旧号残留的 125 张也一起进来了。

修复方案不是简单地按时间挑一个 —— 而是把账号维度透出到 UI：

```
[✓] 5d2d2b41f25a  最近使用    725 张
    旧版微信 · 2026/10/12
[ ] 4d07bbe4fcf6              125 张
    旧版微信 · 2025/2/2
```

默认只勾最近活跃的那个号。合并时也按活跃度排序，重复收藏的表情归给更活跃的账号，这样「只导当前号」拿到的是完整的 725 张，不会被旧号截走。

教训：**「多账号」这种边界情况，不要等到用户来报告才想。**

## 画布这边的坑：贴纸不是笔画

我原来的标注模型是 `TPaintStroke`——一条路径画完就定死。涂鸦、马赛克、橡皮擦共用这个结构。

但表情贴纸需要：**事后拖动、等比缩放、旋转**。塞进笔画数组里就改不动了。

所以要单独开一个对象数组：

```ts
export type TStickerAnnotation = {
  id: string
  src: string       // blob: URL，画布和 DOM 控制框共用同一份图
  x: number
  y: number
  width: number
  height: number
  rotation: number  // 绕中心顺时针
}
```

绘制时绕中心旋转，和 DOM 控制框的 `transform-origin` 严格对齐：

```ts
ctx.translate(sticker.x + sticker.width / 2, sticker.y + sticker.height / 2)
ctx.rotate((sticker.rotation * Math.PI) / 180)
ctx.drawImage(image, -sticker.width / 2, -sticker.height / 2, sticker.width, sticker.height)
```

**还有一个必须处理的时序问题**：`new Image()` 没 load 完就 `drawImage`，画出来是空的。用户贴上去的瞬间什么都看不到，会以为功能坏了。

所以图片要缓存 + 解码完成后补一帧重绘：

```ts
export function loadStickerImage(src: string, onReady?: () => void) {
  const cached = stickerImages.get(src)
  if (cached) {
    if (cached.complete && cached.naturalWidth > 0) onReady?.()
    else if (onReady) cached.addEventListener('load', onReady, { once: true })
    return cached
  }
  const image = new Image()
  if (onReady) image.addEventListener('load', onReady, { once: true })
  image.src = src
  stickerImages.set(src, image)
  return image
}
```

## 存储：为什么用 IndexedDB 而不是落盘

截图剪贴板那边我是把图片写到磁盘的，因为一张 Retina 截图动辄几 MB，攒几十张就是几百 MB 常驻内存。

但表情图不一样，**P50 只有 36KB**，用 Dexie 存 Blob 完全扛得住，还省了路径管理。

不过体积上限必须设——采样 40 张的分布：

```
P50   36KB
P75  328KB
P90 1922KB
P99 4846KB
848 张估算 ≈ 448MB
```

15% 的表情超过 1MB（都是动图）。所以加了 512MB 的硬上限，超了就停下来让用户清理。

## 三个必须说清楚的限制

**1. GIF 贴进截图只有一帧**

导出是静态 PNG。动图在面板里会动，贴到画布就定格成当前帧。要做真动图得另加 GIF/WebP 编码输出，那是另一个量级的活。

**2. 剪贴板导入在 macOS 上会降级**

实测 `clipboard.readBuffer('image/gif')` 在 Electron 30 上返回空。最终还是会退回 `nativeImage` 转 PNG，只剩首帧。要完整动图只能走 CDN 那条路。

**3. Windows 路径没实机验证**

代码里按 `Documents/WeChat Files\<wxid>\` 和 `xwechat_files\` 两条探测，但 Win 版是否真有 `fav.archive` 得实测。扫不到时会提示「没找到微信数据，请先登录微信」，不会静默失败。

## 最后

整件事的复盘：

- 我一开始的判断是「官方没接口 → 做不到」，这个判断没错
- 但**「做不到」和「拿不到」是两件事**。数据不一定在 API 后面，可能就在磁盘上摊着
- 用户的反问是有效信息。"人家能做" 这句话背后，通常意味着技术路径已经被验证过，只是你不知道

现在这个功能在 snow-tool 里跑着，打开截图 → 表情面板 → 一键导入 → 725 张收藏表情十几秒到手机。

比起身去微信里一张张右键保存，快了一点点。

---

*技术栈：Electron 30 + React 18 + Dexie + Canvas 2D，零额外依赖。*
