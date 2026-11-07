import { useLiveQuery } from 'dexie-react-hooks'
import { v4 as uuidv4 } from 'uuid'
import { getIpc } from '@/hooks/ipc'
import {
	STICKER_BYTES_KEY,
	stickerDb,
	TStickerRecord,
	TStickerSource,
} from './db'
import type {
	TStickerPayload,
	TStickerScanResult,
} from 'electron/biz/sticker/type'

const ipc = getIpc()

/** 每次向主进程要多少张：太小往返多，太大单次 IPC 拷贝会卡界面 */
const FETCH_BATCH_SIZE = 12

/**
 * 表情库总体积上限。
 * 微信收藏里静态图大多几十 KB，但动图能到几 MB，全量导入实测约 450MB，
 * 这里留点余量卡在 512MB，超了就停下让用户先清理，别把 userData 撑爆。
 */
const MAX_LIBRARY_BYTES = 512 * 1024 * 1024

export type TImportProgress = {
	/** 本次要导入的张数（已扣掉库里已有的） */
	total: number
	/** 已处理的张数，含失败 */
	done: number
	failed: number
	/** 这次导入了几个账号，用于区分「全导」和「挑着导」 */
	accountCount: number
	/** 达到体积上限提前结束，UI 要提示用户去清理 */
	stoppedBySize: boolean
}

async function readImageSize(blob: Blob) {
	try {
		const bitmap = await createImageBitmap(blob)
		const size = { width: bitmap.width, height: bitmap.height }
		bitmap.close()
		return size
	} catch {
		/** 解不出来就给 0，插入时按正方形兜底，不至于整张丢掉 */
		return { width: 0, height: 0 }
	}
}

/**
 * 当前表情库占用字节数。
 * 老数据可能只有 stickers 表没有 meta，此时按贴纸表实时累加。
 * 注意：这个函数同时被 liveQuery 调用，只能读不能写，
 * 在 liveQuery 里写库会抛 Dexie ReadOnlyError，直接把整个界面打崩。
 */
async function readStickerBytes() {
	const meta = await stickerDb.meta.get(STICKER_BYTES_KEY)
	if (meta) return meta.value

	const all = await stickerDb.stickers.toArray()
	return all.reduce((sum, item) => sum + item.blob.size, 0)
}

/** 增量维护总体积。覆盖写同一个 key，不会因为并发几次 put 出问题 */
async function bumpBytes(delta: number) {
	const current = await readStickerBytes()
	await stickerDb.meta.put({
		id: STICKER_BYTES_KEY,
		value: Math.max(0, current + delta),
	})
}

async function saveBlob(
	id: string,
	blob: Blob,
	mime: string,
	source: TStickerSource,
) {
	const size = await readImageSize(blob)
	const previous = await stickerDb.stickers.get(id)

	await stickerDb.stickers.put({
		id,
		blob,
		mime,
		width: size.width,
		height: size.height,
		addedAt: Date.now(),
		uses: previous?.uses ?? 0,
		source,
	})

	await bumpBytes(blob.size - (previous?.blob.size ?? 0))
}

export function useStickerList() {
	return useLiveQuery(
		() => stickerDb.stickers.orderBy('addedAt').reverse().toArray(),
		[],
		[] as TStickerRecord[],
	)
}

/** 表情库当前占用字节数，只读查询，写库交给导入 / 删除流程维护 */
export function useStickerBytes() {
	return useLiveQuery(() => readStickerBytes(), [], 0)
}

/**
 * 微信收藏顺序表：id → order，order 越小收藏越晚（0 = 最新）。
 * 排序放在面板里做，库里只存事实。
 */
export function useStickerOrder() {
	return useLiveQuery(
		async () => {
			const rows = await stickerDb.orders.toArray()
			return new Map(rows.map(row => [row.id, row.order]))
		},
		[],
		new Map<string, number>(),
	)
}

/** 插入一次就记一次，面板里按常用度排序 */
export async function markStickerUsed(id: string) {
	const record = await stickerDb.stickers.get(id)
	if (!record) return
	await stickerDb.stickers.update(id, { uses: record.uses + 1 })
}

export async function removeSticker(id: string) {
	const record = await stickerDb.stickers.get(id)
	await stickerDb.stickers.delete(id)
	if (record) await bumpBytes(-record.blob.size)
}

/** 列出本机登录过的微信账号，每个账号一份收藏 */
export async function scanWechatAccounts(): Promise<TStickerScanResult> {
	return (await ipc.invoke('STICKER_SCAN')) as TStickerScanResult
}

/**
 * 从本机微信导入收藏表情，只导 accountIds 里选中的账号。
 * 库里已有的 md5 直接跳过，重复点导入只补新增的那些，不会重复下载。
 */
export async function importWechatStickers(
	accountIds: string[],
	onProgress: (progress: TImportProgress) => void,
	options?: { isCancelled?: () => boolean },
) {
	const scan = await scanWechatAccounts()

	const allowed = new Set(accountIds)

	const existing = new Set(
		(await stickerDb.stickers.toCollection().primaryKeys()) as string[],
	)

	const ownerOf = new Map(scan.stickers.map(item => [item.md5, item.accountId]))

	/**
	 * 先落一份微信收藏顺序，再开始下载。
	 * 老库里的记录不重新下载，但下次导入时顺序会在这里被补齐；
	 * 中途取消或失败也不影响已经写好的顺序。
	 */
	await stickerDb.orders.bulkPut(
		scan.stickers
			.filter(item => allowed.has(item.accountId))
			.map(item => ({ id: item.md5, order: item.favOrder })),
	)

	const pending = scan.stickers.filter(
		item => allowed.has(item.accountId) && !existing.has(item.md5),
	)

	const progress: TImportProgress = {
		total: pending.length,
		done: 0,
		failed: 0,
		accountCount: allowed.size,
		stoppedBySize: false,
	}

	onProgress({ ...progress })

	/** 续传时库里已经在的不重复算体积，直接按当前总量开算 */
	let usedBytes = await readStickerBytes()

	for (let i = 0; i < pending.length; i += FETCH_BATCH_SIZE) {
		if (options?.isCancelled?.()) break

		if (usedBytes >= MAX_LIBRARY_BYTES) {
			progress.stoppedBySize = true
			break
		}

		const chunk = pending.slice(i, i + FETCH_BATCH_SIZE)
		const payloads = (await ipc.invoke(
			'STICKER_FETCH_BATCH',
			chunk.map(item => item.md5),
		)) as Array<TStickerPayload | null>

		const records: TStickerRecord[] = []
		let batchBytes = 0

		for (const payload of payloads) {
			if (!payload) {
				progress.failed += 1
				continue
			}

			const blob = new Blob([payload.data], { type: payload.mime })
			const size = await readImageSize(blob)

			records.push({
				id: payload.md5,
				blob,
				mime: payload.mime,
				width: size.width,
				height: size.height,
				addedAt: Date.now(),
				uses: 0,
				source: 'wechat',
				accountId: ownerOf.get(payload.md5),
			})

			batchBytes += blob.size
			usedBytes += blob.size
		}

		if (records.length > 0) {
			await stickerDb.stickers.bulkPut(records)
			await bumpBytes(batchBytes)
		}

		progress.done += chunk.length
		onProgress({ ...progress })
	}

	return progress
}

/**
 * 微信里右键表情 → 复制，然后从这里导入。
 * 静态图原样拿到；动图在 macOS 上多半退回 nativeImage 转 PNG、只剩首帧，
 * 要完整 GIF 就走「导入微信表情」那条 CDN 原图的路径。
 */
/**
 * 只保留指定账号的表情，把别的号导进来的清掉。
 *
 * 老数据没有 accountId，这里先按 md5 反查现在的扫描结果补上标签，
 * 补不上的（剪贴板、本地文件导入的）一律不动。
 */
export async function keepOnlyAccounts(accountIds: string[]) {
	const scan = await scanWechatAccounts()
	const ownerOf = new Map(scan.stickers.map(item => [item.md5, item.accountId]))
	const keep = new Set(accountIds)

	const all = await stickerDb.stickers.toArray()

	const toTag: TStickerRecord[] = []
	const toDelete: TStickerRecord[] = []

	for (const record of all) {
		/** 手动导入的没有账号归属，不参与清理 */
		if (record.source !== 'wechat') continue

		const accountId = record.accountId ?? ownerOf.get(record.id)
		if (!accountId) continue

		if (keep.has(accountId)) {
			if (!record.accountId) toTag.push({ ...record, accountId })
			continue
		}

		toDelete.push(record)
	}

	if (toTag.length > 0) {
		await stickerDb.stickers.bulkPut(toTag)
	}

	if (toDelete.length > 0) {
		await stickerDb.stickers.bulkDelete(toDelete.map(item => item.id))
		await bumpBytes(
			-toDelete.reduce((sum, item) => sum + item.blob.size, 0),
		)
	}

	return toDelete.length
}

export async function importStickerFromClipboard() {
	const payload = (await ipc.invoke(
		'STICKER_FROM_CLIPBOARD',
	)) as TStickerPayload | null

	if (!payload) return null

	await saveBlob(
		payload.md5,
		new Blob([payload.data], { type: payload.mime }),
		payload.mime,
		'clipboard',
	)

	return payload
}

/** 拖进来或选文件，批量入库 */
export async function importStickerFiles(files: File[]) {
	const images = files.filter(file => file.type.startsWith('image/'))

	await Promise.all(
		images.map(file =>
			saveBlob(uuidv4(), file, file.type || 'image/png', 'file'),
		),
	)

	return images.length
}
