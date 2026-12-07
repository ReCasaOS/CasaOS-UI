// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it } from 'vitest'
import i18n from '@/plugins/i18n'
import AppTree from './AppTree.vue'

const APPS = [
	{ key: 'immich', name: 'Immich', children: [{ key: 'server', name: 'server' }, { key: 'redis', name: 'redis' }] },
	{ key: 'jellyfin', name: 'Jellyfin', children: [] },
]

function mountTree(open = {}) {
	return mount(AppTree, {
		props: { apps: APPS, open },
		slots: {
			app: '<span class="row">{{ params.app.name }}</span>',
			child: '<span class="kid">{{ params.app.key }}/{{ params.child.name }}</span>',
		},
		global: { plugins: [Buefy, i18n] },
	})
}

describe('the app tree shared by the Logs and Statistics pages', () => {
	it('lists the apps folded, with a fold button only where an app has children', () => {
		const wrapper = mountTree()
		expect(wrapper.findAll('.row').map(r => r.text())).toEqual(['Immich', 'Jellyfin'])
		expect(wrapper.findAll('.app-tree-expand')).toHaveLength(1)
		expect(wrapper.find('.kid').exists()).toBe(false)
	})

	it('asks to open an app, and shows its children once it is open', async () => {
		const wrapper = mountTree()
		await wrapper.find('.app-tree-expand').trigger('click')
		expect(wrapper.emitted('update:open')[0][0]).toEqual({ immich: true })
		await wrapper.setProps({ open: { immich: true } })
		expect(wrapper.findAll('.kid').map(k => k.text())).toEqual(['immich/server', 'immich/redis'])
		expect(wrapper.find('.app-tree-expand').attributes('aria-expanded')).toBe('true')
	})
})
