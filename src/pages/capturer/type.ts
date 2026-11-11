export type Tool =
	| 'select'
	| 'draw'
	| 'rect'
	| 'arrow'
	| 'text'
	| 'mosaic'
	| 'eraser'
	| 'sticker'

export type Position = {
	x: number
	y: number
}

/** 所有标注共用的层级值：创建时递增，越大越晚创建、画得越靠上 */
export type TAnnotationBase = {
	z: number
}

/** 框选标注 */
export type TRectangleAnnotation = TAnnotationBase & {
	start: Position
	end: Position
	color: string
	width: number
}

/** 文字标注，坐标与字号均为画布设备像素，rotation 为绕文字包围盒中心的顺时针角度 */
export type TTextAnnotation = TAnnotationBase & {
	x: number
	y: number
	content: string
	color: string
	size: number
	rotation: number
}

export type TTextTransform =
	| { mode: 'move'; index: number; offsetX: number; offsetY: number }
	| {
		mode: 'scale'
		index: number
		centerX: number
		centerY: number
		startDistance: number
		startSize: number
		startWidth: number
		startHeight: number
	}
	| {
		mode: 'rotate'
		index: number
		centerX: number
		centerY: number
		startAngle: number
		startRotation: number
	}

export type SelectionRect = {
	start: Position
	end: Position
}

/** 选区统一成左上角 + 宽高，反向框选也不会算错 */
export type TSelectionBounds = {
	left: number
	top: number
	width: number
	height: number
}

/** 选区可拖动的八个缩放手柄，n/s/e/w 为边缘中点，其余为四角 */
export type TSelectionHandle =
	| 'nw'
	| 'n'
	| 'ne'
	| 'e'
	| 'se'
	| 's'
	| 'sw'
	| 'w'

/** 拖动选区本体（move）或拖动某个手柄（resize），坐标均为画布设备像素 */
export type TSelectionDrag =
	| {
		mode: 'move'
		/** 按下瞬间的选区边界，作为整段拖动的基准，避免逐帧累加误差 */
		bounds: TSelectionBounds
		originX: number
		originY: number
	}
	| {
		mode: 'resize'
		/** 按下的缩放手柄 */
		handle: TSelectionHandle
		bounds: TSelectionBounds
		originX: number
		originY: number
	}

/** 对已画的框选矩形做二次调整：整体移动或拖手柄改尺寸，坐标为画布设备像素 */
export type TRectTransform =
	| {
			mode: 'move'
			index: number
			/** 按下瞬间的包围盒，作为整段拖动的基准 */
			bounds: TSelectionBounds
			originX: number
			originY: number
		}
	| {
			mode: 'resize'
			index: number
			handle: TSelectionHandle
			bounds: TSelectionBounds
			originX: number
			originY: number
		}

/** 箭头标注，坐标为画布设备像素，从 start 指向 end */
export type TArrowAnnotation = TAnnotationBase & {
	start: Position
	end: Position
	color: string
	width: number
}

/** 画笔类笔画；涂鸦、马赛克、橡皮擦存在同一个有序数组里，层序才正确 */
export type TPaintStroke = TAnnotationBase &
	(
		| { kind: 'pen'; path: Position[]; color: string; width: number }
		| { kind: 'mosaic'; path: Position[]; width: number }
		| { kind: 'eraser'; path: Position[]; width: number }
	)

/**
 * 表情贴纸。
 * 单独成对象而不是塞进 TPaintStroke：贴纸要能二次拖动、缩放、旋转，
 * 笔画那种「一条路径画完就定死」的模型改不动它。
 * 坐标、宽高均为画布设备像素，rotation 绕贴纸中心顺时针。
 */
export type TStickerAnnotation = TAnnotationBase & {
	/** 对应表情库里的 id，插入次数统计要用 */
	id: string
	/** blob: URL，画布和 DOM 控制框共用同一份图 */
	src: string
	x: number
	y: number
	width: number
	height: number
	rotation: number
}

export type TStickerTransform =
	| { mode: 'move'; index: number; offsetX: number; offsetY: number }
	| {
			mode: 'scale'
			index: number
			centerX: number
			centerY: number
			startDistance: number
			startWidth: number
			startHeight: number
		}
	| {
			mode: 'rotate'
			index: number
			centerX: number
			centerY: number
			startAngle: number
			startRotation: number
		}

export type TAbsolutePosition = {
	left: number
	top: number
}

export type TCurrentMouseInfo = {
	clientX: number
	clientY: number
	x: number
	y: number
}
