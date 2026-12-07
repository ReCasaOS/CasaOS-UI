import { describe, expect, it } from 'vitest'
import { parseZapLine, parseZapLog } from './zapLine'

const T = '2026-12-07T13:12:21.013+0100'

describe('parseZapLine', () => {
	it('splits time, level, message and fields, and sets func/file/line apart', () => {
		const row = parseZapLine(`${T}\terror\tstart script failed\t{"script": "._register-ui-events.sh", "exit_code": 127, "func": "command.init.func1", "file": "github.com/x/command.go", "line": 127}`)
		expect(row).toMatchObject({ at: T, time: '13:12:21', level: 'error', message: 'start script failed' })
		expect(row.fields).toEqual([['script', '._register-ui-events.sh'], ['exit_code', '127']])
		expect(row.full).toMatchObject({ func: 'command.init.func1', file: 'github.com/x/command.go', line: 127 })
	})

	it('reads a line without fields', () => {
		expect(parseZapLine(`${T}\tinfo\tCasaOS main service is listening...`)).toMatchObject({ level: 'info', message: 'CasaOS main service is listening...', fields: [] })
	})

	it('cuts a long array to its first items and says how many more', () => {
		const events = Array.from({ length: 30 }, (_, i) => `app:e${i}`)
		const row = parseZapLine(`${T}\tinfo\talerts: subscribed\t${JSON.stringify({ events })}`)
		expect(row.fields).toEqual([['events', 'app:e0, app:e1, app:e2 … +27']])
		expect(row.full.events).toHaveLength(30)
	})

	it('keeps a tab or a brace that belongs to the message', () => {
		const row = parseZapLine(`${T}\twarn\tbad {value}\there\t{"n": 1}`)
		expect(row).toMatchObject({ level: 'warn', message: 'bad {value}\there', fields: [['n', '1']] })
		expect(parseZapLine(`${T}\twarn\tnot json\t{oops`)).toMatchObject({ message: 'not json\t{oops', fields: [] })
	})

	it('gives back a line that is not a zap line as it is', () => {
		expect(parseZapLine('goroutine 1 [running]:')).toEqual({ raw: 'goroutine 1 [running]:', level: 'info' })
		expect(parseZapLine('panic: runtime error')).toEqual({ raw: 'panic: runtime error', level: 'error' })
		expect(parseZapLine(`${T}\tnotalevel\tx`)).toMatchObject({ raw: `${T}\tnotalevel\tx` })
	})
})

describe('parseZapLog', () => {
	it('drops the empty last line and keeps the order', () => {
		const { rows, skipped } = parseZapLog(`${T}\tinfo\ta\npanic: boom\n`)
		expect(rows.map(r => r.message ?? r.raw)).toEqual(['a', 'panic: boom'])
		expect(skipped).toBe(0)
	})

	it('marks the first row of each day', () => {
		const next = '2026-12-08T00:00:01.000Z'
		const { rows } = parseZapLog(`${T}\tinfo\ta\n${T}\tinfo\tb\nplain\n${next}\tinfo\tc\n`)
		expect(rows.map(r => r.day)).toEqual(['2026-12-07', undefined, undefined, '2026-12-08'])
	})

	it('reads only the last lines and counts the others', () => {
		const { rows, skipped } = parseZapLog('a\nb\nc\n', 2)
		expect(rows.map(r => r.raw)).toEqual(['b', 'c'])
		expect(skipped).toBe(1)
	})
})
