import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
	Check,
	Download,
	Eraser,
	Grid3x3,
	MoveUpRight,
	Pencil,
	Pin,
	Square,
	Sticker,
	Trash2,
	Type,
	X,
} from 'lucide-react'
import { SelectionRect, TAbsolutePosition, Tool } from '../type'
import { TCapturerMessage } from '../oberver'
import { getSelectionBounds } from '../utils/selection'
import { StickerPanel, StickerPanelBoundary } from './StickerPanel'
import { TStickerRecord } from '@/hooks/sticker/db'

type TProps = {
	activeState: string
	onTriggerEvent: (
		event:
			| 'RESET'
			| 'SELECT'
			| 'DRAW'
			| 'RECT'
			| 'ARROW'
			| 'TEXT'
			| 'MOSAIC'
			| 'ERASER'
			| 'STICKER'
			| 'CLEAR_DRAW'
			| 'CANCEL'
			| 'SAVE'
			| 'SAVE_FILE'
			| 'HOVER'
	) => void
	show: boolean
	selection: SelectionRect | null
	containerRect?: DOMRect
	drawColor: string
	onColorChange: (color: string) => void
	drawWidth: number
	onWidthChange: (width: number) => void
	fontSize: number
	onFontSizeChange: (size: number) => void
	mosaicWidth: number
	onMosaicWidthChange: (width: number) => void
	eraserWidth: number
	onEraserWidthChange: (width: number) => void
	/** 表情面板里选中一张，交给画布决定插到哪、多大 */
	onPickSticker: (record: TStickerRecord) => void
	source?: TCapturerMessage
	/** 拖动/缩放选区期间禁用交互，避免工具栏挡在光标下误触按钮 */
	interactive: boolean
	/** 是否展示工具栏本体；拖动选区时传 false，松手后再显示 */
	visible: boolean
}

const TOOL_BUTTONS: Array<{
	tool: Tool
	title: string
	event:
		| 'RECT'
		| 'ARROW'
		| 'DRAW'
		| 'TEXT'
		| 'MOSAIC'
		| 'ERASER'
		| 'STICKER'
	icon: ReactNode
}> = [
	{ tool: 'rect', title: '框选', event: 'RECT', icon: <Square className="w-4 h-4" /> },
	{
		tool: 'arrow',
		title: '箭头',
		event: 'ARROW',
		icon: <MoveUpRight className="w-4 h-4" />,
	},
	{ tool: 'draw', title: '涂鸦', event: 'DRAW', icon: <Pencil className="w-4 h-4" /> },
	{ tool: 'text', title: '文字', event: 'TEXT', icon: <Type className="w-4 h-4" /> },
	{
		tool: 'mosaic',
		title: '马赛克',
		event: 'MOSAIC',
		icon: <Grid3x3 className="w-4 h-4" />,
	},
	{
		tool: 'eraser',
		title: '橡皮擦',
		event: 'ERASER',
		icon: <Eraser className="w-4 h-4" />,
	},
	{
		tool: 'sticker',
		title: '表情包',
		event: 'STICKER',
		icon: <Sticker className="w-4 h-4" />,
	},
]

// uTools风格的颜色选项
const COLOR_OPTIONS = [
	'#FF5F56',
	'#FFBD2E',
	'#27C93F',
	'#1E90FF',
	'#8957E5',
	'#FF78CB',
	'#000000',
	'#9E9E9E',
]

/** 单个工具按钮占宽 32px + 4px 间距 */
const TOOL_SLOT_WIDTH = 36
const STYLE_PANEL_WIDTH = 176

/** 表情面板是四列网格，比样式面板宽得多，定位要单独算 */
const STICKER_PANEL_WIDTH = 300

function ToolButton({
	title,
	active,
	danger,
	warning,
	success,
	primary,
	onClick,
	children,
}: {
	title: string
	active?: boolean
	danger?: boolean
	warning?: boolean
	success?: boolean
	primary?: boolean
	onClick: () => void
	children: ReactNode
}) {
	const tone = active
		? 'bg-[#1E90FF] text-white'
		: danger
			? 'bg-[#FF5F56] text-white hover:bg-[#FF3B30]'
			: warning
				? 'bg-[#FFA500] text-white hover:bg-[#EE9A00]'
				: success
					? 'bg-[#27C93F] text-white hover:bg-[#1DAD32]'
					: primary
						? 'bg-[#1E90FF] text-white hover:bg-[#1A7EE0]'
						: 'bg-[#3A3A3A] text-[#D8D8D8] hover:bg-[#454545]'

	return (
		<button
			title={title}
			aria-label={title}
			onClick={onClick}
			className={`w-8 h-8 shrink-0 rounded-md flex items-center justify-center transition-all ${tone}`}
		>
			{children}
		</button>
	)
}

function Separator() {
	return <div className="w-px h-5 shrink-0 bg-[#3D3D3D] mx-1" />
}

function SizeSlider({
	label,
	value,
	min,
	max,
	onChange,
}: {
	label: string
	value: number
	min: number
	max: number
	onChange: (value: number) => void
}) {
	return (
		<div className="mt-2 flex items-center gap-2">
			<span className="text-[10px] text-[#B0B0B0] w-7 shrink-0">{label}</span>
			<input
				type="range"
				min={min}
				max={max}
				value={value}
				onChange={e => onChange(parseInt(e.target.value))}
				className="flex-1 h-1 bg-[#4A4A4A] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
			/>
			<span className="text-[10px] text-white w-8 text-right tabular-nums shrink-0">
				{value}px
			</span>
		</div>
	)
}

export function ToolBar({
	activeState,
	onTriggerEvent,
	show,
	selection,
	containerRect,
	drawColor,
	onColorChange,
	drawWidth,
	onWidthChange,
	fontSize,
	onFontSizeChange,
	mosaicWidth,
	onMosaicWidthChange,
	eraserWidth,
	onEraserWidthChange,
	onPickSticker,
	source,
	interactive,
	visible,
}: TProps) {
	const toolbarRef = useRef<HTMLDivElement>(null)
	const panelRef = useRef<HTMLDivElement>(null)

	const [toolbarSize, setToolbarSize] = useState({
		width: 0,
		height: 0,
	})
	const [panelHeight, setPanelHeight] = useState(0)
	const margin = 8

	/** 文字工具下同一个滑杆控制字号 */
	const isTextMode = activeState === 'text'
	const isMosaicMode = activeState === 'mosaic'
	const isEraserMode = activeState === 'eraser'
	const isStickerMode = activeState === 'sticker'
	const sizeValue = isTextMode ? fontSize : drawWidth
	const sizeRange = isTextMode ? { min: 12, max: 48 } : { min: 1, max: 20 }
	const activeToolIndex = TOOL_BUTTONS.findIndex(
		item => item.tool === activeState,
	)

	/** 表情面板比样式面板宽，贴边定位要用各自的宽度算 */
	const panelWidth = isStickerMode ? STICKER_PANEL_WIDTH : STYLE_PANEL_WIDTH

	/**
	 * 动态计算工具栏尺寸。
	 * 必须用 layoutEffect：尺寸一出来就要赶在同一帧里把位置定好，
	 * 否则工具栏会先在默认位置露一帧，再"跳"到正确位置。
	 */
	useLayoutEffect(() => {
		if (!toolbarRef.current || !show) return

		const { width, height } = toolbarRef.current.getBoundingClientRect()

		setToolbarSize(prev =>
			prev.width === Math.ceil(width) && prev.height === Math.ceil(height)
				? prev
				: { width: Math.ceil(width), height: Math.ceil(height) },
		)
	}, [show])

	/**
	 * 样式面板和工具栏是同一组浮层，面板高度也要参与定位，
	 * 否则靠近屏幕底部时面板会被裁到屏幕外。
	 *
	 * 表情面板高度会随导入进度、列表懒加载变化，用 ResizeObserver 跟着测，
	 * 只在工具切换时量一次的话，面板定位会停在初始高度上。
	 */
	useLayoutEffect(() => {
		const panel = panelRef.current

		if (!show || activeToolIndex < 0 || !panel) {
			setPanelHeight(0)
			return
		}

		const measure = () => {
			const height = Math.ceil(panel.getBoundingClientRect().height)
			setPanelHeight(prev => (prev === height ? prev : height))
		}

		measure()

		const observer = new ResizeObserver(measure)
		observer.observe(panel)

		return () => observer.disconnect()
	}, [show, activeToolIndex, activeState])

	/**
	 * 定位在渲染期同步算出来，不再经过 useState + useEffect。
	 * 之前是 effect 里 setState，位置永远比选区慢一帧，
	 * 拖动选区时就会看到工具栏"追着跑"的延迟感。
	 */
	const position = useMemo<
		(TAbsolutePosition & { panelUp: boolean }) | undefined
	>(() => {
		if (!selection || !containerRect || toolbarSize.width <= 0 || !source) {
			return undefined
		}

		/** 用归一化后的边界，反向框选 / 拖动选区时工具栏才会跟着正确的一侧走 */
		const bounds = getSelectionBounds(selection)
		const selectionLeft = bounds.left / source.scaleFactor
		const selectionRight = (bounds.left + bounds.width) / source.scaleFactor
		const selectionBottom = (bounds.top + bounds.height) / source.scaleFactor
		const selectionTop = bounds.top / source.scaleFactor

		/** 工具栏和样式面板是一组浮层，避让屏幕边缘时按整组高度计算 */
		const stackHeight =
			toolbarSize.height + (panelHeight > 0 ? margin + panelHeight : 0)

		// 计算可用空间
		const spaceBelow = containerRect.height - selectionBottom - margin
		const spaceAbove = selectionTop - margin

		let top: number
		let panelUp = false

		if (spaceBelow >= stackHeight) {
			top = selectionBottom + margin // 下方
		} else if (spaceAbove >= stackHeight) {
			/** 下方放不下就整组翻到选区上方，面板改挂在工具栏上边，不会盖住选区 */
			top = selectionTop - margin - toolbarSize.height
			panelUp = true
		} else {
			top = selectionTop + margin // 选区几乎占满屏幕，退到选区内部
		}

		/** 兜底贴边：无论上面选到哪种方案，整组浮层都不允许超出屏幕 */
		const bottomLimit =
			panelUp || panelHeight === 0
				? containerRect.height - toolbarSize.height
				: containerRect.height - stackHeight
		top = Math.min(Math.max(top, 0), Math.max(0, bottomLimit))

		// 水平位置调整（确保不超出容器）
		let left = Math.min(selectionLeft, selectionRight)
		const maxLeft = containerRect.width - toolbarSize.width
		if (left > maxLeft) {
			left = maxLeft
		} else if (left < 0) {
			left = 0
		}

		return { top, left, panelUp }
	}, [selection, containerRect, toolbarSize, panelHeight, source])

	const panelUp = position?.panelUp ?? false

	/** 面板挂在激活的工具按钮旁（默认下方，放不下时翻到上方），并保证不出工具栏右边界 */
	const panelLeft = Math.max(
		0,
		Math.min(
			activeToolIndex * TOOL_SLOT_WIDTH,
			Math.max(0, toolbarSize.width - panelWidth),
		),
	)

	/** 拖动 / 缩放选区时把工具栏收起来，松手后再淡入（见下方 style 注释） */
	const toolbarVisible = show && visible

	return (
		<div
			ref={toolbarRef}
			className="fixed flex items-center gap-1 shrink-0 whitespace-nowrap bg-[#2C2C2C] px-2 py-1.5 rounded-lg shadow-xl z-50 border border-[#3D3D3D]"
			style={{
				left: `${position?.left ?? -9999}px`,
				top: `${position?.top ?? -9999}px`,
				// 使用内联样式确保初始渲染时有正确尺寸；opacity 为 0 时仍可测量
				visibility: show ? 'visible' : 'hidden',
				pointerEvents: toolbarVisible && interactive ? 'auto' : 'none',
				/**
				 * 隐藏必须瞬时生效：拖动刚开始就立刻消失，
				 * 不能留半透明残影在屏幕上跟着选区漂。
				 * 出现时给 120ms 淡入，观感更柔和。
				 */
				opacity: toolbarVisible ? 1 : 0,
				transition: toolbarVisible ? 'opacity 120ms ease-out' : 'none',
			}}
		>
			{TOOL_BUTTONS.map(tool => (
				<ToolButton
					key={tool.tool}
					title={tool.title}
					active={activeState === tool.tool}
					onClick={() => onTriggerEvent(tool.event)}
				>
					{tool.icon}
				</ToolButton>
			))}

			<ToolButton
				title="清除标注"
				onClick={() => onTriggerEvent('CLEAR_DRAW')}
			>
				<Trash2 className="w-4 h-4" />
			</ToolButton>

			<Separator />

			<ToolButton title="取消" danger onClick={() => onTriggerEvent('CANCEL')}>
				<X className="w-4 h-4" />
			</ToolButton>
			<ToolButton
				title="悬停窗口"
				warning
				onClick={() => onTriggerEvent('HOVER')}
			>
				<Pin className="w-4 h-4" />
			</ToolButton>

			<Separator />

			<ToolButton
				title="保存到本地"
				primary
				onClick={() => onTriggerEvent('SAVE_FILE')}
			>
				<Download className="w-4 h-4" />
			</ToolButton>
			<ToolButton
				title="保存到剪贴板"
				success
				onClick={() => onTriggerEvent('SAVE')}
			>
				<Check className="w-4 h-4" />
			</ToolButton>

			{activeToolIndex >= 0 && (
				<div
					ref={panelRef}
					className={`absolute z-[60] rounded-lg border border-[#4A4A4A] bg-[#383838] p-2 shadow-xl ${
						panelUp ? 'bottom-full mb-2' : 'top-full mt-2'
					}`}
					style={{ left: panelLeft, width: panelWidth }}
				>
					{isStickerMode ? (
						<StickerPanelBoundary>
							<StickerPanel onPick={onPickSticker} />
						</StickerPanelBoundary>
					) : isMosaicMode ? (
						<SizeSlider
							label="笔刷"
							value={mosaicWidth}
							min={8}
							max={80}
							onChange={onMosaicWidthChange}
						/>
					) : isEraserMode ? (
						<SizeSlider
							label="笔刷"
							value={eraserWidth}
							min={8}
							max={80}
							onChange={onEraserWidthChange}
						/>
					) : (
						<>
							<div className="flex items-center justify-between gap-1">
								{COLOR_OPTIONS.map(color => (
									<button
										key={color}
										title={color}
										onClick={() => onColorChange(color)}
										className={`w-4 h-4 shrink-0 rounded-sm border transition ${
											drawColor.toLowerCase() === color.toLowerCase()
												? 'border-white'
												: 'border-transparent hover:border-white/60'
										}`}
										style={{ backgroundColor: color }}
									/>
								))}
							</div>
							<input
								type="color"
								title="自定义颜色"
								className="mt-2 w-full h-6 cursor-pointer rounded bg-transparent"
								value={drawColor}
								onChange={e => onColorChange(e.target.value)}
							/>
							<SizeSlider
								label={isTextMode ? '字号' : '粗细'}
								value={sizeValue}
								min={sizeRange.min}
								max={sizeRange.max}
								onChange={value =>
									isTextMode
										? onFontSizeChange(value)
										: onWidthChange(value)
								}
							/>
						</>
					)}
				</div>
			)}
		</div>
	)
}
