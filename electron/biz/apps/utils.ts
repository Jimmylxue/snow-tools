import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 读取顺序：简体在前，显示名优先从简体里挑 */
const LOCALE_PRIORITY = ['zh-Hans', 'zh_CN', 'zh-Hant', 'zh_TW', 'zh_HK']

export type TAppNames = {
	appName: string
	aliases: string[]
}

async function readPlistJson(plistPath: string) {
	try {
		const { stdout } = await execFileAsync('/usr/bin/plutil', [
			'-convert',
			'json',
			'-o',
			'-',
			plistPath,
		])
		return JSON.parse(stdout) as Record<string, unknown>
	} catch {
		return null
	}
}

function readString(source: Record<string, unknown> | null, key: string) {
	const value = source?.[key]
	return typeof value === 'string' ? value.trim() : ''
}

function localeRank(locale: string) {
	const index = LOCALE_PRIORITY.indexOf(locale)
	return index === -1 ? LOCALE_PRIORITY.length : index
}

/**
 * 应用的中文名只存在包内 zh*.lproj/InfoPlist.strings 里：
 * WeChat.app 显示为「微信」、wechatwebdevtools.app 显示为「微信开发者工具」。
 */
async function readLocalizedNames(appPath: string) {
	const resourcesDir = path.join(appPath, 'Contents/Resources')
	const entries = await fs
		.readdir(resourcesDir, { withFileTypes: true })
		.catch(() => [])

	const locales = entries
		.filter(
			entry =>
				entry.isDirectory() &&
				entry.name.startsWith('zh') &&
				entry.name.endsWith('.lproj'),
		)
		.map(entry => entry.name.slice(0, -'.lproj'.length))
		.sort((a, b) => localeRank(a) - localeRank(b))

	const names = await Promise.all(
		locales.map(async locale => {
			const info = await readPlistJson(
				path.join(resourcesDir, `${locale}.lproj/InfoPlist.strings`),
			)
			return {
				locale,
				displayName: readString(info, 'CFBundleDisplayName'),
				bundleName: readString(info, 'CFBundleName'),
			}
		}),
	)

	return names.filter(name => name.displayName || name.bundleName)
}

/**
 * 显示名优先用简体中文名，其次 .app 目录名；所有中英文名字都作为检索别名。
 * 不 reject：任何应用取不到名字都不应该让整份列表失败。
 */
export async function getAppNames(
	appPath: string,
	fallback: string,
): Promise<TAppNames> {
	const [baseInfo, localized] = await Promise.all([
		readPlistJson(path.join(appPath, 'Contents/Info.plist')),
		readLocalizedNames(appPath),
	])

	const baseDisplayName = readString(baseInfo, 'CFBundleDisplayName')
	const baseName = readString(baseInfo, 'CFBundleName')
	/** 目录名通常就是 Finder 显示名；CFBundleDisplayName 可能是缩写（VS Code 是 Code） */
	const simplified = localized.filter(
		name => name.locale === 'zh-Hans' || name.locale === 'zh_CN',
	)

	const appName =
		simplified.find(name => name.displayName)?.displayName ||
		simplified.find(name => name.bundleName)?.bundleName ||
		fallback

	const aliases = [
		...new Set(
			[
				fallback,
				baseDisplayName,
				baseName,
				...localized.flatMap(name => [name.displayName, name.bundleName]),
			]
				.map(name => name.trim())
				.filter(Boolean),
		),
	]

	return { appName, aliases }
}
