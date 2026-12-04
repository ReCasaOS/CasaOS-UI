// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import ConnectCloudDrive from '@/components/filebrowser/modals/ConnectCloudDrive.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))

const GOOGLE = 'https://accounts.google.com/o/oauth2/auth?client_id=x&redirect_uri=http%3A%2F%2F127.0.0.1%3A53682%2F&state=abc'

function modal(api, props = { backend: 'drive', name: 'Google Drive' }) {
	const emit = vi.fn()
	const wrapper = mount(ConnectCloudDrive, {
		props,
		global: { plugins: [Buefy, i18n], mocks: { $api: api, $EventBus: { $emit: emit } } },
	})
	return { wrapper, emit }
}

describe('connecting a cloud drive to Files (CasaOS#176)', () => {
	it('signs in with the backup sign-in, then hands the token to Files', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const signIn = vi.fn(() => Promise.resolve({ data: { data: { url: GOOGLE } } }))
		const signInFinish = vi.fn(() => Promise.resolve({ data: { data: { token: '{"access_token":"a"}' } } }))
		const add = vi.fn(() => Promise.resolve({ data: { message: 'ok', data: { again: false } } }))
		const { wrapper, emit } = modal({ backup: { signIn, signInFinish }, cloud: { add } })

		await wrapper.findAll('button').find(b => b.text() === 'Sign in').trigger('click')
		await flushPromises()
		expect(signIn).toHaveBeenCalledWith('drive', {})
		expect(open).toHaveBeenCalledWith(GOOGLE, '_blank', 'noopener,noreferrer')
		expect(wrapper.text()).toContain('(127.0.0.1:53682)')

		wrapper.vm.redirected = ' http://127.0.0.1:53682/?state=abc&code=xyz '
		await wrapper.vm.$nextTick()
		await wrapper.findAll('button').find(b => b.text() === 'Connect').trigger('click')
		await flushPromises()
		expect(signInFinish).toHaveBeenCalledWith('http://127.0.0.1:53682/?state=abc&code=xyz')
		expect(add).toHaveBeenCalledWith({ backend: 'drive', token: '{"access_token":"a"}', parameters: undefined })
		expect(emit).toHaveBeenCalledWith('reloadMountList')
		expect(wrapper.emitted('close')).toBeTruthy()
		open.mockRestore()
	})

	it('passes OneDrive\'s drive on, and opens nothing that is not a web address', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const signIn = vi.fn(() => Promise.resolve({ data: { data: { url: 'javascript:alert(1)' } } }))
		const signInFinish = vi.fn(() => Promise.resolve({ data: { data: { token: 't', parameters: { drive_id: 'd', drive_type: 'personal' } } } }))
		const add = vi.fn(() => Promise.resolve({ data: { message: 'ok', data: { again: false } } }))
		const { wrapper } = modal({ backup: { signIn, signInFinish }, cloud: { add } }, { backend: 'onedrive', name: 'OneDrive' })

		await wrapper.findAll('button').find(b => b.text() === 'Sign in').trigger('click')
		await flushPromises()
		expect(open).not.toHaveBeenCalled()

		wrapper.vm.redirected = 'http://localhost:53682/?code=1'
		await wrapper.vm.$nextTick()
		await wrapper.findAll('button').find(b => b.text() === 'Connect').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith({ backend: 'onedrive', token: 't', parameters: { drive_id: 'd', drive_type: 'personal' } })
		open.mockRestore()
	})

	it('stays open when Files could not add the drive', async () => {
		const signInFinish = vi.fn(() => Promise.resolve({ data: { data: { token: 't' } } }))
		const add = vi.fn(() => Promise.reject(Object.assign(new Error('500'), { response: { data: { message: 'could not mount the drive' } } })))
		const { wrapper, emit } = modal({ backup: { signIn: vi.fn(), signInFinish }, cloud: { add } })
		wrapper.vm.redirected = 'http://127.0.0.1:53682/?code=1'
		await wrapper.vm.$nextTick()
		await wrapper.findAll('button').find(b => b.text() === 'Connect').trigger('click')
		await flushPromises()
		expect(wrapper.emitted('close')).toBeFalsy()
		expect(emit).not.toHaveBeenCalled()
	})

	it('signs in to Google Drive with an app of one’s own, and saves the drive with it (CasaOS#176)', async () => {
		vi.spyOn(window, 'open').mockImplementation(() => null)
		const signIn = vi.fn(() => Promise.resolve({ data: { data: { url: GOOGLE } } }))
		const signInFinish = vi.fn(() => Promise.resolve({ data: { data: { token: 't' } } }))
		const add = vi.fn(() => Promise.resolve({ data: { message: 'ok', data: { again: false } } }))
		const { wrapper } = modal({ backup: { signIn, signInFinish }, cloud: { add } })
		expect(wrapper.text()).toContain('How to make one')

		// one of the two alone does not start: it would sign in with rclone's app instead
		wrapper.vm.clientId = '123-abc.apps.googleusercontent.com'
		await wrapper.vm.$nextTick()
		expect(wrapper.findAll('button').find(b => b.text() === 'Sign in').attributes('disabled')).toBeDefined()

		wrapper.vm.clientSecret = ' GOCSPX-s '
		await wrapper.vm.$nextTick()
		await wrapper.findAll('button').find(b => b.text() === 'Sign in').trigger('click')
		await flushPromises()
		const client = { client_id: '123-abc.apps.googleusercontent.com', client_secret: 'GOCSPX-s' }
		expect(signIn).toHaveBeenCalledWith('drive', client)

		wrapper.vm.redirected = 'http://127.0.0.1:53682/?code=1'
		await wrapper.vm.$nextTick()
		await wrapper.findAll('button').find(b => b.text() === 'Connect').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith({ backend: 'drive', token: 't', parameters: undefined, ...client })
		window.open.mockRestore()
	})

	it('offers the app of one’s own for Google Drive only', () => {
		const { wrapper } = modal({ backup: {}, cloud: {} }, { backend: 'dropbox', name: 'Dropbox' })
		expect(wrapper.text()).not.toContain('How to make one')
	})

	it('has its words in French and Portuguese', () => {
		for (const key of ['Sign in', 'Sign in to {name} in a new tab. The drive then appears in Files, under its account name.', '{name} is connected.', 'This account was already connected: it is mounted again.', 'Connect Google Drive', 'Connect Dropbox', 'Connect OneDrive']) {
			expect(en[key], key).toBeDefined()
			expect(fr[key], key).toBeDefined()
			expect(pt[key], key).toBeDefined()
		}
	})
})
