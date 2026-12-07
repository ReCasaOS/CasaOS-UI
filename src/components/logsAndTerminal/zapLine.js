import { levelOf } from '@/components/Logs/logsModel'

// A line of the core's log, written by zap's console encoder: time, level, message, then the fields as one JSON object, tab apart.
const LEVELS = new Set(['debug', 'info', 'warn', 'error', 'dpanic', 'panic', 'fatal'])
const TIME = /^\d{4}-\d\d-\d\dT(\d\d:\d\d:\d\d)[\d.]*(?:Z|[+-]\d\d:?\d\d)$/
// where the line was written: shown only when the row is opened, with every field
const WHERE = ['func', 'file', 'line']
const SHOWN_ITEMS = 3

function short(v) {
	if (Array.isArray(v)) {
		const head = v.slice(0, SHOWN_ITEMS).map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(', ')
		return v.length > SHOWN_ITEMS ? `${head} … +${v.length - SHOWN_ITEMS}` : head
	}
	return typeof v === 'string' ? v : JSON.stringify(v)
}

// the fields: the last tab-separated part that reads as a JSON object (a message may hold a tab or a brace itself)
function splitFields(text) {
	for (let i = text.lastIndexOf('\t{'); i > 0; i = text.lastIndexOf('\t{', i - 1)) {
		try {
			const fields = JSON.parse(text.slice(i + 1))
			if (fields && typeof fields === 'object' && !Array.isArray(fields))
				return [text.slice(0, i), fields]
		} catch {}
	}
	return [text, {}]
}

export function parseZapLine(line) {
	const [at, level, ...rest] = line.split('\t')
	const time = TIME.exec(at)?.[1]
	// not a zap line (a panic and its trace): as it is, with the Logs page's guess of its level
	if (!time || !LEVELS.has(level) || !rest.length)
		return { raw: line, level: levelOf('', line) }
	const [message, full] = splitFields(rest.join('\t'))
	const fields = Object.entries(full).filter(([k]) => !WHERE.includes(k)).map(([k, v]) => [k, short(v)])
	return { at, time, level, message, fields, full }
}

// the last `last` lines read, and how many came before them
export function parseZapLog(text, last = Infinity) {
	const lines = String(text ?? '').split('\n')
	if (lines.at(-1) === '')
		lines.pop()
	let day = ''
	const rows = lines.slice(-last).map((line) => {
		const row = parseZapLine(line)
		// the first row of each day carries its date: the file spans months, a row shows its time only
		if (row.at && row.at.slice(0, 10) !== day)
			row.day = day = row.at.slice(0, 10)
		return row
	})
	return { skipped: Math.max(0, lines.length - last), rows }
}
