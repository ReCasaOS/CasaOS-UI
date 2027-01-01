// @vitest-environment jsdom
// The upload panel's rows follow their own file (CasaOS#431). The real library, components and
// events; only the network is faked.
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import UploaderList from './list.vue'
import Uploader from './uploader.vue'

const failing = new Set()
let delay = 0

class FakeXHR {
	readyState = 0
	status = 0
	responseText = ''
	listeners = {}
	upload = { addEventListener() {} }
	addEventListener(name, fn) { this.listeners[name] = fn }
	open() { this.readyState = 1 }
	setRequestHeader() {}
	abort() { this.aborted = true }
	send(data) {
		const name = data.get('filename')
		setTimeout(() => {
			if (this.aborted)
				return
			this.readyState = 4
			this.status = failing.has(name) ? 500 : 200
			this.responseText = failing.has(name) ? '{"message":"no"}' : ''
			this.listeners.load()
		}, delay)
	}
}

async function panel() {
	vi.stubGlobal('XMLHttpRequest', FakeXHR)
	const wrapper = mount({
		components: { Uploader, UploaderList },
		data: () => ({ options: { testChunks: false, allowDuplicateUploads: true } }),
		template: '<uploader :options="options"><uploader-list></uploader-list></uploader>',
	}, {
		global: {
			mocks: {
				$t: s => s,
				$api: { sys: { getVersion: () => Promise.resolve({ status: 200 }) }, file: { cancelUpload: () => Promise.resolve() } },
				$store: { state: { access_token: 'x' } },
				$buefy: { toast: { open() {} } },
			},
			stubs: { 'b-icon': true },
		},
	})
	// reactive, as FilePanel holds it in data(): files are added through it
	const uploader = reactive({ it: wrapper.findComponent(Uploader).vm.uploader }).it
	return {
		wrapper,
		add: (...names) => uploader.addFiles(names.map(name => new File(['abc'], name.split('/').pop()))
			.map((file, i) => Object.assign(file, { relativePath: names[i] }))),
		rows: () => wrapper.findAll('.uploader-file').map(row => row.attributes('status')),
		click: icon => wrapper.find(`b-icon-stub[icon="${icon}"]`).trigger('click'),
	}
}

async function settle(ms = 200) {
	await flushPromises()
	await new Promise(resolve => setTimeout(resolve, ms))
	await flushPromises()
}

describe('upload rows', () => {
	afterEach(() => {
		failing.clear()
		delay = 0
		vi.unstubAllGlobals()
	})

	it('completes every small file, those sent first included', async () => {
		const box = await panel()
		box.add('a', 'b', 'c', 'd', 'e')
		await settle()
		expect(box.rows()).toEqual(Array.from({ length: 5 }).fill('success'))
	})

	it('completes a folder', async () => {
		const box = await panel()
		box.add('dir/a', 'dir/b', 'dir/c', 'dir/d')
		await settle()
		expect(box.rows()).toEqual(['success'])
	})

	it('shows a failure, then the retry', async () => {
		failing.add('a')
		const box = await panel()
		box.add('a')
		await settle()
		expect(box.rows()).toEqual(['error'])
		failing.clear()
		await box.click('replay')
		await settle()
		// a failure leaves the whole uploader paused (uploader.vue), so the retried file waits for play
		expect(box.rows()).toEqual(['paused'])
		await box.click('play')
		await settle()
		expect(box.rows()).toEqual(['success'])
	})

	it('shows a pause, then the resumed upload', async () => {
		delay = 300
		const box = await panel()
		box.add('a')
		await settle(50)
		// the pause button is there once the row has heard the upload is going
		box.wrapper.findComponent({ name: 'uploader-file' }).vm.pause()
		await settle(400)
		expect(box.rows()).toEqual(['paused'])
		await box.click('play')
		await settle(500)
		expect(box.rows()).toEqual(['success'])
	})

	it('drops the row of a cancelled upload', async () => {
		delay = 300
		const box = await panel()
		box.add('a', 'b')
		await settle(50)
		await box.click('close-outline')
		await settle(500)
		expect(box.rows()).toEqual(['success'])
	})
})
