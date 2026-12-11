// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import EnvEditor from './EnvEditor.vue'

// require.context has no Vite equivalent; an empty table makes $t return its key.
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

function setup(value = '', props = {}, options = {}) {
	const applyComposeEnv = vi.fn().mockResolvedValue({ data: { message: 'ok' } })
	const wrapper = mount(EnvEditor, {
		...options,
		props: { appId: 'jellyfin', value, ...props },
		global: {
			plugins: [Buefy, i18n],
			mocks: {
				$api: { container: { applyComposeEnv } },
				$buefy: { toast: { open: vi.fn() } },
			},
		},
	})
	// Typing into the real CodeMirror instance, so the change reaches the draft
	// the way a keystroke would.
	const type = text => wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm.codemirror.setValue(text)
	const lastState = () => wrapper.emitted('state').at(-1)[0]
	return { wrapper, applyComposeEnv, type, lastState }
}

describe('envEditor', () => {
	it('blocks a line without "=" locally and lets comments, exports, quotes and blank lines through', async () => {
		const { wrapper, applyComposeEnv, type, lastState } = setup()

		type('KEY VALUE')
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('expected KEY=VALUE')
		expect(lastState().canApply).toBe(false)
		await wrapper.vm.apply()
		expect(applyComposeEnv).not.toHaveBeenCalled()

		type('# c\nexport A="x y"\nB=\'$lit\'\nA.B-C[0]=1\nKEY: v\nBARE\n\n')
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).not.toContain('expected KEY=VALUE')
		expect(lastState().canApply).toBe(true)
		wrapper.unmount()
	})

	it('applies with a dry run first, then for real, and emits the draft', async () => {
		const { wrapper, applyComposeEnv, type } = setup()
		type('A=1\n')
		await wrapper.vm.$nextTick()

		await wrapper.vm.apply()
		expect(applyComposeEnv.mock.calls).toEqual([
			['jellyfin', 'A=1\n', true],
			['jellyfin', 'A=1\n', false],
		])
		expect(wrapper.emitted('applied')).toEqual([['A=1\n']])
		wrapper.unmount()
	})

	it('shows the dry-run rejection and stops there', async () => {
		const { wrapper, applyComposeEnv, type } = setup()
		applyComposeEnv.mockRejectedValueOnce({ response: { status: 400, data: { message: 'line 2: unexpected character "!"' } } })
		type('A=1\nB=!\n')
		await wrapper.vm.$nextTick()

		await wrapper.vm.apply()
		await wrapper.vm.$nextTick()
		expect(applyComposeEnv).toHaveBeenCalledTimes(1)
		expect(wrapper.text()).toContain('line 2: unexpected character "!"')
		expect(wrapper.emitted('applied')).toBeUndefined()
		wrapper.unmount()
	})

	it('stays read-only and never applies when the repository tracks the file', async () => {
		const { wrapper, applyComposeEnv, type, lastState } = setup('A=1\n', { readonly: true })
		expect(wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm.codemirror.getOption('readOnly')).toBe(true)
		expect(wrapper.text()).not.toContain('Applying an empty file deletes it.')

		type('A=2\n')
		await wrapper.vm.$nextTick()
		expect(lastState().canApply).toBe(false)
		await wrapper.vm.apply()
		expect(applyComposeEnv).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('accepts an empty draft, which deletes the file', async () => {
		const { wrapper, applyComposeEnv, type, lastState } = setup('A=1\n')
		type('')
		await wrapper.vm.$nextTick()
		expect(lastState().canApply).toBe(true)

		await wrapper.vm.apply()
		expect(applyComposeEnv).toHaveBeenNthCalledWith(1, 'jellyfin', '', true)
		expect(applyComposeEnv).toHaveBeenNthCalledWith(2, 'jellyfin', '', false)
		wrapper.unmount()
	})

	it('hides the values behind dots and brings the editor back', async () => {
		const { wrapper } = setup('# A=keep\nTOKEN=abc=def\nexport B: "x y"\nBARE\n')
		await wrapper.find('[data-env-mask]').trigger('click')
		expect(wrapper.findComponent({ name: 'CodeMirrorEditor' }).exists()).toBe(false)
		expect(wrapper.find('[data-env-masked]').text()).toBe('# A=keep\nTOKEN=••••••\nexport B:••••••\nBARE')
		// a CRLF line and the rest of a quoted value over two lines are hidden too
		await wrapper.setProps({ value: 'K=secret\r\nM="one\ntwo"\n' })
		expect(wrapper.find('[data-env-masked]').text()).toBe('K=••••••\nM=••••••\n••••••')
		await wrapper.find('[data-env-mask]').trigger('click')
		expect(wrapper.find('[data-env-masked]').exists()).toBe(false)
		expect(wrapper.findComponent({ name: 'CodeMirrorEditor' }).exists()).toBe(true)
		wrapper.unmount()
	})

	it('imports a .env file into the draft without applying it, and refuses a big one', async () => {
		const { wrapper, applyComposeEnv, lastState } = setup('A=1\n')
		const pick = async (file) => {
			const input = wrapper.find('input[type=file]')
			Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
			await input.trigger('change')
			await new Promise(resolve => setTimeout(resolve))
		}

		// the editor's cursor past the end of the shorter file must not throw
		const cm = wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm
		cm.codemirror.setValue('A=1\nLONGER_KEY=with a longer value\n')
		cm.view.dispatch({ selection: { anchor: 30 } })
		await pick(new File(['B=2\r\n'], '.env'))
		expect(wrapper.vm.draft).toBe('B=2\n')
		expect(cm.view.state.doc.toString()).toBe('B=2\n')
		expect(lastState().isDirty).toBe(true)
		expect(applyComposeEnv).not.toHaveBeenCalled()

		await pick(new File(['x'.repeat(300 * 1024)], 'big.env'))
		expect(wrapper.vm.draft).toBe('B=2\n')
		expect(wrapper.vm.$buefy.toast.open).toHaveBeenCalled()
		wrapper.unmount()
	})

	it('adds a typed variable to the draft, clears the row and goes back to the name', async () => {
		const { wrapper, applyComposeEnv, lastState } = setup('# keep\nA=1', {}, { attachTo: document.body })
		const name = wrapper.find('input[data-env-name]')
		const value = wrapper.find('input[data-env-value]')

		await name.setValue(' TOKEN ')
		await value.setValue('a b')
		await wrapper.find('[data-env-add]').trigger('click')
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.draft).toBe('# keep\nA=1\nTOKEN=\'a b\'\n')
		expect(wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm.view.state.doc.toString()).toBe(wrapper.vm.draft)
		expect([name.element.value, value.element.value]).toEqual(['', ''])
		expect(document.activeElement).toBe(name.element)
		expect(lastState()).toMatchObject({ isDirty: true, canApply: true })

		// Enter in the value adds too, and a known name gets its line rewritten
		await name.setValue('A')
		await value.setValue('2')
		await value.trigger('keydown', { key: 'Enter', isComposing: true })
		expect(wrapper.vm.draft).toContain('A=1')
		await value.trigger('keydown', { key: 'Enter' })
		expect(wrapper.vm.draft).toBe('# keep\nA=2\nTOKEN=\'a b\'\n')
		expect(applyComposeEnv).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('refuses a name a .env cannot hold and leaves the draft', async () => {
		const { wrapper } = setup('A=1\n')
		const name = wrapper.find('input[data-env-name]')

		await name.setValue('2-bad')
		await wrapper.find('[data-env-add]').trigger('click')
		expect(wrapper.find('[role="alert"]').text()).toContain('not starting with a digit')
		expect(name.attributes('aria-invalid')).toBe('true')
		expect(name.attributes('aria-describedby')).toBe(wrapper.find('[role="alert"]').attributes('id'))
		expect(wrapper.vm.draft).toBe('A=1\n')

		await name.setValue('GOOD')
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('never shows a value typed while the values are hidden', async () => {
		const { wrapper } = setup('A=1\n')
		const value = wrapper.find('input[data-env-value]')
		expect(value.attributes('type')).toBe('text')

		await wrapper.find('[data-env-mask]').trigger('click')
		expect(value.attributes('type')).toBe('password')
		expect(value.attributes('autocomplete')).toBe('new-password')

		await wrapper.find('input[data-env-name]').setValue('SECRET')
		await value.setValue('hunter2')
		await value.trigger('keydown', { key: 'Enter' })
		expect(wrapper.find('[data-env-masked]').text()).toContain('SECRET=••••••')
		expect(wrapper.html()).not.toContain('hunter2')
		expect(wrapper.vm.draft).toBe('A=1\nSECRET=hunter2\n')
		wrapper.unmount()
	})

	it('offers no import on a read-only file', () => {
		const { wrapper } = setup('A=1\n', { readonly: true })
		expect(wrapper.find('[data-env-import]').exists()).toBe(false)
		expect(wrapper.find('[data-env-add]').exists()).toBe(false)
		expect(wrapper.find('[data-env-mask]').exists()).toBe(true)
		wrapper.unmount()
	})
})
