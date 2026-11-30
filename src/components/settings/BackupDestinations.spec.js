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
