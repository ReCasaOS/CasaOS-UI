import { describe, expect, it } from 'vitest'
import { guessedIcon, iconFallback, iconNameFromImage } from './appIcon'

const DI = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/'

describe('the icon guessed for an app', () => {
	it('takes the last part of the image, without its tag, from dashboardicons', () => {
		expect(iconNameFromImage('ghcr.io/louislam/uptime-kuma:1')).toBe('uptime-kuma')
		expect(guessedIcon('uptime-kuma')).toBe(`${DI}uptime-kuma.png`)
		expect(guessedIcon(iconNameFromImage(''))).toBe('')
	})

	it('falls back on icon.casaos.io only when the dashboardicons one does not load', async () => {
		expect(await iconFallback(`${DI}pihole.png`, async () => false)).toBe('https://icon.casaos.io/main/all/pihole.png')
		expect(await iconFallback(`${DI}jellyfin.png`, async () => true)).toBe('')
		// an icon the person typed is never probed nor replaced
		expect(await iconFallback('https://example.com/me.png', async () => false)).toBe('')
		expect(await iconFallback('', async () => false)).toBe('')
	})
})
