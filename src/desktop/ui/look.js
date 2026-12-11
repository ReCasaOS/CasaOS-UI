// How this device shows the desktop: bigger text, high contrast, light mode (no blur, no
// animation: cheaper for a weak device), and the accent colour taken from the wallpaper.
const KEY = 'recasaos.desktop.look'
const AMBER = '#F2B54A'
const GLASS = '#18212F' // the dark glass the accent is read on
const DEFAULT = { biggerText: false, highContrast: false, light: 'auto' }

export function readLook() {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY))
		if (saved && typeof saved === 'object') {
			return {
				biggerText: saved.biggerText === true,
				highContrast: saved.highContrast === true,
				light: ['on', 'off', 'auto'].includes(saved.light) ? saved.light : 'auto',
			}
		}
	} catch {}
	return { ...DEFAULT }
}

export function saveLook(look) {
	try {
		localStorage.setItem(KEY, JSON.stringify(look))
	} catch {}
}

/**
 * @param {{ light: 'on'|'off'|'auto' }} look this device's choice
 * @param {{ deviceMemory?: number, cores?: number, reducedMotion?: boolean, reducedTransparency?: boolean }} env the
 *   device. navigator.deviceMemory exists only in Chromium and only on a secure page (not over
 *   http://<LAN address>): without it, two cores or fewer stand for a weak device.
 * @returns {boolean} whether blur and animations are off
 */
export function lightMode(look, env) {
	if (look.light === 'on')
		return true
	if (look.light === 'off')
		return false
	const weak = env.deviceMemory ? env.deviceMemory <= 2 : Boolean(env.cores && env.cores <= 2)
	return Boolean(weak || env.reducedMotion || env.reducedTransparency)
}

// what the browser says of the device (navigator.deviceMemory, media queries)
export function deviceEnv() {
	const media = query => typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false
	return {
		deviceMemory: typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined,
		cores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined,
		reducedMotion: media('(prefers-reduced-motion: reduce)'),
		reducedTransparency: media('(prefers-reduced-transparency: reduce)'),
	}
}

function channels(hex) {
	return hex.replace('#', '').match(/\w\w/g).map(h => Number.parseInt(h, 16))
}

function luminance(hex) {
	const [r, g, b] = channels(hex).map((v) => {
		const c = v / 255
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
	})
	return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * @param {string} a a colour as #rrggbb
 * @param {string} b another
 * @returns {number} their contrast ratio (WCAG), 1 to 21
 */
export function contrast(a, b) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
	return (hi + 0.05) / (lo + 0.05)
}

const toHex = rgb => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase()

/**
 * @param {string|null} colour the wallpaper's colour (#rrggbb), null for the night scene
 * @returns {string} an accent that reads on the dark glass (4.5:1 at least)
 */
export function accentFrom(colour) {
	if (!colour || !/^#[0-9a-f]{6}$/i.test(colour))
		return AMBER
	let rgb = channels(colour)
	// mix towards white until it reads on the glass
	for (let step = 0; step < 20 && contrast(toHex(rgb), GLASS) < 4.5; step++)
		rgb = rgb.map(v => v + (255 - v) * 0.15)
	return toHex(rgb)
}

/**
 * The average colour of an image of the box (same origin), from a 32 × 32 sample.
 * @param {string} url the wallpaper's address
 * @returns {Promise<string|null>} #rrggbb, or null when it cannot be read
 */
export function averageColour(url) {
	return new Promise((resolve) => {
		const img = new Image()
		img.onload = () => {
			try {
				const canvas = document.createElement('canvas')
				canvas.width = 32
				canvas.height = 32
				const ctx = canvas.getContext('2d')
				ctx.drawImage(img, 0, 0, 32, 32)
				const data = ctx.getImageData(0, 0, 32, 32).data
				const sum = [0, 0, 0]
				for (let i = 0; i < data.length; i += 4) {
					sum[0] += data[i]
					sum[1] += data[i + 1]
					sum[2] += data[i + 2]
				}
				resolve(toHex(sum.map(v => v / (data.length / 4))))
			} catch {
				resolve(null)
			}
		}
		img.onerror = () => resolve(null)
		img.src = url
	})
}
