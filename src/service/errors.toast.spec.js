// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

// The other spec replaces Buefy; this one lets the real toast open, to be sure the export is used the right way.
vi.mock('@/router', () => ({ default: { replace: vi.fn(), push: vi.fn() } }))

describe('the refusal toast with the real Buefy', () => {
	// the folder picker tries each root this way (CasaOS#341)
	it('says nothing about a refusal of a quiet call', async () => {
		localStorage.setItem('access_token', 'a')
		const { instance } = await import('./service')
		instance.defaults.adapter = config => Promise.reject(Object.assign(new Error('403'), { config, response: { status: 403, data: { success: 10011 }, config } }))
		const { default: folder } = await import('./folder')

		await expect(folder.probe('/mnt')).rejects.toThrow('403')
		await new Promise(resolve => setTimeout(resolve, 300))

		expect(document.body.textContent).not.toContain('You do not have the right to do this.')
	})

	it('shows one translated toast in the page for a 403 of the Gateway', async () => {
		localStorage.setItem('access_token', 'a')
		const { instance } = await import('./service')
		instance.defaults.adapter = (config) => {
			const error = new Error('403')
			error.config = config
			error.response = { status: 403, data: { success: 10011, message: 'INSUFFICIENT_PERMISSIONS' }, config }
			return Promise.reject(error)
		}
		const failure = await instance.get('/v1/sys/hardware').catch(error => error)
		await flushPromises()

		expect(failure.response).toBeDefined()
		// the toast is drawn a moment after the call fails: a busy machine (the whole suite at once) takes longer than one flush of the promises
		await vi.waitFor(() => expect(document.body.textContent).toContain('You do not have the right to do this.'))
	})
})
