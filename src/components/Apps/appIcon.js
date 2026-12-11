// The icon guessed for an app from a name: dashboardicons.com first (homarr-labs/dashboard-icons, Apache-2.0, ~3,600
// icons), icon.casaos.io when it has none (its 508 icons, frozen since 2023, cover a few names dashboardicons spells
// differently, e.g. pihole).
const DASHBOARD_ICONS = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/'
const CASAOS_ICONS = 'https://icon.casaos.io/main/all/'

// The icon name of an image, as the form always took it: the last part of the path, without the tag.
export function iconNameFromImage(image) {
	return image ? image.split(':')[0].split('/').pop() : ''
}

export function guessedIcon(name) {
	return name ? `${DASHBOARD_ICONS}${name}.png` : ''
}

// Whether the browser can load an image. One that does not answer in time is taken as there: a box that cannot reach
// the CDN would not reach icon.casaos.io either.
export function imageLoads(url, ms = 5000) {
	return new Promise((resolve) => {
		const img = new Image()
		const timer = setTimeout(resolve, ms, true)
		img.onload = () => {
			clearTimeout(timer)
			resolve(true)
		}
		img.onerror = () => {
			clearTimeout(timer)
			resolve(false)
		}
		img.src = url
	})
}

// The icon.casaos.io icon to put in place of a guessed dashboardicons one that does not load; '' to keep the icon.
export async function iconFallback(icon, load = imageLoads) {
	if (!icon.startsWith(DASHBOARD_ICONS) || await load(icon))
		return ''
	return CASAOS_ICONS + icon.slice(DASHBOARD_ICONS.length)
}
