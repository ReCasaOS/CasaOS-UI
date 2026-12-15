// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it } from 'vitest'
import OperationStatusBar, { kept } from './OperationStatusBar.vue'
import OperationStatusItem from './OperationStatusItem.vue'

const t = (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key)
const event = data => ({ Properties: { file_operate: JSON.stringify({ data }) } })

describe('a failed file task (CasaOS#335)', () => {
	function bar() {
		return mount(OperationStatusBar, { global: { plugins: [Buefy], mocks: { $t: t, $api: {} } } })
	}
	beforeEach(() => {
		kept.failed = []
	})

	it('is still there when the bar is made again (Trash opened and left)', () => {
		const first = bar()
		OperationStatusBar.sockets['casaos:file:operate'].bind(first.vm)(event([{ id: 'a', type: 'copy', finished: true, status: 'FAILED', error: 'no_space' }]))
		first.unmount()
		expect(bar().vm.failedList.map(task => task.id)).toEqual(['a'])
	})

	it('stays in the list, in red with its reason, until it is closed', async () => {
		const wrapper = bar()
		const receive = OperationStatusBar.sockets['casaos:file:operate'].bind(wrapper.vm)
		receive(event([{ id: 'a', type: 'copy', to: '/DATA/Backup', finished: true, status: 'FAILED', error: 'no_space' }]))
		// the core sends a finished task once: the next event no longer has it
		receive(event([]))
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.isShow).toBe(true)
		expect(wrapper.vm.failedList.map(task => task.id)).toEqual(['a'])

		const item = mount(OperationStatusItem, { props: { data: wrapper.vm.failedList[0] }, global: { plugins: [Buefy], mocks: { $t: t } } })
		expect(item.find('[role="alert"]').text()).toBe('Not enough free space on the destination.')
		await item.find('button.delete').trigger('click')
		wrapper.vm.dismiss(item.emitted('dismiss')[0][0])
		expect(wrapper.vm.isShow).toBe(false)
	})

	it('is said in general words for a code it does not know, and a finished task without error leaves', () => {
		const item = mount(OperationStatusItem, {
			props: { data: { id: 'b', type: 'move', to: '/DATA', finished: true, status: 'FAILED', error: 'something_new' } },
			global: { plugins: [Buefy], mocks: { $t: t } },
		})
		expect(item.find('[role="alert"]').text()).toBe('The operation failed.')
		const done = mount(OperationStatusItem, {
			props: { data: { id: 'c', type: 'copy', to: '/DATA', finished: true, status: 'FINISHED' } },
			global: { plugins: [Buefy], mocks: { $t: t } },
		})
		expect(done.html()).toBe('<!--v-if-->')
	})
})

describe('an extraction that left entries out (CasaOS#335)', () => {
	it('is told until closed, as a warning', async () => {
		const wrapper = mount(OperationStatusBar, { global: { plugins: [Buefy], mocks: { $t: t, $api: {} } } })
		const receive = OperationStatusBar.sockets['casaos:file:operate'].bind(wrapper.vm)
		receive(event([{ id: 'x', type: 'extract', to: '/DATA', finished: true, status: 'FINISHED', skipped: 3 }]))
		expect(wrapper.vm.failedList.map(task => task.id)).toEqual(['x'])
		const item = mount(OperationStatusItem, { props: { data: wrapper.vm.failedList[0] }, global: { plugins: [Buefy], mocks: { $t: t } } })
		const alert = item.find('[role="alert"]')
		expect(alert.text()).toBe('3 entries of the archive were left out: links, devices or names leading outside.')
		expect(alert.classes()).toContain('has-text-warning-on-scheme')
	})
})
