// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import BackupSchedules from './BackupSchedules.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const methods = BackupSchedules.methods
const card = (name, apps, extra = {}) => ({ name, apps, destination: 'nas', every: 'daily', at: '03:00', weekday: 1, keep: 7, hold_still: true, enabled: true, ...extra })

function context(schedules) {
	const ctx = {
		schedules,
		$t: (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]),
		$api: { backup: { saveSchedules: vi.fn(() => Promise.resolve({})) } },
		$buefy: { dialog: { confirm: vi.fn() }, toast: { open: vi.fn() } },
		busy: false,
		error: '',
		apps: [{ name: 'jellyfin', title: 'Jelly <b>fin</b>', icon: '' }],
		load: vi.fn(() => Promise.resolve()),
		messageOf: error => error.message,
	}
	ctx.confirmTwice = methods.confirmTwice.bind(ctx)
	ctx.titleOf = methods.titleOf.bind(ctx)
	ctx.confirmShared = methods.confirmShared.bind(ctx)
	ctx.save = methods.save.bind(ctx)

	return ctx
}

// CasaOS#308: a name makes two cards look like two backups; the same app to the same destination is not.
describe('saving schedules that name the same app and destination twice', () => {
	it('asks first, says which app, escapes it, and saves only on the go-ahead', async () => {
		const ctx = context([card('Daily', ['jellyfin']), card('Nightly', ['jellyfin', 'blog'], { at: '04:00' })])
		await methods.save.call(ctx)

		expect(ctx.$api.backup.saveSchedules).not.toHaveBeenCalled()
		const { message, onConfirm } = ctx.$buefy.dialog.confirm.mock.calls[0][0]
		expect(message).toContain('Jelly &lt;b&gt;fin&lt;/b&gt; \u2192 nas')
		expect(message).not.toContain('<b>')

		await onConfirm()
		const rows = ctx.$api.backup.saveSchedules.mock.calls[0][0]
		expect(rows.map(row => [row.app, row.name])).toEqual([['jellyfin', 'Daily'], ['jellyfin', 'Nightly'], ['blog', 'Nightly']])
	})

	it('asks again when the list changed while the question was open', async () => {
		const ctx = context([card('Daily', ['jellyfin']), card('Nightly', ['jellyfin'])])
		await methods.save.call(ctx)
		const { onConfirm } = ctx.$buefy.dialog.confirm.mock.calls[0][0]

		ctx.schedules = [card('Daily', ['jellyfin']), card('Other', ['jellyfin'])]
		await onConfirm()

		expect(ctx.$api.backup.saveSchedules).not.toHaveBeenCalled()
		expect(ctx.$buefy.dialog.confirm).toHaveBeenCalledTimes(2)
	})

	it('saves at once when no two cards share an app and a destination', async () => {
		const ctx = context([card('Daily', ['jellyfin']), card('Nightly', ['blog'])])
		await methods.save.call(ctx)

		expect(ctx.$buefy.dialog.confirm).not.toHaveBeenCalled()
		expect(ctx.$api.backup.saveSchedules).toHaveBeenCalledTimes(1)
	})
})
