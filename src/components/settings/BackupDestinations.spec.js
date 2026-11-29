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
