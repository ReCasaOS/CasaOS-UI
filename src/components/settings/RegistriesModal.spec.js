// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import { deleteRegistry, listRegistries, saveRegistry } from '@/service/registries'
import RegistriesModal from './RegistriesModal.vue'
import source from './RegistriesModal.vue?raw'

// the name of Docker Hub is the real one: only the calls to the box are replaced
vi.mock('@/service/registries', async original => ({ ...(await original()), listRegistries: vi.fn(), saveRegistry: vi.fn(), deleteRegistry: vi.fn() }))

const hub = 'https://index.docker.io/v1/'

let confirm
let wrapper
async function open() {
	wrapper = mount(RegistriesModal, {
		global: {
			plugins: [Buefy],
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
				$buefy: { dialog: { confirm } },
			},
		},
	})
	await flushPromises()
	return wrapper
}

async function fill(server, username, password) {
	await wrapper.find('[data-registries-add]').trigger('click')
	await wrapper.find('[data-registries-server]').setValue(server)
	await wrapper.find('[data-registries-user]').setValue(username)
	await wrapper.find('[data-registries-password]').setValue(password)
	await wrapper.find('[data-registries-form]').trigger('submit')
	await flushPromises()
}

beforeEach(() => {
	confirm = vi.fn()
	listRegistries.mockReset().mockResolvedValue([{ server: 'ghcr.io', username: 'octocat' }, { server: hub, username: '<b>acme</b>' }])
	saveRegistry.mockReset().mockResolvedValue({})
	deleteRegistry.mockReset().mockResolvedValue({})
})
afterEach(() => wrapper?.unmount())

describe('the private registries settings', () => {
	it('lists each registry with its user name as text, Docker Hub by its name', async () => {
		await open()
		expect(wrapper.findAll('[data-registry-name]').map(n => n.text())).toEqual(['ghcr.io', 'Docker Hub'])
		expect(wrapper.findAll('[data-registry-user]').map(n => n.text())).toEqual(['octocat', '<b>acme</b>'])
		expect(wrapper.find('b').exists()).toBe(false)
	})

	it('refuses a form without a user name or a password, or with what is not a registry, before it asks the box', async () => {
		await open()
		await fill('ghcr io', '', '')
		expect(wrapper.text()).toContain('The name of the registry, with its port when it has one: ghcr.io, registry.example.org:5000')
		expect(wrapper.text()).toContain('Give the user name.')
		expect(wrapper.text()).toContain('Give the password or the token.')
		expect(saveRegistry).not.toHaveBeenCalled()
	})

	it('signs in, closes the form and reads the list again', async () => {
		await open()
		listRegistries.mockResolvedValue([{ server: 'registry.example.org:5000', username: 'ci' }])
		await fill(' registry.example.org:5000 ', ' ci ', ' s3cret ')
		// the password goes as typed, spaces included
		expect(saveRegistry).toHaveBeenCalledWith({ server: 'registry.example.org:5000', username: 'ci', password: ' s3cret ' })
		expect(wrapper.find('[data-registries-form]').exists()).toBe(false)
		expect(wrapper.findAll('[data-registry-name]').map(n => n.text())).toEqual(['registry.example.org:5000'])
		expect(wrapper.html()).not.toContain('s3cret')
	})

	it('takes an empty registry for Docker Hub', async () => {
		await open()
		await fill('', 'acme', 'p')
		expect(saveRegistry).toHaveBeenCalledWith({ server: '', username: 'acme', password: 'p' })
	})

	it('says why the registry refused the login, and keeps the form open', async () => {
		saveRegistry.mockRejectedValue(new Error('the registry refused the login: unauthorized'))
		await open()
		await fill('ghcr.io', 'octocat', 'wrong')
		expect(wrapper.find('[data-registries-error]').text()).toBe('Not signed in: the registry refused the login: unauthorized')
		expect(wrapper.find('[data-registries-form]').exists()).toBe(true)
	})

	it('asks before it forgets a login, and forgets it by the name the box files it under', async () => {
		await open()
		await wrapper.find(`[data-registry="${hub}"] [data-registry-delete]`).trigger('click')
		expect(deleteRegistry).not.toHaveBeenCalled()
		expect(confirm.mock.calls[0][0].message).toBe('Forget the login of Docker Hub? The apps that pull from it will not be updated any more.')
		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()
		expect(deleteRegistry).toHaveBeenCalledWith(hub)
	})

	it('says a list that could not be read, and offers nothing to change', async () => {
		listRegistries.mockRejectedValue(new Error('this box keeps its registry logins in a Docker credential helper: use docker login'))
		await open()
		expect(wrapper.find('[data-registries-error]').text()).toContain('use docker login')
		expect(wrapper.find('[data-registries-add]').exists()).toBe(false)
	})

	it('has every sentence in English and in French', () => {
		const keys = [...source.matchAll(/\$t\('((?:[^'\\]|\\.)+)'/g)].map(m => m[1])
		expect(keys.length).toBeGreaterThan(15)
		for (const key of keys) {
			expect(en[key], key).toBe(key)
			expect(fr[key], key).toBeTruthy()
		}
	})
})
