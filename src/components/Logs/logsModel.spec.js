import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colorOf, cursorAt, insertRows, levelOf, MAX_LINES, parseQuery, rangeBounds, skippedMarker, toRow } from './logsModel'

const line = (at, text = 'hi', extra = {}) => ({ at, app: 'jf', service: 'web', container: 'jf-web', stream: 'o', text, ...extra })
const row = (at, text) => toRow(line(`2026-11-05T${at}:00Z`, text))

describe('logsModel', () => {
	it('turns a line into a row, with its level and parsed JSON', () => {
		const r = toRow(line('2026-11-05T10:00:00.123456789Z', ' {"a":1}', { stream: 'e' }))
		expect(r).toMatchObject({ kind: 'line', app: 'jf', service: 'web', container: 'jf-web', stream: 'e', level: 'warn', json: { a: 1 } })
		expect(r.at).toBeInstanceOf(Date)
		expect(r.key).toMatch(/^jf\/web\/jf-web\/2026-11-05T10:00:00.123456789Z\/[0-9a-z]+$/)
		expect(toRow(line('2026-11-05T10:00:00Z', '{oops')).json).toBeNull()
		expect(toRow(line('2026-11-05T10:00:00Z', 'plain')).json).toBeNull()
	})

	it('turns an event into a row with a sentence', () => {
		const r = toRow({ at: '2026-11-05T10:00:00Z', app: 'jellyfin', service: 'jellyfin', container: 'jellyfin', kind: 'died', exit_code: 137 })
		expect(r).toMatchObject({ kind: 'event', level: 'error', key: 'event/jellyfin/jellyfin/died/1793872800000', text: 'jellyfin/jellyfin died, exit code 137' })
		expect(r.event.exit_code).toBe(137)
		expect(toRow({ at: '2026-11-05T10:00:00Z', app: 'a', service: 's', kind: 'stopped' }).level).toBe('warn')
		expect(toRow({ at: '2026-11-05T10:00:00Z', app: 'a', service: 's', kind: 'oom-killed' }).text).toBe('a/s oom killed')
		expect(toRow({ at: '2026-11-05T10:00:00Z', app: 'a', service: 's', kind: 'updated', from_image: 'x:1', to_image: 'x:2' })).toMatchObject({ level: 'info', text: 'a/s updated from x:1 to x:2' })
	})

	it('says an app brought back after an interrupted update or go-back, in words the page translates', () => {
		const ev = (kind, extra = {}) => toRow({ at: '2026-11-05T10:00:00Z', app: 'web', service: '', container: '', kind, ...extra })
		expect(ev('brought-back-after-interrupted-update')).toMatchObject({
			level: 'warn',
			text: 'web brought back after an interrupted update',
			say: '{who} brought back after an interrupted update',
			who: 'web',
		})
		// the journal names the images of a go-back: the sentence stays the one translated
		expect(ev('brought-back-after-interrupted-go-back', { from_image: 'x:2', to_image: 'x:1' })).toMatchObject({
			level: 'warn',
			text: 'web brought back after an interrupted go-back',
			say: '{who} brought back after an interrupted go-back',
		})
		expect(ev('died').say).toBeUndefined()

		const lang = file => JSON.parse(readFileSync(new URL(`../../assets/lang/${file}`, import.meta.url), 'utf8'))
		for (const file of ['en_US.json', 'fr_FR.json', 'pt_BR.json']) {
			for (const key of ['{who} brought back after an interrupted update', '{who} brought back after an interrupted go-back']) {
				expect(lang(file)[key], `${file}: ${key}`).toContain('{who}')
			}
		}
		expect(lang('fr_FR.json')['{who} brought back after an interrupted update']).toBe('{who} : remise en route après une mise à jour interrompue')
		expect(lang('fr_FR.json')['{who} brought back after an interrupted go-back']).toBe('{who} : remise en route après un retour arrière interrompu')
	})

	it('names a restart the box did itself, as a warning with its icon', () => {
		// as the journal records it: the service and the container, no detail
		const r = toRow({ at: '2026-11-05T10:00:00Z', app: 'a', service: 's', container: 'c', kind: 'auto-restarted', detail: '' })
		expect(r).toMatchObject({ level: 'warn', text: 'a/s restarted automatically' })
		// a container nobody followed: no service, its name
		const named = toRow({ at: '2026-11-05T10:00:00Z', app: 'a', service: '', container: 'a-web-1', kind: 'auto-restarted', detail: '' })
		expect(named.text).toBe('a/a-web-1 restarted automatically')
		expect(named.text).not.toMatch(/a\/ /)
		expect(readFileSync('src/components/Logs/LogStream.vue', 'utf8')).toContain('\'auto-restarted\': \'restart-alert\'')
	})

	it('never throws on a malformed row', () => {
		expect(toRow({ at: 'garbage', text: 'x' }).at).toEqual(new Date(0))
		expect(toRow(null).kind).toBe('line')
		expect(toRow({ at: 'x', app: 'a', service: 's', kind: 'died' }).text).toBe('a/s died')
		expect(skippedMarker(2).key).toBe('marker/0/2')
		expect(colorOf(null)).toBe(0)
	})

	it('guesses levels like the server', () => {
		expect(levelOf('e', 'ok')).toBe('warn')
		expect(levelOf('o', 'ERROR x')).toBe('error')
		expect(levelOf('o', 'level=err_x')).toBe('error')
		expect(levelOf('o', 'Warning: y')).toBe('warn')
		expect(levelOf('o', 'terror')).toBe('info')
		expect(levelOf('e', 'panic: z')).toBe('error')
	})

	it('gives a stable hue in 0..11', () => {
		expect(colorOf('jf/web')).toBe(colorOf('jf/web'))
		expect(colorOf('jf/web')).toBeGreaterThanOrEqual(0)
		expect(colorOf('jf/web')).toBeLessThan(12)
	})

	it('keeps time order across two batches without mutating its inputs', () => {
		const first = insertRows([], [row('10:02'), row('10:00')])
		const before = [...first.buffer]
		const late = [row('10:01')]
		const second = insertRows(first.buffer, late, first.keys)
		expect(second.buffer.map(r => r.at.toISOString().slice(11, 16))).toEqual(['10:00', '10:01', '10:02'])
		expect(first.buffer).toEqual(before)
		expect(late).toHaveLength(1)
		expect(second.dropped).toBe(0)
	})

	it('keeps the oldest rows when asked, for a page read before the buffer', () => {
		const full = insertRows([], Array.from({ length: MAX_LINES }, (_, i) => row(`10:${String(i % 60).padStart(2, '0')}`, `n${i}`)))
		const older = [row('09:00', 'a'), row('09:01', 'b')]
		const { buffer, keys, dropped } = insertRows(full.buffer, older, full.keys, { keep: 'oldest' })
		expect(buffer).toHaveLength(MAX_LINES)
		expect(dropped).toBe(2)
		expect(buffer.slice(0, 2).map(r => r.text)).toEqual(older.map(r => r.text))
		// the newest two are gone, and so are their keys
		expect(keys.has(full.buffer.at(-1).key)).toBe(false)
		expect(keys.has(buffer.at(-1).key)).toBe(true)
	})

	it('updates the key set of the caller in place and returns it', () => {
		const keys = new Set()
		const { buffer, keys: same } = insertRows([], [row('10:00')], keys)
		expect(same).toBe(keys)
		expect([...keys]).toEqual([buffer[0].key])
		insertRows(buffer, [row('10:01')], keys)
		expect(keys.size).toBe(2)
	})

	it('appends a newer batch the same way the sort path would place it', () => {
		const base = insertRows([], [row('10:00'), row('10:01')]).buffer
		const batch = [row('10:01', 'tie'), row('10:02'), row('10:03')]
		const appended = insertRows(base, batch).buffer
		expect(appended.slice(0, 2)).toEqual(base)
		const sorted = insertRows(base, [...batch].reverse()).buffer
		expect(appended.map(r => r.key)).toEqual(sorted.map(r => r.key))
	})

	it('drops a row whose key is already there', () => {
		const { buffer, keys } = insertRows([], [row('10:00'), row('10:00')])
		expect(buffer).toHaveLength(1)
		expect(insertRows(buffer, [row('10:00'), row('10:01')], keys).buffer).toHaveLength(2)
		expect(insertRows(buffer, [row('10:00')]).buffer).toHaveLength(1)
	})

	it('trims to MAX_LINES from the front and says how many', () => {
		const rows = Array.from({ length: MAX_LINES + 3 }, (_, i) => toRow(line(new Date(Date.UTC(2026, 10, 5, 0, 0, 0, i)).toISOString(), `l${i}`)))
		const { buffer, keys, dropped } = insertRows([], rows)
		expect(dropped).toBe(3)
		expect(buffer).toHaveLength(MAX_LINES)
		expect(buffer[0].text).toBe('l3')
		expect(keys.has(rows[0].key)).toBe(false)
		expect(keys.size).toBe(MAX_LINES)
	})

	it('keys an event on its time, whatever the zone it is written in', () => {
		const died = at => toRow({ kind: 'died', at, app: 'plex', container: 'c1' })
		const stream = died('2026-11-06T11:00:00+01:00')
		const history = died('2026-11-06T10:00:00Z')
		expect(stream.key).toBe(history.key)
		expect(insertRows([stream], [history]).buffer).toHaveLength(1)
	})

	it('builds a skipped marker', () => {
		const at = new Date(1000)
		expect(skippedMarker(4, at)).toEqual({ kind: 'marker', key: 'marker/1000/4', at, n: 4, text: '4 lines skipped' })
		expect(skippedMarker(0, at).text).toBe('catching up')
	})

	it('reads the query, strings only', () => {
		expect(parseQuery({ query: { app: ['jf', 'x'], at: '2026', box: 3 } })).toEqual({ app: 'jf', at: '2026', box: '' })
		expect(parseQuery({})).toEqual({ app: '', at: '', box: '' })
	})

	it('turns a range into bounds', () => {
		const now = new Date('2026-11-05T12:00:00Z')
		expect(rangeBounds('live', now)).toEqual({ since: null, until: null })
		expect(rangeBounds('1h', now)).toEqual({ since: new Date(now.getTime() - 3600000), until: null })
		expect(rangeBounds('7d', now).since).toEqual(new Date(now.getTime() - 7 * 86400000))
		const since = new Date(0)
		expect(rangeBounds('custom', now, { since, until: null })).toEqual({ since, until: null })
	})
})

describe('cursorAt', () => {
	it('is the nanosecond just before the moment', () => {
		expect(cursorAt('2026-11-06T10:00:04Z')).toBe('1793959203999999999:0:_')
	})
})
