import {
	SelectionRect,
	TArrowAnnotation,
	TPaintStroke,
	TRectangleAnnotation,
	TStickerAnnotation,
	TTextAnnotation,
} from '../type'

/** 输入框预览和画布最终渲染必须用同一套字体设置，否则提交后位置会跳 */
export const CAPTURER_TEXT_FONT_FAMILY =
	'-apple-system, "PingFang SC", "Helvetica Neue", sans-serif'
export const CAPTURER_TEXT_LINE_HEIGHT = 1.3
/** 文字虚拟边框四周等量留白 */
export const CAPTURER_TEXT_BOX_PADDING = 4

function drawTextAnnotation(
	ctx: CanvasRenderingContext2D,
	text: TTextAnnotation,
) {
	const { width, height } = getCanvasTextBounds(text.content, text.size)

	ctx.save()
	ctx.font = `${text.size}px ${CAPTURER_TEXT_FONT_FAMILY}`
	ctx.fillStyle = text.color
	ctx.textBaseline = 'top'

	/** 以包围盒中心为锚点旋转，和 DOM 边框层的 transform-origin 保持一致 */
	ctx.translate(text.x + width / 2, text.y + height / 2)
	ctx.rotate(((text.rotation || 0) * Math.PI) / 180)
	ctx.translate(-width / 2, -height / 2)

	text.content.split('\n').forEach((line, index) => {
		ctx.fillText(line, 0, index * text.size * CAPTURER_TEXT_LINE_HEIGHT)
	})

	ctx.restore()
}

let measureCanvas: HTMLCanvasElement | null = null

function getMeasureContext() {
	if (typeof document === 'undefined') {
		return null
	}

	measureCanvas = measureCanvas ?? document.createElement('canvas')

	return measureCanvas.getContext('2d')
}

/** 量一段文字的包围盒，字体设置必须和绘制时一致 */
export function measureTextSize(content: string, size: number) {
	const ctx = getMeasureContext()
	const lines = content.length ? content.split('\n') : ['']

	if (!ctx) {
		return { width: 0, height: lines.length * size * CAPTURER_TEXT_LINE_HEIGHT }
	}

	ctx.font = `${size}px ${CAPTURER_TEXT_FONT_FAMILY}`

	return {
		width: lines.reduce(
			(max, line) => Math.max(max, ctx.measureText(line).width),
			0,
		),
		height: lines.length * size * CAPTURER_TEXT_LINE_HEIGHT,
	}
}

/**
 * 画布上文字实际占用的包围盒。
 * canvas 用 textBaseline: 'top' 逐行绘制，行高余量全落在最后一行下方，
 * 所以字形高度不是 行数 * 行高。
 */
export function getCanvasTextBounds(content: string, size: number) {
	const { width } = measureTextSize(content, size)
	const lines = content.length ? content.split('\n') : ['']

	return {
		width,
		height: (lines.length - 1) * size * CAPTURER_TEXT_LINE_HEIGHT + size,
	}
}

/** 马赛克的像素块大小（画布设备像素） */
const MOSAIC_BLOCK_SIZE = 14

let paintCache: {
	background: HTMLImageElement
	width: number
	height: number
	pixelated: HTMLCanvasElement
} | null = null

/** 画笔预览用的临时图层，尺寸跟随画布复用 */
let previewLayer: HTMLCanvasElement | null = null

function createLayerCanvas(width: number, height: number) {
	const canvas = document.createElement('canvas')
	canvas.width = width
	canvas.height = height
	return canvas
}

/** 像素化底图只在背景或尺寸变化时重建 */
function getPixelatedLayer(
	background: HTMLImageElement,
	width: number,
	height: number,
) {
	if (
		paintCache &&
		paintCache.background === background &&
		paintCache.width === width &&
		paintCache.height === height
	) {
		return paintCache.pixelated
	}

	const block = Math.max(2, Math.round(MOSAIC_BLOCK_SIZE))
	const small = document.createElement('canvas')
	small.width = Math.max(1, Math.ceil(width / block))
	small.height = Math.max(1, Math.ceil(height / block))
	small
		.getContext('2d', { colorSpace: 'display-p3' })!
		.drawImage(background, 0, 0, small.width, small.height)

	const pixelated = createLayerCanvas(width, height)
	const pixelatedCtx = pixelated.getContext('2d', {
		colorSpace: 'display-p3',
	})!
	pixelatedCtx.imageSmoothingEnabled = false
	pixelatedCtx.drawImage(small, 0, 0, width, height)

	paintCache = { background, width, height, pixelated }

	return pixelated
}

/**
 * 把一条笔画画到标注图层上。
 * 马赛克用像素化底图当 strokeStyle 的 pattern，坐标和画布对齐，
 * 这样一条普通 stroke 就能直接把马赛克"刷"进同一条有序图层。
 */
function drawPaintStroke(
	ctx: CanvasRenderingContext2D,
	stroke: TPaintStroke,
	pixelated: HTMLCanvasElement,
) {
	if (stroke.path.length === 0) return

	ctx.save()
	ctx.lineCap = 'round'
	ctx.lineJoin = 'round'
	ctx.lineWidth = stroke.width

	if (stroke.kind === 'eraser') {
		ctx.globalCompositeOperation = 'destination-out'
		ctx.strokeStyle = '#000'
		ctx.fillStyle = '#000'
	} else if (stroke.kind === 'mosaic') {
		const pattern = ctx.createPattern(pixelated, 'no-repeat')

		if (!pattern) {
			ctx.restore()
			return
		}

		ctx.strokeStyle = pattern
		ctx.fillStyle = pattern
	} else {
		ctx.strokeStyle = stroke.color
		ctx.fillStyle = stroke.color
	}

	ctx.beginPath()

	if (stroke.path.length === 1) {
		ctx.arc(
			stroke.path[0].x,
			stroke.path[0].y,
			stroke.width / 2,
			0,
			Math.PI * 2,
		)
		ctx.fill()
		ctx.restore()
		return
	}

	ctx.moveTo(stroke.path[0].x, stroke.path[0].y)
	for (let index = 1; index < stroke.path.length; index += 1) {
		ctx.lineTo(stroke.path[index].x, stroke.path[index].y)
	}
	ctx.stroke()

	ctx.restore()
}

type TAnnotationObject =
	| { kind: 'rect'; z: number; rect: TRectangleAnnotation }
	| { kind: 'arrow'; z: number; arrow: TArrowAnnotation }
	| { kind: 'text'; z: number; text: TTextAnnotation }
	| { kind: 'sticker'; z: number; sticker: TStickerAnnotation }

/**
 * 合成片段：一段连续的画笔图层，或一个标注对象占位。
 * 对象只存「类型 + z」而不是对象本身：拖动 / 缩放时对象数据每帧都在变，
 * 缓存里留着旧引用会把贴纸画在上一帧的位置。
 */
type TCompositionPiece =
	| { type: 'paint'; canvas: HTMLCanvasElement }
	| { type: 'object'; kind: TAnnotationObject['kind']; z: number }

let compositionCache: {
	background: HTMLImageElement
	width: number
	height: number
	paints: TPaintStroke[]
	/** 对象种类 + z 的顺序签名：位置 / 尺寸变化不影响分段，拖动时能复用缓存 */
	zSignature: string
	pieces: TCompositionPiece[]
} | null = null

function drawRectangleAnnotation(
	ctx: CanvasRenderingContext2D,
	rect: TRectangleAnnotation,
) {
	const x = Math.min(rect.start.x, rect.end.x)
	const y = Math.min(rect.start.y, rect.end.y)
	const width = Math.abs(rect.end.x - rect.start.x)
	const height = Math.abs(rect.end.y - rect.start.y)

	ctx.strokeStyle = rect.color
	ctx.lineWidth = rect.width
	ctx.strokeRect(x, y, width, height)
}

function drawAnnotationObject(
	ctx: CanvasRenderingContext2D,
	object: TAnnotationObject,
) {
	if (object.kind === 'rect') {
		drawRectangleAnnotation(ctx, object.rect)
		return
	}

	if (object.kind === 'arrow') {
		drawArrow(ctx, object.arrow)
		return
	}

	if (object.kind === 'text') {
		if (object.text.content) {
			drawTextAnnotation(ctx, object.text)
		}
		return
	}

	drawStickerAnnotation(ctx, object.sticker)
}

/**
 * 按创建顺序（z）把画笔和各类标注合成为有序片段。
 *
 * 画笔是连续绘制的一整段，遇到其它标注就断开成新的一段，
 * 这样「先贴表情再画线」时线能压住表情，反过来表情也能压住更早的线。
 * 橡皮擦只作用于画笔段：按 z 顺序擦除它之前的所有画笔内容，
 * 不会被已经断开的段挡住，也不会误伤表情 / 文字 / 矩形。
 */
function buildComposition(
	background: HTMLImageElement,
	width: number,
	height: number,
	paints: TPaintStroke[],
	objects: TAnnotationObject[],
): TCompositionPiece[] {
	const sortedObjects = [...objects].sort((a, b) => a.z - b.z)
	const zSignature = sortedObjects
		.map(object => `${object.kind}:${object.z}`)
		.join('|')

	if (
		compositionCache &&
		compositionCache.background === background &&
		compositionCache.width === width &&
		compositionCache.height === height &&
		compositionCache.paints === paints &&
		compositionCache.zSignature === zSignature
	) {
		return compositionCache.pieces
	}

	const pixelated = getPixelatedLayer(background, width, height)
	const sortedPaints = [...paints].sort((a, b) => a.z - b.z)
	const pieces: TCompositionPiece[] = []
	const segments: HTMLCanvasElement[] = []

	let currentSegment: HTMLCanvasElement | null = null

	const ensureSegment = () => {
		if (!currentSegment) {
			currentSegment = createLayerCanvas(width, height)
			segments.push(currentSegment)
			pieces.push({ type: 'paint', canvas: currentSegment })
		}

		return currentSegment
	}

	let paintIndex = 0
	let objectIndex = 0

	while (
		paintIndex < sortedPaints.length ||
		objectIndex < sortedObjects.length
	) {
		const nextPaint = sortedPaints[paintIndex]
		const nextObject = sortedObjects[objectIndex]
		const paintFirst =
			nextPaint !== undefined &&
			(nextObject === undefined || nextPaint.z < nextObject.z)

		if (paintFirst) {
			if (nextPaint.kind === 'eraser') {
				for (const segment of segments) {
					drawPaintStroke(
						segment.getContext('2d', { colorSpace: 'display-p3' })!,
						nextPaint,
						pixelated,
					)
				}
			} else {
				drawPaintStroke(
					ensureSegment().getContext('2d', {
						colorSpace: 'display-p3',
					})!,
					nextPaint,
					pixelated,
				)
			}

			paintIndex += 1
			continue
		}

		/** 标注对象把画笔切成前后两段 */
		currentSegment = null
		pieces.push({ type: 'object', kind: nextObject.kind, z: nextObject.z })
		objectIndex += 1
	}

	compositionCache = {
		background,
		width,
		height,
		paints,
		zSignature,
		pieces,
	}

	return pieces
}

/**
 * 箭头标注：线段 + 末端实心三角箭头。
 * 线头缩进到三角内部、三角尺寸随拖动距离收敛，短箭头也不会画成畸形的残片。
 */
function drawArrow(ctx: CanvasRenderingContext2D, arrow: TArrowAnnotation) {
	const { start, end, color, width } = arrow
	const dx = end.x - start.x
	const dy = end.y - start.y
	const length = Math.hypot(dx, dy)

	if (length < 1) return

	const angle = Math.atan2(dy, dx)
	const headLength = Math.min(Math.max(width * 4.5, 12), length)
	const headWidth = Math.min(Math.max(width * 2.4, 8), length * 0.9)
	const shaftLength = Math.max(length - headLength * 0.75, 0)

	ctx.save()
	ctx.strokeStyle = color
	ctx.fillStyle = color
	ctx.lineWidth = width
	ctx.lineCap = 'round'
	ctx.lineJoin = 'round'

	if (shaftLength > 0) {
		ctx.beginPath()
		ctx.moveTo(start.x, start.y)
		ctx.lineTo(
			start.x + Math.cos(angle) * shaftLength,
			start.y + Math.sin(angle) * shaftLength,
		)
		ctx.stroke()
	}

	const baseX = end.x - Math.cos(angle) * headLength
	const baseY = end.y - Math.sin(angle) * headLength
	const normalX = -Math.sin(angle) * (headWidth / 2)
	const normalY = Math.cos(angle) * (headWidth / 2)

	ctx.beginPath()
	ctx.moveTo(end.x, end.y)
	ctx.lineTo(baseX + normalX, baseY + normalY)
	ctx.lineTo(baseX - normalX, baseY - normalY)
	ctx.closePath()
	ctx.fill()

	ctx.restore()
}

/**
 * 从已合成标注的画布上按选区裁出设备像素图，
 * 主进程拿到的就是最终结果，不再二次截屏
 */
export function cropCanvasToPngBytes(
	canvas: HTMLCanvasElement,
	rect: { x: number; y: number; width: number; height: number },
) {
	const offscreen = document.createElement('canvas')
	offscreen.width = rect.width
	offscreen.height = rect.height

	const ctx = offscreen.getContext('2d', {
		colorSpace: 'display-p3',
	})!
	ctx.drawImage(
		canvas,
		rect.x,
		rect.y,
		rect.width,
		rect.height,
		0,
		0,
		rect.width,
		rect.height,
	)

	return new Promise<Uint8Array>((resolve, reject) => {
		offscreen.toBlob(async blob => {
			if (!blob) {
				reject(new Error('选区导出失败：canvas.toBlob 返回空'))
				return
			}

			resolve(new Uint8Array(await blob.arrayBuffer()))
		}, 'image/png')
	})
}

/**
 * 贴纸图片缓存。
 * 用同一个 HTMLImageElement 既给画布 drawImage，也给 DOM 控制框做背景，
 * 避免同一张表情被解码两次。
 */
const stickerImages = new Map<string, HTMLImageElement>()

/**
 * 取（或开始加载）贴纸图片。
 * onReady 在解码完成后触发一次，调用方用它把画布重绘一帧，
 * 否则刚插入的那一瞬间 drawImage 拿到的是还没解码的空图。
 */
export function loadStickerImage(src: string, onReady?: () => void) {
	const cached = stickerImages.get(src)

	if (cached) {
		if (cached.complete && cached.naturalWidth > 0) {
			onReady?.()
			return cached
		}
		if (onReady) cached.addEventListener('load', onReady, { once: true })
		return cached
	}

	const image = new Image()
	image.decoding = 'sync'
	if (onReady) image.addEventListener('load', onReady, { once: true })
	image.src = src
	stickerImages.set(src, image)

	return image
}

/** 截图关闭时统一释放，blob URL 对应的解码图不能一直挂在缓存里 */
export function clearStickerImages() {
	stickerImages.clear()
}

function drawStickerAnnotation(
	ctx: CanvasRenderingContext2D,
	sticker: TStickerAnnotation,
) {
	const image = stickerImages.get(sticker.src)
	if (!image || !image.complete || image.naturalWidth === 0) return

	ctx.save()
	/** 和 DOM 控制框一样绕中心旋转，两边才对得齐 */
	ctx.translate(sticker.x + sticker.width / 2, sticker.y + sticker.height / 2)
	ctx.rotate(((sticker.rotation || 0) * Math.PI) / 180)
	ctx.drawImage(
		image,
		-sticker.width / 2,
		-sticker.height / 2,
		sticker.width,
		sticker.height,
	)
	ctx.restore()
}

export function drawCanvasImage(
	canvas: HTMLCanvasElement,
	backgroundImage: HTMLImageElement,
	rectangles: TRectangleAnnotation[],
	selection: SelectionRect | null,
	currentRectangle: TRectangleAnnotation | null,
	paints: TPaintStroke[],
	currentPaint: TPaintStroke | null,
	texts: TTextAnnotation[],
	arrows: TArrowAnnotation[],
	currentArrow: TArrowAnnotation | null,
	stickers: TStickerAnnotation[],
) {
	const ctx = canvas.getContext('2d', { colorSpace: 'display-p3' })!
	ctx.clearRect(0, 0, canvas.width, canvas.height)

	// 1. 首先绘制原始图像
	ctx.drawImage(backgroundImage, 0, 0, canvas.width, canvas.height)

	// 2. 如果有选区，处理变暗效果
	if (selection) {
		ctx.save()

		const { start, end } = selection
		const x = Math.min(start.x, end.x)
		const y = Math.min(start.y, end.y)
		const width = Math.abs(end.x - start.x)
		const height = Math.abs(end.y - start.y)

		// 3. 创建变暗效果（选区外的区域）
		// 3.1 绘制整个画布变暗
		ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
		ctx.fillRect(0, 0, canvas.width, canvas.height)

		// 3.2 使用合成模式恢复选区内的亮度
		ctx.globalCompositeOperation = 'destination-out'
		ctx.fillRect(x, y, width, height)

		// 4. 恢复合成模式并绘制选区边框
		// ctx.globalCompositeOperation = 'source-over'
		// ctx.strokeStyle = 'red'
		// ctx.lineWidth = 2
		// ctx.setLineDash([5, 5])
		// ctx.strokeRect(x, y, width, height)
		// ctx.setLineDash([])

		ctx.restore()

		// 5. 重新绘制选区内的原始图像（保持亮度）
		ctx.save()
		ctx.beginPath()
		ctx.rect(x, y, width, height)
		ctx.closePath()
		ctx.clip()
		ctx.drawImage(backgroundImage, 0, 0, canvas.width, canvas.height)
		ctx.restore()
	}

	// 3. 按创建顺序（z）合成所有标注：画笔段与对象交替，后创建的压在上面
	const objects: TAnnotationObject[] = [
		...rectangles.map(rect => ({ kind: 'rect' as const, z: rect.z, rect })),
		...arrows.map(arrow => ({ kind: 'arrow' as const, z: arrow.z, arrow })),
		...texts.map(text => ({ kind: 'text' as const, z: text.z, text })),
		...stickers.map(sticker => ({
			kind: 'sticker' as const,
			z: sticker.z,
			sticker,
		})),
	]

	for (const piece of buildComposition(
		backgroundImage,
		canvas.width,
		canvas.height,
		paints,
		objects,
	)) {
		if (piece.type === 'paint') {
			ctx.drawImage(piece.canvas, 0, 0)
			continue
		}

		/** 缓存里只有 z 占位，绘制时按当前状态取对象，拖动 / 缩放才是实时的 */
		const object = objects.find(
			item => item.kind === piece.kind && item.z === piece.z,
		)

		if (object) {
			drawAnnotationObject(ctx, object)
		}
	}

	// 正在拖动的标注创建时间最新，直接画在最上层
	if (currentRectangle) {
		drawRectangleAnnotation(ctx, currentRectangle)
	}

	if (currentArrow) {
		drawArrow(ctx, currentArrow)
	}

	/**
	 * 画笔预览：涂鸦 / 马赛克直接叠在最上层（最新一笔 z 最大）。
	 * 橡皮擦拖动期间不预渲染，靠笔刷圆圈提示位置，松手时一次性擦除。
	 */
	if (currentPaint && currentPaint.kind !== 'eraser') {
		const preview =
			previewLayer &&
			previewLayer.width === canvas.width &&
			previewLayer.height === canvas.height
				? previewLayer
				: (previewLayer = createLayerCanvas(
						canvas.width,
						canvas.height,
					))
		const previewCtx = preview.getContext('2d', {
			colorSpace: 'display-p3',
		})!

		previewCtx.clearRect(0, 0, canvas.width, canvas.height)
		drawPaintStroke(
			previewCtx,
			currentPaint,
			getPixelatedLayer(backgroundImage, canvas.width, canvas.height),
		)
		ctx.drawImage(preview, 0, 0)
	}
}
