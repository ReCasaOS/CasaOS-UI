// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import FilesOwnerModal from './FilesOwnerModal.vue'

const answer = data => vi.fn(() => Promise.resolve({ data: { success: 200, data } }))
const USERS = [{ name: 'root', uid: 0, gid: 0 }, { name: 'gary', uid: 1000, gid: 1000 }]

async function open(file) {
	const wrapper = mount(FilesOwnerModal, {
		global: {
			plugins: [Buefy],
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
				$api: { file: { getOwner: answer(null), ownerUsers: answer(USERS), setOwner: answer(null), ...file } },
			},
		},
	})
	await flushPromises()
	return wrapper
}

const choices = wrapper => wrapper.findAll('[data-files-owner-choice] option').map(option => option.element.value)
async function save(wrapper) {
	await wrapper.find('[data-files-owner-save]').trigger('click')
	await flushPromises()
}

describe('the owner of files written by Files', () => {
	it('offers root (the default), the box accounts but root, and Other; root clears the setting', async () => {
		const setOwner = answer(null)
		const wrapper = await open({ setOwner })
		expect(choices(wrapper)).toEqual(['root', '1000:1000', 'other'])
		expect(wrapper.find('select[data-files-owner-choice]').element.value).toBe('root')
		expect(wrapper.find('[data-files-owner-uid]').exists()).toBe(false)

		await save(wrapper)
		expect(setOwner).toHaveBeenCalledWith(null)
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	it('saves an account of the box as its uid and gid', async () => {
		const setOwner = answer({ uid: 1000, gid: 1000 })
		const wrapper = await open({ setOwner })
		await wrapper.find('select[data-files-owner-choice]').setValue('1000:1000')
		await save(wrapper)
		expect(setOwner).toHaveBeenCalledWith({ uid: 1000, gid: 1000 })
	})

	it('shows a setting that is no account as Other, and saves the two fields', async () => {
		const setOwner = answer({ uid: 1001, gid: 100 })
		const wrapper = await open({ getOwner: answer({ uid: 568, gid: 568 }), setOwner })
		expect(wrapper.find('select[data-files-owner-choice]').element.value).toBe('other')
		expect(wrapper.find('input[data-files-owner-uid], [data-files-owner-uid] input').element.value).toBe('568')

		await wrapper.find('input[data-files-owner-uid], [data-files-owner-uid] input').setValue('1001')
		await wrapper.find('input[data-files-owner-gid], [data-files-owner-gid] input').setValue('100')
		await save(wrapper)
		expect(setOwner).toHaveBeenCalledWith({ uid: 1001, gid: 100 })
	})

	it('refuses a field that is not a whole number in range, and sends nothing', async () => {
		const setOwner = answer(null)
		const wrapper = await open({ setOwner })
		await wrapper.find('select[data-files-owner-choice]').setValue('other')
		for (const [uid, gid] of [['', '1000'], ['-1', '1000'], ['1.5', '1000'], ['1000', '4294967295']]) {
			await wrapper.find('input[data-files-owner-uid], [data-files-owner-uid] input').setValue(uid)
			await wrapper.find('input[data-files-owner-gid], [data-files-owner-gid] input').setValue(gid)
			await save(wrapper)
		}
		expect(setOwner).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain('The user and group IDs are whole numbers from 0 to 4294967294.')
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	it('says why the box refused, and stays open', async () => {
		const setOwner = vi.fn(() => Promise.reject(Object.assign(new Error('403'), { response: { data: { message: 'only the owner account can set this' } } })))
		const wrapper = await open({ setOwner })
		await save(wrapper)
		expect(wrapper.text()).toContain('The setting could not be saved: only the owner account can set this')
		expect(wrapper.emitted('close')).toBeUndefined()
	})
})
