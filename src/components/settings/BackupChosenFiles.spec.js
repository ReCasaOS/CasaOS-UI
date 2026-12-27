// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import BackupChosenFiles from './BackupChosenFiles.vue'
import { backupSubject, boxTitle, FILES_APP } from './backupScheduleGroups.js'

// keys are shown as they are, so the assertions read the English
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const answer = paths => Promise.resolve({ data: { data: { paths } } })

let wrapper
let toasts

async function open(backup, destinations = ['offsite']) {
	toasts = []
	wrapper = mount(BackupChosenFiles, {
		props: { destinations },
		global: {
			plugins: [Buefy, i18n],
			mocks: { $api: { backup }, $buefy: { toast: { open: toast => toasts.push(toast) }, dialog: { confirm: options => options.onConfirm() } } },
		},
	})
	await flushPromises()
	return wrapper
}

const button = (w, text) => w.findAll('button').find(b => b.text() === text)

describe('the files chosen outside the apps', () => {
	afterEach(() => wrapper?.unmount())

	it('shows the list one path per line', async () => {
		await open({ getExtraPaths: () => answer(['/etc/fstab', '/etc/systemd/system']) })

		expect(wrapper.find('textarea').element.value).toBe('/etc/fstab\n/etc/systemd/system')
	})

	it('saves the lines that hold something and shows the list as the box keeps it', async () => {
		const saveExtraPaths = vi.fn(() => answer(['/etc/fstab']))
		await open({ getExtraPaths: () => answer([]), saveExtraPaths })

		await wrapper.find('textarea').setValue('  /etc/fstab \n\n')
		await button(wrapper, 'Save').trigger('click')
		await flushPromises()

		expect(saveExtraPaths).toHaveBeenCalledWith(['/etc/fstab'])
		expect(wrapper.find('textarea').element.value).toBe('/etc/fstab')
	})

	it('says why the box refused and keeps what was typed', async () => {
		const refusal = { response: { data: { message: '/etc/shadow cannot be backed up' } } }
		await open({ getExtraPaths: () => answer([]), saveExtraPaths: () => Promise.reject(refusal) })

		await wrapper.find('textarea').setValue('/etc/shadow')
		await button(wrapper, 'Save').trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('/etc/shadow cannot be backed up')
		expect(wrapper.find('textarea').element.value).toBe('/etc/shadow')
	})

	it('cannot save over a list that did not load', async () => {
		await open({ getExtraPaths: () => Promise.reject(new Error('Network Error')) })

		expect(wrapper.text()).toContain('The chosen files could not be loaded')
		expect(wrapper.find('textarea').element.disabled).toBe(true)
		expect(button(wrapper, 'Save').element.disabled).toBe(true)
	})

	it('backs the saved list up to the destination chosen', async () => {
		const backupFiles = vi.fn(() => Promise.resolve({}))
		await open({ getExtraPaths: () => answer(['/etc/fstab']), backupFiles }, ['nas', 'offsite'])

		await wrapper.find('select').setValue('offsite')
		await button(wrapper, 'Back up now').trigger('click')
		await flushPromises()

		expect(backupFiles).toHaveBeenCalledWith('offsite')
		expect(toasts[0].type).toBe('is-success')
	})

	it('has nothing to back up before a list is saved', async () => {
		await open({ getExtraPaths: () => answer([]) })

		expect(button(wrapper, 'Back up now').element.disabled).toBe(true)
	})

	it('deletes what restores put aside, once confirmed', async () => {
		const emptyFilesRestored = vi.fn(() => Promise.resolve({}))
		await open({ getExtraPaths: () => answer([]), emptyFilesRestored })

		await button(wrapper, 'Delete what was put aside…').trigger('click')
		await flushPromises()

		expect(emptyFilesRestored).toHaveBeenCalledOnce()
		expect(toasts[0].type).toBe('is-success')
	})

	it('offers no backup without a destination', async () => {
		await open({ getExtraPaths: () => answer(['/etc/fstab']) }, [])

		expect(button(wrapper, 'Back up now')).toBeUndefined()
	})
})

describe('the name the chosen files are filed under', () => {
	const t = key => key

	it('reads as System files, not as an app', () => {
		expect(boxTitle(FILES_APP, t)).toBe('System files')
		expect(boxTitle('casaos-system', t)).toBe('This box')
		expect(boxTitle('jellyfin', t)).toBe('')
		expect(backupSubject({ 'app:name': FILES_APP, 'app:title': '{"en_us":"System files"}' }, t)).toBe('System files')
	})
})
