import { clipboard, ipcMain } from 'electron'
import { downloadStickerBatch, scanWechatStickers } from './core'
import {
	TStickerMime,
	TStickerPayload,
	TStickerScanResult,
	TWechatSticker,
} from './type'

/**
 * 上一次扫描结果缓存在这里。
 * 渲染层分批取图时只传 md5，不再重复走一遍文件系统扫描。
 */
let scanned: TWechatSticker[] = []

/**
 * 剪贴板里可能同时存在多种图片表示，按保真度从高到低取。
 * macOS 的 NSPasteboard 用的是 UTI，所以 gif 那一路要同时试 UTI 名字，
 * 但 readBuffer 在 mac 上对图片经常返回空，最终还是 nativeImage 兜底。
 */
const CLIPBOARD_MIME_CANDIDATES: string[] = [
	'image/gif',
	'com.compuserve.gif',
	'image/webp',
	'org.webmproject.webp',
	'image/png',
	'public.png',
	'image/jpeg',
	'public.jpeg',
]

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
 * 从剪贴板取一张图。
 * macOS 上 readBuffer('image/png') 经常返回空，所以最后一定退回 nativeImage，
 * 否则「复制了表情却导入失败」会变成查不出来的偶发 bug。
 */
function readClipboardImage(): TStickerPayload | null {
	const formats = clipboard.availableFormats()

	for (const mime of CLIPBOARD_MIME_CANDIDATES) {
		if (!formats.includes(mime)) continue

		const buf = clipboard.readBuffer(mime)
		if (!buf || buf.length === 0) continue

		const sniffed = sniffMime(buf)
		if (!sniffed) continue

		return {
			md5: `clipboard-${Date.now()}`,
			mime: sniffed,
			data: new Uint8Array(buf),
		}
	}

	const image = clipboard.readImage()
	if (image.isEmpty()) return null

	const png = image.toPNG()
	if (png.length === 0) return null

	return {
		md5: `clipboard-${Date.now()}`,
		mime: 'image/png',
		data: new Uint8Array(png),
	}
}

export function registerStickerIpc() {
	ipcMain.handle('STICKER_SCAN', async (): Promise<TStickerScanResult> => {
		const result = await scanWechatStickers()
		scanned = result.stickers
		return result
	})

	/**
	 * 按 md5 批量取原图。
	 * 分批而不是一次拿全量：几百张图一次性过 IPC 会把主进程内存顶起来，
	 * 渲染层分页调用还能顺手做进度条。
	 */
	ipcMain.handle(
		'STICKER_FETCH_BATCH',
		async (_, md5s: string[]): Promise<Array<TStickerPayload | null>> => {
			if (scanned.length === 0) {
				scanned = (await scanWechatStickers()).stickers
			}

			const byMd5 = new Map(scanned.map(item => [item.md5, item]))
			const picked: TWechatSticker[] = []

			for (const md5 of md5s) {
				const sticker = byMd5.get(md5)
				if (sticker) picked.push(sticker)
			}

			return downloadStickerBatch(picked)
		},
	)

	ipcMain.handle('STICKER_FROM_CLIPBOARD', async () => readClipboardImage())
}

export * from './type'
