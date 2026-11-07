import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
	ClipboardPaste,
	FolderOpen,
	Loader2,
	MessageCircle,
	Smile,
	Trash2,
} from 'lucide-react'
import {
	importStickerFiles,
	importStickerFromClipboard,
	importWechatStickers,
	keepOnlyAccounts,
	removeSticker,
	scanWechatAccounts,
	useStickerBytes,
	useStickerList,
	useStickerOrder,
	type TImportProgress,
} from '@/hooks/sticker'
import { TStickerRecord } from '@/hooks/sticker/db'
import type { TStickerAccount } from 'electron/biz/sticker/type'

type TProps = {
	/** 选中一张表情后插入画布，坐标由画布层决定 */
	onPick: (record: TStickerRecord) => void
}

/** 一屏先渲染这么多，滚到底再追加，几百张表情也不至于一次挂几百个 DOM */
const PAGE_SIZE = 60

/**
 * 表情面板的错误边界。
 * 面板里的数据查询 / 导入逻辑出任何异常，都只让面板自己降级，
 * 不能让整个截图界面跟着白屏（截图内容和标注还没导出，丢不起）。
 */
export class StickerPanelBoundary extends Component<
	{ children: ReactNode },
	{ failed: boolean }
> {
	state = { failed: false }

	static getDerivedStateFromError() {
		return { failed: true }
	}

	componentDidCatch(error: unknown) {
		console.error('表情面板渲染失败:', error)
	}

	render() {
		if (this.state.failed) {
			return (
				<div className="px-1 py-2 text-[11px] leading-relaxed text-[#B0B0B0]">
					表情面板加载失败，关掉再重新打开试试
				</div>
			)
		}

		return this.props.children
	}
}

function formatBytes(bytes: number) {
	if (bytes <= 0) return '0KB'
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`
	return `${(bytes / 1024 / 1024).toFixed(1)}MB`
}

function formatDate(timestamp: number) {
	if (!timestamp) return '时间未知'
	const date = new Date(timestamp)
	return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}

/** 版本目录名对用户没意义，翻译成「旧版/新版微信」 */
function describeVersion(version: string) {
	if (/xwechat_files/i.test(version)) return '新版微信'
	if (/^\d/.test(version)) return '旧版微信'
	return '微信'
}

/** macOS 上读不到别的应用的沙盒容器，基本就是完全磁盘访问没开 */
function openFullDiskAccessSettings() {
	window.ipcRenderer?.openExternal(
		'x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles',
	)
}

function StickerThumb({
	record,
	onPick,
	onRemove,
}: {
	record: TStickerRecord
	onPick: () => void
	onRemove: () => void
}) {
	const [url, setUrl] = useState('')

	/**
	 * blob URL 跟着记录生命周期走。
	 * 直接在渲染期 createObjectURL 会每帧泄漏一个 URL，几百张表情很快就顶不住。
	 */
	useEffect(() => {
		const next = URL.createObjectURL(record.blob)
		setUrl(next)
		return () => URL.revokeObjectURL(next)
	}, [record.blob])

	return (
		<div className="group relative aspect-square rounded-md bg-[#2C2C2C] hover:bg-[#4A4A4A] transition">
			<button
				type="button"
				onClick={onPick}
				title={`${record.width}×${record.height} · 已用 ${record.uses} 次`}
				className="w-full h-full flex items-center justify-center p-1"
			>
				{url ? (
					<img
						src={url}
						alt=""
						draggable={false}
						className="max-w-full max-h-full object-contain pointer-events-none"
					/>
				) : null}
			</button>
			<button
				type="button"
				title="从表情库删除"
				onClick={event => {
					event.stopPropagation()
					onRemove()
				}}
				className="absolute -top-1 -right-1 hidden group-hover:flex w-4 h-4 items-center justify-center rounded-full bg-[#FF5F56] text-white shadow"
			>
				<Trash2 className="w-2.5 h-2.5" />
			</button>
		</div>
	)
}

export function StickerPanel({ onPick }: TProps) {
	const stickers = useStickerList()
	const stickerOrder = useStickerOrder()
	const totalBytes = useStickerBytes()
	const [sortBy, setSortBy] = useState<'recent' | 'frequent'>('recent')
	const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
	const [progress, setProgress] = useState<TImportProgress | null>(null)
	const [scanning, setScanning] = useState(false)
	const [importing, setImporting] = useState(false)
	const [message, setMessage] = useState('')
	/** 目录存在但读不进去，需要引导用户去系统设置授权 */
	const [needsPermission, setNeedsPermission] = useState(false)
	/** 非空时面板切成「选账号」视图：一台机器登录过几个号就有几份收藏 */
	const [accounts, setAccounts] = useState<TStickerAccount[] | null>(null)
	const [pickedAccounts, setPickedAccounts] = useState<Set<string>>(
		() => new Set(),
	)
	const fileInputRef = useRef<HTMLInputElement>(null)
	const cancelledRef = useRef(false)

	useEffect(() => {
		return () => {
			/** 面板关掉后下载还在跑，回调里不能再 setState */
			cancelledRef.current = true
		}
	}, [])

	const sorted = useMemo(() => {
		if (sortBy === 'frequent') {
			return [...stickers].sort(
				(a, b) => b.uses - a.uses || b.addedAt - a.addedAt,
			)
		}

		/**
		 * 「最近」按微信收藏面板的真实顺序排：order 越小收藏越晚。
		 * 手动导入的（剪贴板 / 文件）没有 order，排在微信表情后面，按导入时间倒序。
		 */
		return [...stickers].sort((a, b) => {
			const orderA = stickerOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER
			const orderB = stickerOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER

			return orderA - orderB || b.addedAt - a.addedAt
		})
	}, [stickers, stickerOrder, sortBy])

	const visible = sorted.slice(0, visibleCount)

	const allAccountIds = accounts?.map(item => item.id) ?? []
	const allPicked =
		allAccountIds.length > 0 &&
		allAccountIds.every(id => pickedAccounts.has(id))
	const pickedCount = accounts
		? accounts
				.filter(item => pickedAccounts.has(item.id))
				.reduce((sum, item) => sum + item.count, 0)
		: 0

	const runImport = async (task: () => Promise<void>) => {
		if (importing) return

		setImporting(true)
		setMessage('')

		try {
			await task()
		} catch (error) {
			console.error('导入表情失败:', error)
			setMessage('导入失败，可以试试从剪贴板粘贴')
		} finally {
			setImporting(false)
			setProgress(null)
		}
	}

	/** 真正下载。accountIds 决定只导哪几个号的表情 */
	const doImport = async (accountIds: string[]) => {
		if (accountIds.length === 0 || importing) return

		setImporting(true)
		setMessage('')

		try {
			cancelledRef.current = false

			const result = await importWechatStickers(
				accountIds,
				next => {
					if (!cancelledRef.current) setProgress(next)
				},
				{ isCancelled: () => cancelledRef.current },
			)

			if (result.total === 0) {
				setMessage('选中账号的收藏都已在库里了')
				return
			}

			if (result.stoppedBySize) {
				setMessage(
					`表情库已达 512MB 上限，本次导入 ${result.done} 张，清掉一些再继续`,
				)
				return
			}

			setMessage(
				result.failed > 0
					? `导入 ${result.done - result.failed} 张，失败 ${result.failed} 张`
					: `导入 ${result.done} 张`,
			)
		} catch (error) {
			console.error('导入表情失败:', error)
			setMessage('导入失败，可以试试从剪贴板粘贴')
		} finally {
			setImporting(false)
			setProgress(null)
		}
	}

	/**
	 * 先扫账号再决定怎么导。
	 * 只有一个号就直接导；有多个就先让用户挑 ——
	 * 「我明明只有 700 多张收藏，怎么导进来 800 多」基本都是另一个号混进来了。
	 */
	const handleImportWechat = async () => {
		if (importing || scanning) return

		setScanning(true)
		setMessage('')

		try {
			const scan = await scanWechatAccounts()
			const list = scan.accounts.filter(item => item.count > 0)

			if (list.length === 0) {
				setNeedsPermission(scan.needsPermission)
				setMessage(
					scan.needsPermission
						? '读不到微信目录，系统权限挡住了'
						: '没找到微信数据，请先在这台电脑上登录微信',
				)
				return
			}

			setNeedsPermission(false)

			if (list.length === 1) {
				await doImport([list[0].id])
				return
			}

			setAccounts(list)
			/** 默认只勾最近活跃的那个号 */
			setPickedAccounts(new Set([list[0].id]))
		} catch (error) {
			console.error('扫描微信表情失败:', error)
			setMessage('扫描失败，可以试试从剪贴板粘贴')
		} finally {
			setScanning(false)
		}
	}

	/** 把别的号导进来的表情清掉，只留选中的账号 */
	const handleCleanup = async () => {
		if (importing || pickedAccounts.size === 0) return

		setImporting(true)
		setMessage('')

		try {
			const removed = await keepOnlyAccounts([...pickedAccounts])
			setMessage(
				removed > 0
					? `已清掉其它账号的 ${removed} 张`
					: '库里没有其它账号的表情',
			)
		} catch (error) {
			console.error('清理表情失败:', error)
			setMessage('清理失败')
		} finally {
			setImporting(false)
		}
	}

	const toggleAccount = (id: string) => {
		setPickedAccounts(prev => {
			const next = new Set(prev)
			if (next.has(id)) next.delete(id)
			else next.add(id)
			return next
		})
	}

	const handlePaste = () =>
		runImport(async () => {
			const payload = await importStickerFromClipboard()
			setMessage(payload ? '已从剪贴板导入' : '剪贴板里没有图片')
		})

	const handleFiles = (files: File[]) =>
		runImport(async () => {
			const count = await importStickerFiles(files)
			setMessage(count > 0 ? `已导入 ${count} 个文件` : '没有可用的图片')
		})

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center gap-1">
				<button
					type="button"
					onClick={handleImportWechat}
					disabled={importing || scanning}
					title="扫描本机微信收藏的表情并下载原图"
					className="flex-1 h-7 rounded-md bg-[#27C93F] text-white text-xs flex items-center justify-center gap-1 hover:bg-[#1DAD32] disabled:opacity-60"
				>
					{importing || scanning ? (
						<Loader2 className="w-3 h-3 animate-spin" />
					) : (
						<MessageCircle className="w-3 h-3" />
					)}
					导入微信表情
				</button>
				<button
					type="button"
					onClick={handlePaste}
					disabled={importing}
					title="把微信里复制的表情粘进来"
					className="w-7 h-7 rounded-md bg-[#3A3A3A] text-[#D8D8D8] flex items-center justify-center hover:bg-[#454545] disabled:opacity-60"
				>
					<ClipboardPaste className="w-3.5 h-3.5" />
				</button>
				<button
					type="button"
					onClick={() => fileInputRef.current?.click()}
					disabled={importing}
					title="从本地图片导入"
					className="w-7 h-7 rounded-md bg-[#3A3A3A] text-[#D8D8D8] flex items-center justify-center hover:bg-[#454545] disabled:opacity-60"
				>
					<FolderOpen className="w-3.5 h-3.5" />
				</button>
				<input
					ref={fileInputRef}
					type="file"
					accept="image/*"
					multiple
					className="hidden"
					onChange={event => {
						const files = Array.from(event.target.files ?? [])
						event.target.value = ''
						if (files.length > 0) void handleFiles(files)
					}}
				/>
			</div>

			{progress && progress.total > 0 ? (
				<div className="flex items-center gap-2 text-[10px] text-[#B0B0B0]">
					<div className="flex-1 h-1 rounded-full bg-[#4A4A4A] overflow-hidden">
						<div
							className="h-full bg-[#27C93F] transition-all"
							style={{
								width: `${Math.round((progress.done / progress.total) * 100)}%`,
							}}
						/>
					</div>
					<span className="tabular-nums shrink-0">
						{progress.done}/{progress.total}
					</span>
				</div>
			) : null}

			{message ? (
				<div className="flex items-start gap-1 text-[10px] text-[#B0B0B0] leading-tight">
					<span className="flex-1">{message}</span>
					{needsPermission ? (
						<button
							type="button"
							onClick={openFullDiskAccessSettings}
							className="shrink-0 text-[#1E90FF] hover:underline"
						>
							去授权
						</button>
					) : null}
				</div>
			) : null}

			{/* 多账号时先选号：同一台机器登录过的每个微信都有一份自己的收藏 */}
			{accounts ? (
				<div className="flex flex-col gap-1.5">
					<div className="text-[10px] text-[#B0B0B0] leading-tight">
						这台电脑登录过 {accounts.length} 个账号，选要导入哪个
					</div>

					<div className="max-h-[150px] overflow-y-auto overflow-x-hidden flex flex-col gap-1">
						{accounts.map((account, index) => (
							<label
								key={account.id}
								className="flex items-center gap-2 px-1.5 py-1 rounded bg-[#2C2C2C] hover:bg-[#3A3A3A] cursor-pointer"
							>
								<input
									type="checkbox"
									checked={pickedAccounts.has(account.id)}
									onChange={() => toggleAccount(account.id)}
									className="accent-[#1E90FF]"
								/>
								<div className="flex-1 min-w-0">
									<div className="text-[11px] text-[#D8D8D8] truncate">
										{account.id.slice(0, 12)}
										{index === 0 ? (
											<span className="ml-1 text-[10px] text-[#27C93F]">
												最近使用
											</span>
										) : null}
									</div>
									<div className="text-[10px] text-[#8A8A8A] truncate">
										{describeVersion(account.version)} ·{' '}
										{formatDate(account.lastActive)}
									</div>
								</div>
								<span className="text-[10px] text-[#B0B0B0] tabular-nums shrink-0">
									{account.count} 张
								</span>
							</label>
						))}
					</div>

					<div className="flex items-center gap-1">
						<button
							type="button"
							onClick={() =>
								setPickedAccounts(
									allPicked ? new Set() : new Set(allAccountIds),
								)
							}
							className="px-1.5 h-7 rounded-md bg-[#3A3A3A] text-[#D8D8D8] text-[10px] hover:bg-[#454545]"
						>
							{allPicked ? '全不选' : '全选'}
						</button>
						<button
							type="button"
							onClick={() => void doImport([...pickedAccounts])}
							disabled={pickedAccounts.size === 0 || importing}
							className="flex-1 h-7 rounded-md bg-[#1E90FF] text-white text-xs hover:bg-[#1A7EE0] disabled:opacity-60"
						>
							{importing
								? '导入中…'
								: `导入选中（${pickedCount} 张）`}
						</button>
						<button
							type="button"
							onClick={() => setAccounts(null)}
							className="px-1.5 h-7 rounded-md bg-[#3A3A3A] text-[#D8D8D8] text-[10px] hover:bg-[#454545]"
						>
							取消
						</button>
					</div>

					<button
						type="button"
						onClick={() => void handleCleanup()}
						disabled={importing || pickedAccounts.size === 0}
						title="把库里属于其它账号的表情删掉，手动导入的不受影响"
						className="text-left text-[10px] text-[#8A8A8A] hover:text-[#FF5F56] disabled:opacity-50 leading-tight"
					>
						清掉库里其它账号的表情
					</button>
				</div>
			) : null}

			<div className="flex items-center justify-between">
				<div className="flex items-center gap-1">
					<button
						type="button"
						onClick={() => setSortBy('recent')}
						className={`px-1.5 py-0.5 rounded text-[10px] ${
							sortBy === 'recent'
								? 'bg-[#1E90FF] text-white'
								: 'text-[#B0B0B0] hover:text-white'
						}`}
					>
						最近
					</button>
					<button
						type="button"
						onClick={() => setSortBy('frequent')}
						className={`px-1.5 py-0.5 rounded text-[10px] ${
							sortBy === 'frequent'
								? 'bg-[#1E90FF] text-white'
								: 'text-[#B0B0B0] hover:text-white'
						}`}
					>
						常用
					</button>
				</div>
				<span className="text-[10px] text-[#B0B0B0] tabular-nums">
					{stickers.length} 张 · {formatBytes(totalBytes)}
				</span>
			</div>

			{visible.length === 0 ? (
				<div className="h-[180px] flex flex-col items-center justify-center gap-1 text-[#8A8A8A] text-[11px] text-center leading-relaxed">
					<Smile className="w-6 h-6" />
					<span>表情库是空的</span>
					<span>点「导入微信表情」把收藏搬过来</span>
				</div>
			) : (
				<div
					className="max-h-[188px] overflow-y-auto overflow-x-hidden"
					onScroll={event => {
						const el = event.currentTarget
						if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) {
							setVisibleCount(prev =>
								prev >= sorted.length ? prev : prev + PAGE_SIZE,
							)
						}
					}}
					onDragOver={event => event.preventDefault()}
					onDrop={event => {
						event.preventDefault()
						const files = Array.from(event.dataTransfer.files)
						if (files.length > 0) void handleFiles(files)
					}}
				>
					<div className="grid grid-cols-4 gap-1">
						{visible.map(record => (
							<StickerThumb
								key={record.id}
								record={record}
								onPick={() => onPick(record)}
								onRemove={() => void removeSticker(record.id)}
							/>
						))}
					</div>
				</div>
			)}
		</div>
	)
}
