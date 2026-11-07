import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { app } from 'electron'
import {
	TStickerAccount,
	TStickerMime,
	TStickerPayload,
	TStickerRootStatus,
	TStickerScanResult,
	TWechatSticker,
} from './type'

/**
 * fav.archive 是 NSKeyedArchiver 归档的 binary plist。
 * 里面的 cdnurl 是明文 ASCII，所以不用解析 plist 结构，直接把直链抠出来，
 * 省掉一个 plist 解析依赖，也不会因为微信改归档结构就整段失效。
 *
 * 用字符白名单而不是「排除终止符」：binary plist 的字符串后面紧跟长度字节，
 * 里面可能夹控制字符，白名单能天然截断在 URL 结束时。
 */
const STICKER_URL_RE =
	/http:\/\/[A-Za-z0-9._/]+stodownload[A-Za-z0-9._~:/?#@!$&*+,;=%-]*/g

/** 直链里的 m 参数就是表情文件的 md5，收藏列表的去重键 */
const MD5_RE = /[?&]m=([a-f0-9]{32})/

/** 微信数据目录里这些子目录又大又不可能放表情，递归时直接剪掉 */
const SKIP_DIRS = new Set([
	'Message',
	'msg',
	'FileStorage',
	'FileStateSync',
	'Cache',
	'Temp',
	'Video',
	'Image',
	'Attach',
	'attach',
	'Backup',
	'backup',
	'ChatSync',
	'Sync',
	'Hardlink',
	'voip',
	'Avatar',
	'.git',
	'node_modules',
])

/** 微信目录层级最深是 <版本>/<账号hash>/Stickers，留点余量 */
const MAX_DEPTH = 6

/**
 * 单张表情的体积上限。
 * 微信收藏里的动图能到 8~9MB，4MB 会把正常表情误杀；
 * 超大的合集压缩包靠 sniffMime 识别格式时就会被拒掉，不靠体积兜底。
 */
const MAX_STICKER_BYTES = 20 * 1024 * 1024

const DOWNLOAD_TIMEOUT_MS = 15000

/**
 * 候选根目录：mac 走沙盒容器，Windows 走「文档」下的 WeChat Files / xwechat_files。
 * 三个都可能不存在，逐个探测，读不到就跳过。
 */
function getSearchRoots() {
	const home = os.homedir()
	return [
		path.join(
			home,
			'Library/Containers/com.tencent.xinWeChat/Data/Library/Application Support/com.tencent.xinWeChat',
		),
		path.join(app.getPath('documents'), 'WeChat Files'),
		path.join(app.getPath('documents'), 'xwechat_files'),
		path.join(home, 'Documents/WeChat Files'),
		path.join(home, 'Documents/xwechat_files'),
	]
}

async function findFavArchives(roots: string[]) {
	const hits: string[] = []

	const walk = async (dir: string, depth: number) => {
		if (depth > MAX_DEPTH) return

		let entries
		try {
			entries = await fs.readdir(dir, { withFileTypes: true })
		} catch {
			/** 没权限或者目录不存在，静默跳过，不打断其它账号目录 */
			return
		}

		for (const entry of entries) {
			const full = path.join(dir, entry.name)

			if (entry.isDirectory()) {
				if (SKIP_DIRS.has(entry.name)) continue
				await walk(full, depth + 1)
				continue
			}

			if (entry.name === 'fav.archive') {
				hits.push(full)
			}
		}
	}

	for (const root of roots) {
		await walk(root, 0)
	}

	return hits
}

/**
 * 逐个探测根目录。
 *
 * macOS 上「目录在、但读不进去」和「根本没装微信」要给完全不同的提示：
 * 前者是系统隐私设置拦住了（需要完全磁盘访问权限），后者只是让用户先登录微信。
 * 所以这里把存在性和可读性分开记下来。
 */
async function probeRoots(): Promise<TStickerRootStatus[]> {
	const statuses: TStickerRootStatus[] = []

	for (const root of new Set(getSearchRoots())) {
		let exists = false

		try {
			exists = (await fs.stat(root)).isDirectory()
		} catch {
			exists = false
		}

		let readable = false

		if (exists) {
			try {
				await fs.readdir(root)
				readable = true
			} catch {
				/** EPERM/EACCES：多半是系统隐私权限没给 */
			}
		}

		statuses.push({ path: root, exists, readable })
	}

	return statuses
}

/** 从 fetch 回来的字节里认格式，不信任服务端 Content-Type */
function sniffMime(buf: Buffer): TStickerMime | null {
	if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif'
	if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e) return 'image/png'
	if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
	if (
		buf[0] === 0x52 &&
		buf[1] === 0x49 &&
		buf[2] === 0x46 &&
		buf[8] === 0x57 &&
		buf[9] === 0x45
	) {
		return 'image/webp'
	}
	return null
}

/**
 * 扫描本机微信收藏表情，按账号分组。
 *
 * 同一台电脑登录过几个号就有几份 fav.archive，直接合并会让用户看到
 * 「明明是自己的号，怎么导进来 800 多张」——其中一大半是别的号的。
 * 所以这里保留账号维度，由 UI 让用户挑。
 */
export async function scanWechatStickers(): Promise<TStickerScanResult> {
	const roots = await probeRoots()
	const archives = await findFavArchives(
		roots.filter(item => item.readable).map(item => item.path),
	)

	const parsed: Array<{ account: TStickerAccount; own: TWechatSticker[] }> = []

	for (const archive of archives) {
		let raw: string
		try {
			raw = await fs.readFile(archive, 'latin1')
		} catch {
			continue
		}

		/** <账号目录>/Stickers/fav.archive，两层 dirname 就是账号目录 */
		const accountDir = path.dirname(path.dirname(archive))
		const accountId = path.basename(accountDir)

		let lastActive = 0
		try {
			lastActive = (await fs.stat(accountDir)).mtimeMs
		} catch {
			/** 拿不到时间就当最旧，排序时排后面 */
		}

		const own: TWechatSticker[] = []
		const seen = new Set<string>()

		for (const url of raw.match(STICKER_URL_RE) ?? []) {
			const md5 = MD5_RE.exec(url)?.[1]
			if (!md5 || seen.has(md5)) continue
			seen.add(md5)
			/** 数组顺序就是微信收藏面板的顺序，0 是最新收藏 */
			own.push({ md5, url, accountId, favOrder: own.length })
		}

		/** 账号目录的上一层就是微信的数据版本目录，用来区分旧版/新版客户端 */
		const version = path.basename(path.dirname(accountDir))

		parsed.push({
			account: {
				id: accountId,
				archive,
				version,
				count: own.length,
				lastActive,
			},
			own,
		})
	}

	/** 最近活跃的排前面，UI 默认选它 */
	parsed.sort((a, b) => b.account.lastActive - a.account.lastActive)

	/**
	 * 按活跃度从新到旧合并，两个号收藏了同一张时归到更活跃的那个号。
	 * 这样「只导当前账号」拿到的就是它自己完整的份数，不会被旧号截走几张。
	 * favOrder 重新按合并后的顺序编号：账号之间没有可比的收藏时间，
	 * 就按账号活跃度串起来，保证同一个号的相对顺序不变。
	 */
	let favOrder = 0
	const merged = new Map<string, TWechatSticker>()

	for (const { own } of parsed) {
		for (const sticker of own) {
			if (merged.has(sticker.md5)) continue
			merged.set(sticker.md5, { ...sticker, favOrder })
			favOrder += 1
		}
	}

	return {
		accounts: parsed.map(item => item.account),
		stickers: [...merged.values()],
		roots,
		/** 目录都在，但一个都读不进去，才判定是权限问题 */
		needsPermission:
			parsed.length === 0 &&
			roots.some(item => item.exists && !item.readable),
	}
}

/** 下载单个表情原图，失败返回 null 交给上层记一条失败，不抛断整批 */
export async function downloadSticker(
	sticker: TWechatSticker,
): Promise<TStickerPayload | null> {
	try {
		const response = await fetch(sticker.url, {
			signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
		})

		if (!response.ok) return null

		const buf = Buffer.from(await response.arrayBuffer())

		if (buf.length === 0 || buf.length > MAX_STICKER_BYTES) return null

		const mime = sniffMime(buf)
		if (!mime) return null

		return {
			md5: sticker.md5,
			mime,
			data: new Uint8Array(buf),
		}
	} catch {
		/** 超时、网络错误、filekey 过期都归到这里，由 UI 汇总提示 */
		return null
	}
}

/** 限并发批量下载，顺序按传入顺序返回，失败的占位 null */
export async function downloadStickerBatch(
	stickers: TWechatSticker[],
	concurrency = 6,
): Promise<Array<TStickerPayload | null>> {
	const result: Array<TStickerPayload | null> = new Array(stickers.length)
	let cursor = 0

	const worker = async () => {
		while (cursor < stickers.length) {
			const index = cursor
			cursor += 1
			result[index] = await downloadSticker(stickers[index])
		}
	}

	await Promise.all(
		Array.from({ length: Math.min(concurrency, stickers.length) }, worker),
	)

	return result
}
