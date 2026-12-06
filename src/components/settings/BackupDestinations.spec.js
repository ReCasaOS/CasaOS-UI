// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import BackupDestinations from './BackupDestinations.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const landing = BackupDestinations.methods.landingAddress

// The page the provider sends the browser back to is the one the link names:
// Microsoft's is localhost, Google's and Dropbox's 127.0.0.1.
describe('the address the sign-in lands on', () => {
	it.each([
		['https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=x&redirect_uri=http%3A%2F%2Flocalhost%3A53682%2F&state=s', 'localhost:53682'],
		['https://accounts.google.com/o/oauth2/auth?redirect_uri=http%3A%2F%2F127.0.0.1%3A53682%2F&state=s', '127.0.0.1:53682'],
	])('is read from the link', (url, want) => {
		expect(landing(url)).toBe(want)
	})

	it.each(['', 'not a link', 'https://www.dropbox.com/oauth2/authorize?state=s'])('falls back to rclone\'s own when the link says nothing: %s', (url) => {
		expect(landing(url)).toBe('127.0.0.1:53682')
	})
})

// CasaOS#176: a destination is changed in place, a Google Drive one given an app of one's own and a new token.
describe('changing a destination', () => {
	const methods = BackupDestinations.methods
	function context(api) {
		const ctx = {
			$api: { backup: api },
			$el: {},
			$nextTick: fn => fn(),
			draft: {},
			signIn: { url: 'x', redirected: 'y' },
			error: '',
			busy: '',
			toastError: vi.fn(),
			messageOf: error => error.message,
			load: vi.fn(() => Promise.resolve()),
			check: vi.fn(() => Promise.resolve()),
		}
		ctx.resetDraft = methods.resetDraft.bind(ctx)
		return ctx
	}

	it('opens the form on the destination, its name and type locked and every option blank', async () => {
		const getDestination = vi.fn(() => Promise.resolve({ data: { data: { backend: 'drive', encrypted: true } } }))
		const ctx = context({ getDestination })
		await methods.startEdit.call(ctx, 'Google Drive')
		expect(getDestination).toHaveBeenCalledWith('Google Drive')
		expect(ctx.draft.editing).toBe('Google Drive')
		expect(ctx.draft.backend).toBe('drive')
		expect(ctx.draft.rows.map(row => row.key)).toEqual(['client_id', 'client_secret', 'token'])
		expect(ctx.draft.rows.every(row => row.value === '')).toBe(true)
		expect(ctx.signIn).toEqual({ url: '', redirected: '' })
	})

	it('sends only the options filled in, then checks the destination again', async () => {
		const updateDestination = vi.fn(() => Promise.resolve({}))
		const ctx = context({ updateDestination })
		ctx.draft = { name: 'Google Drive', backend: 'drive', editing: 'Google Drive', rows: [{ key: 'client_id', value: 'id.apps.googleusercontent.com' }, { key: 'client_secret', value: 's' }, { key: 'token', value: '{"access_token":"a"}' }, { key: 'scope', value: '' }] }
		await methods.saveChanges.call(ctx)
		expect(updateDestination).toHaveBeenCalledWith('Google Drive', { client_id: 'id.apps.googleusercontent.com', client_secret: 's', token: '{"access_token":"a"}' })
		expect(ctx.check).toHaveBeenCalledWith('Google Drive')
		expect(ctx.draft.editing).toBe('')
	})

	it('signs in with the app typed in the rows', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const signIn = vi.fn(() => Promise.resolve({ data: { data: { url: 'https://accounts.google.com/o/oauth2/auth?state=s' } } }))
		const ctx = context({ signIn })
		ctx.draft = { backend: 'drive', rows: [{ key: 'client_id', value: ' id.apps.googleusercontent.com ' }, { key: 'client_secret', value: 's' }, { key: 'token', value: '' }] }
		await methods.startSignIn.call(ctx)
		expect(signIn).toHaveBeenCalledWith('drive', { client_id: 'id.apps.googleusercontent.com', client_secret: 's' })
		open.mockRestore()
	})
})

// The owner's box, 2026-12-06: radarr failed in the night's go. Finish the backup runs again what the go left undone,
// one force per couple, both names always sent: a body without them would run every schedule.
describe('finishing the backup', () => {
	const { unfinished, unfinishedApps } = BackupDestinations.computed
	const couple = (app, state, more = {}) => ({ app, destination: 'GDrive', state, running: false, last_run_at: '2026-12-06T03:49:00Z', ...more })

	it('lists what failed or was stopped, while nothing runs', async () => {
		const { backupStatus } = await import('@/service/backupStatus')
		backupStatus.ok = true
		backupStatus.states = [couple('radarr', 'failed'), couple('plex', 'late'), couple('sonarr', 'ok'), couple('jellyfin', 'failed', { running: true }), couple('immich', 'never')]
		const idle = { backups: [], passes: [{ origin: 'scheduled', finished_at: '2026-12-06T04:31:00Z' }] }
		const ctx = { restarted: {}, $t: key => key, running: idle, runningAnswered: true }

		// a late one is the scheduler's to catch up
		expect(unfinished.call(ctx).map(c => c.app)).toEqual(['radarr'])
		// started again: hidden while its last run is still the one that failed, back if a newer one fails too
		expect(unfinished.call({ ...ctx, restarted: { 'radarr\nGDrive': '2026-12-06T03:49:00Z' } })).toEqual([])
		expect(unfinished.call({ ...ctx, restarted: { 'radarr\nGDrive': '2026-12-05T03:49:00Z' } }).map(c => c.app)).toEqual(['radarr'])
		// at 03:55 the night's pass still copies: radarr is not offered beside it
		expect(unfinished.call({ ...ctx, running: { backups: [], passes: [{ origin: 'scheduled', finished_at: null }] } })).toEqual([])
		expect(unfinished.call({ ...ctx, running: { backups: [{ app: 'sonarr' }], passes: [] } })).toEqual([])
		// nor before the box has said what runs
		expect(unfinished.call({ ...ctx, runningAnswered: false })).toEqual([])
		ctx.unfinished = [couple('radarr', 'failed'), couple('casaos-system', 'failed', { destination: 'NAS' })]
		expect(unfinishedApps.call(ctx)).toBe('radarr (GDrive), this box (NAS)')

		backupStatus.ok = false
		expect(unfinished.call(ctx)).toEqual([])
	})

	it('forces each couple by both names, one per app, hides those that started and says why the others did not', async () => {
		const forceSchedule = vi.fn(app => (app === 'plex'
			? Promise.reject(Object.assign(new Error('409'), { response: { data: { message: 'nothing started: plex to GDrive: already running' } } }))
			: Promise.resolve({})))
		const toast = vi.fn()
		const ctx = {
			$api: { backup: { forceSchedule } },
			$buefy: { toast: { open: toast } },
			$t: (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, n) => params[n]),
			// radarr's second destination waits for the next click: AM would call the app busy
			unfinished: [couple('radarr', 'failed'), couple('radarr', 'failed', { destination: 'NAS' }), couple('plex', 'failed')],
			restarted: { 'sonarr\nGDrive': '2026-12-05T03:00:00Z' },
			busy: '',
			showRunning: true,
			tab: 'destinations',
			readRunning: vi.fn(() => Promise.resolve()),
		}
		await BackupDestinations.methods.finishBackup.call(ctx)

		expect(forceSchedule.mock.calls).toEqual([['radarr', 'GDrive'], ['plex', 'GDrive']])
		expect(ctx.restarted).toEqual({ 'sonarr\nGDrive': '2026-12-05T03:00:00Z', 'radarr\nGDrive': '2026-12-06T03:49:00Z' })
		expect(toast.mock.calls.map(([t]) => [t.type, t.message])).toEqual([
			['is-success', 'Started again: radarr'],
			['is-danger', 'nothing started: plex to GDrive: already running'],
		])
		expect(ctx.tab).toBe('running')
		expect(ctx.busy).toBe('')
	})
})
