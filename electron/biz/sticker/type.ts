/** 微信本地数据里扫出来的一条收藏表情 */
export type TWechatSticker = {
	/** 腾讯 CDN 上的文件标识，同时也是去重键 */
	md5: string
	/** 明文直链，带 filekey 签名，客户端登录过才有效 */
	url: string
	/** 这条属于哪个账号目录，导入时按账号过滤 */
	accountId: string
	/**
	 * 在 fav.archive 数组里的位置。
	 * 微信把最新收藏插在数组最前面，所以 0 就是最近收藏的一张，
	 * 排序时按这个升序即可还原微信收藏面板的顺序。
	 */
	favOrder: number
}

/**
 * 一个微信账号的收藏表情。
 * 同一台电脑登录过几个号就有几份 fav.archive，
 * 用户通常只想要当前在用的那个号，所以必须让他选。
 */
export type TStickerAccount = {
	/** 账号目录名（wxid 的 md5），只用来区分 */
	id: string
	/** fav.archive 完整路径 */
	archive: string
	/** 微信数据目录的版本段，例如 2.0b4.0.9（旧版）或 xwechat_files（新版） */
	version: string
	/** 这个号收藏的表情数 */
	count: number
	/** 账号目录最后修改时间，用来判断哪个是当前登录的号 */
	lastActive: number
}

/** 探测到的微信根目录，用来区分「没装微信」和「装了但系统不给读」 */
export type TStickerRootStatus = {
	path: string
	exists: boolean
	readable: boolean
}

export type TStickerScanResult = {
	accounts: TStickerAccount[]
	stickers: TWechatSticker[]
	roots: TStickerRootStatus[]
	/** 目录在、但读不进去：macOS 需要去系统设置里给完全磁盘访问权限 */
	needsPermission: boolean
}

export type TStickerMime =
	| 'image/gif'
	| 'image/png'
	| 'image/jpeg'
	| 'image/webp'

export type TStickerPayload = {
	md5: string
	mime: TStickerMime
	/** 原图字节，动图就是完整 GIF */
	data: Uint8Array
}
