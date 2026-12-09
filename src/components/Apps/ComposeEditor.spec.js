// @vitest-environment happy-dom
/* eslint-disable no-template-curly-in-string -- the hint shows ${VAR} as text */

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import ComposeEditor from './ComposeEditor.vue'

// the hint is in the table so its {ref} is filled in, as in the app
vi.mock('@/assets/lang', () => {
	const hint = 'Values defined in the app\'s .env are kept as {ref}; other environment values are shown resolved.'
	return { default: { en_us: { [hint]: hint } } }
})
vi.mock('clipboard-copy', () => ({ default: vi.fn() }))

const YAML = 'name: jellyfin\nservices:\n  web:\n    image: nginx\n'

function setup(apply = vi.fn().mockResolvedValue({})) {
	const wrapper = mount(ComposeEditor, {
		props: { appId: 'jellyfin', value: YAML },
		global: {
			plugins: [Buefy, i18n],
			mocks: {
				$openAPI: { appManagement: { compose: { applyComposeAppSettings: apply } } },
				$buefy: { toast: { open: vi.fn() } },
			},
		},
	})
	const type = text => wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm.codemirror.setValue(text)
	return { wrapper, apply, type }
}

describe('composeEditor', () => {
	it('validates with the dry run only, and says so until the next edit', async () => {
		const { wrapper, apply, type } = setup()
		await wrapper.vm.check()
		await wrapper.vm.$nextTick()
		expect(apply.mock.calls).toEqual([['jellyfin', YAML, true, true]])
		expect(wrapper.find('[data-compose-valid]').exists()).toBe(true)

		type(`${YAML}#\n`)
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-compose-valid]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('shows the server refusal and calls nothing on a local error', async () => {
		const { wrapper, apply, type } = setup(vi.fn().mockRejectedValue({ response: { data: { message: 'port 80 in use' } } }))
		await wrapper.vm.check()
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('port 80 in use')
		expect(wrapper.find('[data-compose-valid]').exists()).toBe(false)

		apply.mockClear()
		type('services: [')
		await wrapper.vm.check()
		expect(apply).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('drops the answer of a check when the draft changed meanwhile', async () => {
		let refuse
		const { wrapper, type } = setup(vi.fn(() => new Promise((_, reject) => {
			refuse = reject
		})))
		const checking = wrapper.vm.check()
		type(`${YAML}#\n`)
		refuse({ response: { data: { message: 'port 80 in use' } } })
		await checking
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).not.toContain('port 80 in use')
		expect(wrapper.find('[data-compose-valid]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('points at the line of a syntax error and takes the cursor there', async () => {
		const { wrapper, type } = setup()
		type('name: jellyfin\nservices:\n  web:\n    image: nginx\n   ports:\n      - 80\n')
		await vi.waitFor(() => expect(wrapper.vm.syntaxAt).toMatchObject({ line: 5 }))
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[data-compose-error] pre').text()).toContain('   ports:')

		await wrapper.find('[data-compose-goto]').trigger('click')
		const view = wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm.view
		expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(5)

		type(YAML)
		await vi.waitFor(() => expect(wrapper.vm.syntaxAt).toBeNull())
		expect(wrapper.find('[data-compose-error]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('copies the draft', async () => {
		const copy = (await import('clipboard-copy')).default
		const { wrapper } = setup()
		await wrapper.find('[data-compose-copy]').trigger('click')
		expect(copy).toHaveBeenCalledWith(YAML)
		wrapper.unmount()
	})

	it('shows the literal words of the hint as code', () => {
		const { wrapper } = setup()
		expect(wrapper.findAll('.code-words code').map(c => c.text())).toEqual(['.env', '${VAR}'])
		wrapper.unmount()
	})
})
