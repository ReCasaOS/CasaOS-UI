// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import Buefy, { BDropdown } from 'buefy'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import TopBar from '../TopBar.vue'
import { openFromSettings } from './reopen'

// openFromSettings with Buefy's own dropdown and modal, which open and close later than a fake (CasaOS#269);
// the menu's open handler is TopBar's own.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

const Window = defineComponent({
	emits: ['close'],
	render() {
		return h('button', { class: 'close-me', onClick: () => this.$emit('close') }, 'Close')
	},
})

function bar() {
	const Host = defineComponent({
		data: () => ({ settingsIn: false, settingsQuery: '', settingsReturn: null, canWrite: false }),
		methods: { onOpen: TopBar.methods.onOpen, onSettingsSlash() {} },
		render() {
			return h(BDropdown, { ref: 'settingsDrop', onActiveChange: this.onOpen }, {
				trigger: () => h('button', { class: 'trigger' }, 'Settings'),
				default: () => h('button', { class: 'row' }, 'Configure'),
			})
		},
	})
	return mount(Host, {
		attachTo: document.body,
		global: { plugins: [Buefy], mocks: { $route: { fullPath: '/' }, $store: { commit() {}, getters: {} } } },
	}).vm
}

describe('a window of the Settings menu, with Buefy\'s dropdown and modal', () => {
	afterEach(() => {
		document.body.innerHTML = ''
	})

	it('brings the menu back where it was, the focus on the row, when the window closes', async () => {
		const vm = bar()
		vm.$refs.settingsDrop.toggle()
		await wait(10)
		expect(vm.$refs.settingsDrop.isActive).toBe(true)
		// where the user went in the menu before opening the window: inside a category, a search typed
		vm.settingsIn = true
		vm.settingsQuery = 'docker'
		document.querySelector('.row').focus()

		openFromSettings(vm, { component: Window, canCancel: ['escape'] })
		await wait(10)
		expect(vm.$refs.settingsDrop.isActive).toBe(false)
		vm.settingsIn = false
		vm.settingsQuery = ''

		document.querySelector('.close-me').click()
		await wait(50)
		expect(vm.$refs.settingsDrop.isActive).toBe(true)
		expect(vm.settingsIn).toBe(true)
		expect(vm.settingsQuery).toBe('docker')
		expect(vm.settingsReturn).toBe(null)

		document.querySelector('.close-me')?.blur()
		await wait(250)
		expect(document.activeElement?.className).toBe('row')
	})

	it('comes back once when the window is closed twice in the same tick', async () => {
		const vm = bar()
		vm.$refs.settingsDrop.toggle()
		await wait(10)

		const modal = openFromSettings(vm, { component: Window, canCancel: ['escape'] })
		await wait(10)
		modal.close()
		modal.close()
		await wait(50)

		expect(vm.$refs.settingsDrop.isActive).toBe(true)
	})

	it('stays shut for a window opened while the menu was shut', async () => {
		const vm = bar()

		openFromSettings(vm, { component: Window, canCancel: ['escape'] })
		await wait(10)
		document.querySelector('.close-me').click()
		await wait(50)

		expect(vm.$refs.settingsDrop.isActive).toBe(false)
	})
})
