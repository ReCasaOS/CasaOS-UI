import { wasStopped } from '@/components/backup/liveBackup.js'
// The figures behind the dashboard cards: curves at the scale of the Statistics window, the 7-day backup row, sparkline paths.
import { cleanSeries } from '@/components/Stats/statsData'

const BYTES_EN = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
const BYTES_FR = ['o', 'Ko', 'Mo', 'Go', 'To', 'Po']
const isNumber = v => typeof v === 'number' && Number.isFinite(v)

function curveOf(response, base, step) {
	const list = Array.isArray(response?.series) ? response.series : []
	const s = list.find(x => x && `${x.chart}/${x.name}` === base)
	return s ? cleanSeries(s.points, { stepSeconds: step }).points.map(p => ({ t: p.t, v: p.avg })) : []
}

function ratio(num, den, factor) {
	return num.map((p) => {
		const d = den.find(q => q.t === p.t)?.v
		return { t: p.t, v: p.v === null || !isNumber(d) || d <= 0 ? null : Math.min(100, (p.v / d) * factor) }
	})
}

export function hostCurves(response, { iface } = {}) {
	if (!response || typeof response !== 'object' || !Array.isArray(response.series)) {
		return { cpu: [], mem: [], rx: [], tx: [], read: [], write: [], gpu: [[], []] }
	}
	const step = response.step_seconds
	const get = base => curveOf(response, base, step)
	return {
		cpu: ratio(get('cpu/total'), get('cpu/vcpus'), 1),
		mem: ratio(get('memory/rss'), get('memory/limit'), 100),
		rx: iface ? get(`network/rx:${iface}`) : [],
		tx: iface ? get(`network/tx:${iface}`) : [],
		read: get('disk/read'),
		write: get('disk/write'),
		// at most two graphics cards, load in percent
		gpu: [get('gpu/load:0'), get('gpu/load:1')],
	}
}

export function appendPoint(curve, t, v, keep = 180) {
	return [...curve.filter(p => p.t !== t), { t, v }].sort((a, b) => a.t - b.t).slice(-keep)
}

export const latest = curve => curve.at(-1)?.v ?? null

const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const datedRuns = runs => (Array.isArray(runs) ? runs : []).filter(r => r && Number.isFinite(Date.parse(r.started_at)))

// Per local day, the last run of each app and destination: the one that decides for that pair. Restores are
// left out, and backups somebody stopped: they did not fail. The day row and the chip of the card both read this.
export function lastRunsByDay(runs) {
	const own = datedRuns(runs).filter(r => !r.restore && !wasStopped(r.error))
	const byDay = new Map()
	for (const r of own.sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))) {
		const day = dayKey(new Date(r.started_at))
		if (!byDay.has(day)) {
			byDay.set(day, new Map())
		}
		byDay.get(day).set(`${r.app}\n${r.destination}`, r)
	}
	return byDay
}

export function backupDays(runs, now = Date.now()) {
	// the oldest record of any kind: a restore proves the log reaches back that far
	const oldest = Math.min(...datedRuns(runs).map(r => Date.parse(r.started_at)))
	const byDay = lastRunsByDay(runs)
	const today = new Date(now)
	return Array.from({ length: 7 }, (_, i) => {
		const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i))
		const date = dayKey(d)
		const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
		const results = [...(byDay.get(date)?.values() ?? [])].map(r => !r.error)
		let state = 'none'
		if (results.length > 0) {
			state = results.every(Boolean) ? 'ok' : 'failed'
		} else if (!(end > oldest)) {
			state = 'unknown'
		}
		return { date, state }
	})
}

export function sparkPath(points, { width, height, max }) {
	const list = Array.isArray(points) ? points : []
	if (list.length === 0 || !(max > 0)) {
		return ''
	}
	const x = i => (list.length === 1 ? 0 : (i / (list.length - 1)) * width)
	let d = ''
	let open = false
	list.forEach((p, i) => {
		if (!isNumber(p?.v)) {
			open = false
			return
		}
		const y = height - (Math.min(Math.max(p.v, 0), max) / max) * height
		d += `${open ? 'L' : 'M'}${+x(i).toFixed(2)} ${+y.toFixed(2)}`
		open = true
	})
	return d
}

// 3 significant digits (252 MB, 23.4 GB); formatValue keeps one decimal only below 10
export function shortSize(bytes, locale) {
	if (!isNumber(bytes) || bytes < 0) {
		return '-'
	}
	const names = /^fr/i.test(locale || '') ? BYTES_FR : BYTES_EN
	let n = bytes
	let i = 0
	while (i < names.length - 1 && Number(n.toPrecision(3)) >= 1020) {
		n /= 1024
		i++
	}
	return `${localNumber(n, locale, { maximumSignificantDigits: 3 })} ${names[i]}`
}

// a number the way the interface language writes it (41,3 in French); an unknown locale falls back to English
export function localNumber(n, locale, options) {
	try {
		return new Intl.NumberFormat(locale, options).format(n)
	} catch {
		return new Intl.NumberFormat('en', options).format(n)
	}
}
