import Dexie, { type EntityTable } from 'dexie'

/** 表情从哪来：微信收藏、剪贴板粘贴、本地文件 */
export type TStickerSource = 'wechat' | 'clipboard' | 'file'

export type TStickerRecord = {
	/** 微信表情用 CDN 的 md5，手动导入的用 uuid，天然去重 */
	id: string
	/** 原图，动图保留完整 GIF，不要转码 */
	blob: Blob
	mime: string
	width: number
	height: number
	addedAt: number
	/** 插入次数，面板里「常用」按这个排 */
	uses: number
	source: TStickerSource
	/**
	 * 来自哪个微信账号。
	 * 只对从微信导入的有值，用来支持「只保留当前账号、清掉别的号导进来的」。
	 */
	accountId?: string
}

export const stickerDb = new Dexie('MySticker') as Dexie & {
	stickers: EntityTable<TStickerRecord, 'id'>
	meta: EntityTable<{ id: string; value: number }, 'id'>
	/** 微信收藏顺序：order 越小表示收藏越晚（0 = 最新），按升序即微信面板顺序 */
	orders: EntityTable<{ id: string; order: number }, 'id'>
}

stickerDb.version(1).stores({
	stickers: 'id, addedAt, uses',
})

/**
 * 第二版加 meta 表存总体积。
 * 面板每次打开都遍历几百条记录去累加 blob.size 太浪费，
 * 改成导入/删除时增量维护，读的时候一次 get 就够。
 */
stickerDb.version(2).stores({
	stickers: 'id, addedAt, uses',
	meta: 'id',
})

/**
 * 第三版加 orders 表存微信收藏顺序。
 * 顺序是微信那边的事实，单独一张小表存，重复导入时顺手补齐老数据，
 * 不用为了改一个数字把几百 MB 的贴纸 blob 全部读出来重写。
 */
stickerDb.version(3).stores({
	stickers: 'id, addedAt, uses',
	meta: 'id',
	orders: 'id, order',
})

/** meta 表里存总体积用的固定 key */
export const STICKER_BYTES_KEY = 'totalBytes'
