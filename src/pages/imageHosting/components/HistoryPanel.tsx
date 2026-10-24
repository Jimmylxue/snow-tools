import dayjs from 'dayjs'
import {
	ChevronLeft,
	ChevronRight,
	CircleAlert,
	Copy,
	ImageOff,
	Images,
	Loader2,
	RefreshCw,
	Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from '@/components/ui/dialog'
import { deleteUpyunFile, listUpyunHistory } from '@/hooks/ipc/upyun'
import { sendRouterNavigate } from '@/hooks/ipc/window'
import type { TUpyunHistoryItem } from 'electron/biz/upyun/type'
import { cn, copyToClipboard } from '@/lib/utils'
import { imageToast } from '../toast'

type TMonth = { year: number; month: number }

function currentMonth(): TMonth {
	const now = new Date()
	return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

function shiftMonth(month: TMonth, delta: number): TMonth {
	const index = month.year * 12 + month.month - 1 + delta
	return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

function sameMonth(a: TMonth, b: TMonth) {
	return a.year === b.year && a.month === b.month
}

function beforeMonth(a: TMonth, b: TMonth) {
	return a.year < b.year || (a.year === b.year && a.month < b.month)
}

function formatMonth({ year, month }: TMonth) {
	return `${year}年${month}月`
}

function formatSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
	return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function formatDayLabel(dateKey: string) {
	const day = dayjs(dateKey)
	const diff = dayjs().startOf('day').diff(day, 'day')
	if (diff === 0) return `今天 · ${day.format('M月D日')}`
	if (diff === 1) return `昨天 · ${day.format('M月D日')}`
	return day.format('M月D日')
}

function HistoryCard({
	item,
	onPreview,
	onCopy,
	onDelete,
}: {
	item: TUpyunHistoryItem
	onPreview: (item: TUpyunHistoryItem) => void
	onCopy: (item: TUpyunHistoryItem) => void
	onDelete: (item: TUpyunHistoryItem) => void
}) {
	const [failed, setFailed] = useState(false)

	return (
		<div className="group relative overflow-hidden rounded-[8px] border border-[#e0e3eb] bg-white transition-all hover:border-[#487eb0] hover:shadow-[0_4px_16px_0_rgba(72,126,176,0.16)]">
			<button
				type="button"
				onClick={() => onPreview(item)}
				className="block w-full text-left"
			>
				<div className="relative aspect-square overflow-hidden bg-[#f0f2f5]">
					{failed ? (
						<div className="flex h-full w-full flex-col items-center justify-center text-[#a4b0be]">
							<ImageOff className="h-6 w-6" />
							<span className="mt-1 text-[10px]">
								预览加载失败
							</span>
						</div>
					) : (
						<img
							src={item.url}
							alt={item.name}
							loading="lazy"
							onError={() => setFailed(true)}
							className="h-full w-full object-contain"
						/>
					)}
				</div>
				<div className="flex items-center justify-between px-2 py-1.5 text-[11px] text-[#7f8fa4]">
					<span>{dayjs(item.modifiedAt).format('HH:mm')}</span>
					<span>{formatSize(item.size)}</span>
				</div>
			</button>
			<div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
				<button
					type="button"
					title="复制图片链接"
					onClick={() => onCopy(item)}
					className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-black/45 text-white transition-colors hover:bg-[#487eb0]"
				>
					<Copy className="h-3.5 w-3.5" />
				</button>
				<button
					type="button"
					title="删除云端图片"
					onClick={() => onDelete(item)}
					className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-black/45 text-white transition-colors hover:bg-[#c0392b]"
				>
					<Trash2 className="h-3.5 w-3.5" />
				</button>
			</div>
		</div>
	)
}

export function HistoryPanel() {
	const [viewMonth, setViewMonth] = useState<TMonth>(currentMonth)
	const [items, setItems] = useState<TUpyunHistoryItem[]>([])
	const [scannedMonths, setScannedMonths] = useState(1)
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState('')
	const [preview, setPreview] = useState<TUpyunHistoryItem | null>(null)
	const [confirmingDelete, setConfirmingDelete] = useState(false)
	const [pendingDelete, setPendingDelete] =
		useState<TUpyunHistoryItem | null>(null)
	const [deleting, setDeleting] = useState(false)

	const requestRef = useRef(0)
	const lastRequestRef = useRef<TMonth | 'latest'>('latest')

	const now = currentMonth()
	const canGoNext = beforeMonth(viewMonth, now)

	const run = useCallback(async (target: TMonth | 'latest') => {
		lastRequestRef.current = target
		const requestId = ++requestRef.current

		setLoading(true)
		setError('')
		setItems([])
		setScannedMonths(1)
		if (target !== 'latest') setViewMonth(target)

		try {
			const result = await listUpyunHistory(
				target === 'latest' ? { findLatest: true } : target,
			)
			if (requestId !== requestRef.current) return

			if (!result.ok) {
				setError(result.message)
				return
			}

			setViewMonth({ year: result.year, month: result.month })
			setItems(result.items)
			setScannedMonths(result.scannedMonths)
		} catch (err) {
			if (requestId !== requestRef.current) return
			setError(
				err instanceof Error ? err.message : '读取云端记录失败',
			)
		} finally {
			if (requestId === requestRef.current) setLoading(false)
		}
	}, [])

	useEffect(() => {
		void run('latest')
	}, [run])

	const groups = useMemo(() => {
		const map = new Map<string, TUpyunHistoryItem[]>()
		for (const item of items) {
			const key = dayjs(item.modifiedAt).format('YYYY-MM-DD')
			const list = map.get(key)
			if (list) {
				list.push(item)
			} else {
				map.set(key, [item])
			}
		}
		return Array.from(map.entries())
	}, [items])

	const totalSize = useMemo(
		() => items.reduce((sum, item) => sum + item.size, 0),
		[items],
	)

	const handleCopy = (item: TUpyunHistoryItem) => {
		copyToClipboard(item.url)
		imageToast('链接已复制到剪贴板')
	}

	const closePreview = () => {
		setPreview(null)
		setConfirmingDelete(false)
	}

	const handleDelete = async (target: TUpyunHistoryItem) => {
		if (deleting) return
		setDeleting(true)

		try {
			const result = await deleteUpyunFile({ path: target.path })
			if (!result.ok) {
				imageToast(result.message, 2500)
				return
			}

			setItems(prev =>
				prev.filter(item => item.path !== target.path),
			)
			setScannedMonths(1)
			if (preview?.path === target.path) closePreview()
			setPendingDelete(null)
			imageToast('已删除云端图片')
		} catch (err) {
			imageToast(
				err instanceof Error ? err.message : '删除失败，请重试',
				2500,
			)
		} finally {
			setDeleting(false)
		}
	}

	const permissionError =
		error.includes('鉴权') || error.includes('权限')

	const emptyText =
		scannedMonths > 1
			? `最近 ${scannedMonths} 个月还没有上传记录`
			: '这个月还没有上传记录'

	return (
		<div className="flex h-full min-h-0 flex-col bg-white">
			<div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#e0e3eb] bg-white px-4 py-2.5">
				<div className="flex items-center gap-1">
					<button
						type="button"
						title="上个月"
						onClick={() => run(shiftMonth(viewMonth, -1))}
						className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#7f8fa4] transition-colors hover:bg-[#f0f4f8] hover:text-[#2f3640]"
					>
						<ChevronLeft className="h-4 w-4" />
					</button>
					<span className="min-w-[96px] text-center text-sm font-medium text-[#2f3640]">
						{formatMonth(viewMonth)}
					</span>
					<button
						type="button"
						title="下个月"
						disabled={!canGoNext}
						onClick={() => run(shiftMonth(viewMonth, 1))}
						className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#7f8fa4] transition-colors hover:bg-[#f0f4f8] hover:text-[#2f3640] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
					>
						<ChevronRight className="h-4 w-4" />
					</button>
					{!sameMonth(viewMonth, now) && (
						<button
							type="button"
							onClick={() => run('latest')}
							className="ml-2 text-xs text-[#487eb0] hover:underline"
						>
							回到最近
						</button>
					)}
				</div>

				<div className="flex items-center gap-3 text-xs text-[#7f8fa4]">
					{!loading && !error && (
						<span>
							共 {items.length} 张
							{items.length > 0
								? ` · ${formatSize(totalSize)}`
								: ''}
						</span>
					)}
					<button
						type="button"
						onClick={() => run(viewMonth)}
						disabled={loading}
						className="flex items-center gap-1 rounded-[5px] px-2 py-1 transition-colors hover:bg-[#f0f4f8] hover:text-[#2f3640] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<RefreshCw
							className={cn('h-3.5 w-3.5', loading && 'animate-spin')}
						/>
						刷新
					</button>
				</div>
			</div>

			<div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
				{loading ? (
					<div className="flex h-full flex-col items-center justify-center text-sm text-[#7f8fa4]">
						<Loader2 className="mb-2 h-6 w-6 animate-spin text-[#487eb0]" />
						正在读取云端记录…
					</div>
				) : error ? (
					<div className="flex h-full flex-col items-center justify-center px-6 text-center">
						<CircleAlert className="h-8 w-8 text-[#e67e22]" />
						<p className="mt-2 text-sm text-[#2f3640]">{error}</p>
						<div className="mt-4 flex gap-2">
							<button
								type="button"
								onClick={() =>
									run(lastRequestRef.current)
								}
								className="rounded-[5px] border border-[#e0e3eb] px-3 py-1.5 text-xs text-[#2f3640] transition-colors hover:bg-[#f5f6fa]"
							>
								重试
							</button>
							{permissionError && (
								<button
									type="button"
									onClick={() =>
										sendRouterNavigate('setting')
									}
									className="rounded-[5px] bg-[#487eb0] px-3 py-1.5 text-xs text-white transition-colors hover:bg-[#386a9a]"
								>
									检查图床设置
								</button>
							)}
						</div>
					</div>
				) : items.length === 0 ? (
					<div className="flex h-full flex-col items-center justify-center px-6 text-center text-sm text-[#a4b0be]">
						<Images className="mb-2 h-9 w-9" />
						<p>{emptyText}</p>
						<p className="mt-1 text-xs">
							上传图片后会自动归到对应月份
						</p>
						<div className="mt-4 flex gap-2">
							<button
								type="button"
								onClick={() =>
									run(shiftMonth(viewMonth, -1))
								}
								className="rounded-[5px] border border-[#e0e3eb] px-3 py-1.5 text-xs text-[#2f3640] transition-colors hover:bg-[#f5f6fa]"
							>
								查看上个月
							</button>
							{!sameMonth(viewMonth, now) && (
								<button
									type="button"
									onClick={() => run('latest')}
									className="rounded-[5px] bg-[#487eb0] px-3 py-1.5 text-xs text-white transition-colors hover:bg-[#386a9a]"
								>
									回到最近
								</button>
							)}
						</div>
					</div>
				) : (
					groups.map(([dateKey, list]) => (
						<section key={dateKey} className="mb-5 last:mb-0">
							<div className="mb-2 flex items-center justify-between text-xs text-[#7f8fa4]">
								<span className="font-medium text-[#2f3640]">
									{formatDayLabel(dateKey)}
								</span>
								<span>{list.length} 张</span>
							</div>
							<div className="grid grid-cols-4 gap-3">
								{list.map(item => (
									<HistoryCard
										key={item.path}
										item={item}
										onPreview={setPreview}
										onCopy={handleCopy}
										onDelete={setPendingDelete}
									/>
								))}
							</div>
						</section>
					))
				)}
			</div>

			<Dialog
				open={!!preview}
				onOpenChange={open => {
					if (!open) closePreview()
				}}
			>
				<DialogContent className="w-[720px] max-w-[calc(100vw-48px)] gap-0 overflow-hidden rounded-[10px] border-[#e0e3eb] bg-white p-0 text-[#2f3640] [&>button]:rounded-full [&>button]:bg-black/40 [&>button]:p-1 [&>button]:text-white [&>button]:opacity-100 [&>button]:hover:bg-black/60">
					<DialogTitle className="sr-only">图片预览</DialogTitle>
					<DialogDescription className="sr-only">
						查看图片详情，可复制链接或删除云端文件
					</DialogDescription>

					{preview && (
						<>
							<div className="flex max-h-[52vh] min-h-[220px] items-center justify-center bg-[#20242b] p-4">
								<img
									src={preview.url}
									alt={preview.name}
									className="max-h-[46vh] max-w-full object-contain"
								/>
							</div>

							<div className="space-y-3 p-4">
								<div className="flex items-start justify-between gap-4 text-xs">
									<span className="shrink-0 text-[#7f8fa4]">
										上传时间
									</span>
									<span className="text-right text-[#2f3640]">
										{dayjs(preview.modifiedAt).format(
											'YYYY-MM-DD HH:mm:ss',
										)}
									</span>
								</div>
								<div className="flex items-start justify-between gap-4 text-xs">
									<span className="shrink-0 text-[#7f8fa4]">
										大小
									</span>
									<span className="text-right text-[#2f3640]">
										{formatSize(preview.size)}
									</span>
								</div>
								<div className="flex items-start justify-between gap-4 text-xs">
									<span className="shrink-0 text-[#7f8fa4]">
										链接
									</span>
									<span
										className="min-w-0 flex-1 truncate text-right text-[#2f3640]"
										title={preview.url}
									>
										{preview.url}
									</span>
								</div>

								{confirmingDelete ? (
									<div className="rounded-[6px] border border-[#f2c4c4] bg-[#fff5f5] p-3">
										<p className="text-xs text-[#a33]">
											删除后云端文件不可恢复，确认删除这张图片？
										</p>
										<div className="mt-2 flex justify-end gap-2">
											<button
												type="button"
												onClick={() =>
													setConfirmingDelete(false)
												}
												className="rounded-[5px] border border-[#e0e3eb] bg-white px-3 py-1.5 text-xs text-[#2f3640] transition-colors hover:bg-[#f5f6fa]"
											>
												取消
											</button>
											<button
												type="button"
												disabled={deleting}
												onClick={() =>
													handleDelete(preview)
												}
												className="rounded-[5px] bg-[#c0392b] px-3 py-1.5 text-xs text-white transition-colors hover:bg-[#a93226] disabled:cursor-not-allowed disabled:opacity-60"
											>
												{deleting
													? '删除中...'
													: '确认删除'}
											</button>
										</div>
									</div>
								) : (
									<div className="flex justify-end gap-2 border-t border-[#e0e3eb] pt-3">
										<button
											type="button"
											onClick={() =>
												setConfirmingDelete(true)
											}
											className="flex items-center gap-1 rounded-[5px] border border-[#e0e3eb] px-3 py-1.5 text-xs text-[#c0392b] transition-colors hover:border-[#f2c4c4] hover:bg-[#fff5f5]"
										>
											<Trash2 className="h-3.5 w-3.5" />
											删除
										</button>
										<button
											type="button"
											onClick={() =>
												handleCopy(preview)
											}
											className="flex items-center gap-1 rounded-[5px] bg-[#487eb0] px-3 py-1.5 text-xs text-white transition-colors hover:bg-[#386a9a]"
										>
											<Copy className="h-3.5 w-3.5" />
											复制链接
										</button>
									</div>
								)}
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>

			<Dialog
				open={!!pendingDelete}
				onOpenChange={open => {
					if (!open && !deleting) setPendingDelete(null)
				}}
			>
				<DialogContent className="w-[420px] max-w-[calc(100vw-48px)] border-[#e0e3eb] bg-white text-[#2f3640]">
					<DialogTitle className="text-base font-medium">
						删除这张图片？
					</DialogTitle>
					<DialogDescription className="text-xs text-[#7f8fa4]">
						删除后云端文件不可恢复，图片链接也会失效。
					</DialogDescription>

					{pendingDelete && (
						<div className="flex items-center gap-3 rounded-[6px] border border-[#e0e3eb] bg-[#fafbfc] p-2">
							<div className="h-14 w-14 shrink-0 overflow-hidden rounded-[4px] bg-[#f0f2f5]">
								<img
									src={pendingDelete.url}
									alt=""
									className="h-full w-full object-contain"
								/>
							</div>
							<div className="min-w-0 text-xs text-[#7f8fa4]">
								<p>
									{dayjs(
										pendingDelete.modifiedAt,
									).format('YYYY-MM-DD HH:mm:ss')}
								</p>
								<p className="mt-0.5">
									{formatSize(pendingDelete.size)}
								</p>
							</div>
						</div>
					)}

					<div className="flex justify-end gap-2">
						<button
							type="button"
							disabled={deleting}
							onClick={() => setPendingDelete(null)}
							className="rounded-[5px] border border-[#e0e3eb] px-3 py-1.5 text-xs text-[#2f3640] transition-colors hover:bg-[#f5f6fa] disabled:cursor-not-allowed disabled:opacity-60"
						>
							取消
						</button>
						<button
							type="button"
							disabled={deleting}
							onClick={() =>
								pendingDelete && handleDelete(pendingDelete)
							}
							className="rounded-[5px] bg-[#c0392b] px-3 py-1.5 text-xs text-white transition-colors hover:bg-[#a93226] disabled:cursor-not-allowed disabled:opacity-60"
						>
							{deleting ? '删除中...' : '确认删除'}
						</button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	)
}
