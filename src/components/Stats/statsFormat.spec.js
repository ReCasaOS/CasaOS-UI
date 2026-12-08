import { describe, expect, it, vi } from 'vitest'
import { cpuShare, formatDateTime, formatDuration, formatNumber, formatTime, formatValue, localeTag } from './statsFormat'

const NNBSP = ' '

describe('formatValue', () => {
	it.each([
		[0, 'bytes', 'en', '0 B'],
		[1536, 'bytes', 'en', '1.5 KB'],
		[1288490188, 'bytes', 'fr-FR', '1,2 Go'],
		[4300000, 'bytes_per_second', 'fr-FR', '4,1 Mo/s'],
		[4300000, 'bytes_per_second', 'en', '4.1 MB/s'],
		[200 * 1024, 'bytes', 'en', '200 KB'],
		[38.4, 'percent', 'fr-FR', `38${NNBSP}%`],
		[38.4, 'percent', 'en', '38%'],
		[1500, 'percent', 'en', '1,500%'],
		[1, 'flag', 'en', '1'],
		[0, 'flag', 'en', '0'],
		[2.5, 'count', 'en', '2.5'],
		[2.5, 'zzz', 'en', '2.5'],
		[3, 'packets_per_second', 'en', '3 pkt/s'],
		[3, 'ops_per_second', 'en', '3 ops/s'],
		[54.4, 'celsius', 'en', '54 °C'],
		[54.4, 'celsius', 'fr-FR', '54 °C'],
		[0, 'celsius', 'pt-BR', '0 °C'],
	])('formats %j as %s (%s)', (value, unit, locale, text) => {
		expect(formatValue(value, unit, locale)).toBe(text)
	})

	it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, -0.0001, 1e300, 2e18, '12', null, undefined, {}])('gives a hyphen for %j', (value) => {
		for (const unit of ['bytes', 'bytes_per_second', 'percent', 'count', 'flag', 'zzz']) {
			expect(formatValue(value, unit, 'en')).toBe('-')
		}
	})

	it('never writes an exponent and survives a bad locale', () => {
		expect(formatValue(1e18, 'count', 'en')).not.toMatch(/e/i)
		expect(formatValue(1e18, 'bytes', 'en')).not.toMatch(/e\+/i)
		expect(formatValue(1, 'bytes', 'not a locale!!')).toBe('1 B')
	})
})

describe('formatDuration', () => {
	const t = (key, p = {}) => key.replaceAll(/\{(\w+)\}/g, (_, k) => p[k])
	it.each([
		[(12 * 86400) + 5, '12 d'],
		[(3 * 3600) + (5 * 60), '3 h 05 min'],
		[90, '1 min'],
		[7, '7 s'],
		[Number.NaN, '-'],
		[-5, '-'],
		['x', '-'],
	])('%j gives %s', (seconds, text) => {
		expect(formatDuration(seconds, t)).toBe(text)
	})
})

describe('formatTime', () => {
	it('gives hour and minute for short ranges and a weekday for long ones', () => {
		const t0 = 1760000000
		expect(formatTime(t0, 'live', 'en')).toMatch(/\d{1,2}:\d{2}/)
		expect(formatTime(t0, '7d', 'en')).toMatch(/[a-z]{3}/i)
		expect(formatTime(Number.NaN, 'live', 'en')).toBe('-')
	})
})

describe('localeTag', () => {
	it.each([
		['fr_fr', 'fr-FR'],
		['en_us', 'en-US'],
		['zz_zz', 'en'],
		['', 'en'],
		[undefined, 'en'],
		['<b>', 'en'],
	])('%j becomes %s', (input, tag) => {
		expect(localeTag(input)).toBe(tag)
	})
})

describe('formatDateTime', () => {
	it('formats RFC 3339 and epoch seconds', () => {
		expect(formatDateTime('2026-10-20T10:00:00Z', 'en')).toContain('2026')
		expect(formatDateTime(1760000000, 'en')).toContain('2025')
	})
	it.each(['garbage', null, undefined, '', Number.NaN, 1e300, {}])('gives a hyphen for %j', (value) => {
		expect(formatDateTime(value, 'en')).toBe('-')
	})
})

describe('the number formats', () => {
	it('builds one Intl.NumberFormat per locale and options', () => {
		const Real = Intl.NumberFormat
		const spy = vi.spyOn(Intl, 'NumberFormat').mockImplementation(function (...args) { // eslint-disable-line prefer-arrow-callback -- a constructor
			return new Real(...args)
		})
		try {
			formatValue(1.5, 'count', 'de')
			formatValue(2.5, 'count', 'de')
			formatValue(3.5, 'count', 'de')
			expect(spy.mock.calls.filter(c => c[0] === 'de')).toHaveLength(1)
		} finally {
			spy.mockRestore()
		}
	})

	it('writes a number with the locale', () => {
		expect(formatNumber(0.5, 'fr')).toBe('0,5')
		expect(formatNumber(0.5, 'en')).toBe('0.5')
	})
})

describe('cpuShare', () => {
	it.each([
		[300, 1, 300],
		[300, 4, 75],
		[400, 16, 25],
	])('gives %j %% of one core as a share of a machine of %j cores: %j', (value, cores, share) => {
		expect(cpuShare(value, cores)).toBe(share)
	})

	it.each([null, undefined, 0, -2, Number.NaN])('keeps the percent of one core when the cores are %j', (cores) => {
		expect(cpuShare(300, cores)).toBe(300)
	})

	it('leaves a value it cannot show as it is', () => {
		expect(cpuShare(null, 4)).toBeNull()
		expect(cpuShare(Number.NaN, 4)).toBeNaN()
	})
})
