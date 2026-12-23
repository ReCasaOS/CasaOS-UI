// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import Welcome from '@/views/Welcome.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))

// The first account is the installer's: its session is kept, and the box is told so (CasaOS#394).
describe('the first sign-in of the welcome page', () => {
	it('asks the box to keep the session', async () => {
		const login = vi.fn(() => Promise.resolve({ data: { success: 200, data: { token: { access_token: 'a', refresh_token: 'r' }, user: { username: 'root' } } } }))
		const vm = { username: 'root', password: 'secret', $api: { users: { login } }, $store: { commit: vi.fn() }, $t: s => s }
		await Welcome.methods.login.call(vm)
		expect(login).toHaveBeenCalledWith('root', 'secret', true)
		expect(localStorage.getItem('access_token')).toBe('a')
	})
})
