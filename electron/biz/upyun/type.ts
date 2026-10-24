export type TUpyunConfigState = {
	configured: boolean
	bucket: string
	operator: string
	domain: string
	directory: string
}

export type TUpyunSavePayload = {
	bucket: string
	operator: string
	secret?: string
	domain?: string
	directory?: string
}

export type TUpyunSaveResult = {
	ok: boolean
	message?: string
}

export type TUpyunUploadPayload = {
	fileName: string
	mimeType: string
	data: ArrayBuffer | Uint8Array
}

export type TUpyunUploadResult =
	| { ok: true; url: string; path: string }
	| { ok: false; message: string }

export type TUpyunHistoryItem = {
	path: string
	url: string
	name: string
	size: number
	modifiedAt: number
}

export type TUpyunListHistoryPayload = {
	year?: number
	month?: number
	/** 从当前月份往前找最近一个有记录的月份 */
	findLatest?: boolean
}

export type TUpyunListHistoryResult =
	| {
			ok: true
			year: number
			month: number
			items: TUpyunHistoryItem[]
			/** 实际往前扫过的月份数，用于空状态提示 */
			scannedMonths: number
		}
	| { ok: false; message: string }

export type TUpyunDeletePayload = {
	path: string
}

export type TUpyunDeleteResult = { ok: true } | { ok: false; message: string }
