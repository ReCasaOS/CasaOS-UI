import { describe, expect, it, vi } from 'vitest'
import { findModules, openTool, toolsFor } from './tools'

const answers = vi.hoisted(() => ({ fleet: true, security: true, ai: true, multipass: true }))
vi.mock('@/components/Fleet/entry', () => ({ fleetApplication: () => ({ icon: '/fleet.svg' }), hasFleet: vi.fn(async () => answers.fleet), openFleet: vi.fn() }))
vi.mock('@/components/Security/entry', () => ({ securityApplication: () => ({ icon: '/security.svg' }), hasSecurity: vi.fn(async () => answers.security), openSecurity: vi.fn() }))
vi.mock('@/components/AIAccess/entry', () => ({ aiAccessApplication: () => ({ icon: '/ai.svg' }), hasAIAccess: vi.fn(async () => answers.ai), openAIAccess: vi.fn() }))
vi.mock('@/components/Multipass/entry', () => ({ multipassApplication: () => ({ icon: '/vms.svg' }), hasMultipass: vi.fn(async () => answers.multipass), openMultipass: vi.fn() }))

vi.mock('@/router/pageTabs', () => ({ openPage: vi.fn() }))

describe('opening the dashboard\'s tools', () => {
	it('opens Files in a desktop window when the desktop offers one', () => {
		const openFiles = vi.fn()
		const homeShowFiles = vi.fn()
		openTool('files', { openFiles, homeShowFiles })
		expect(openFiles).toHaveBeenCalledTimes(1)
		expect(homeShowFiles).not.toHaveBeenCalled()
	})

	it('falls back to the dashboard\'s own Files panel', () => {
		const homeShowFiles = vi.fn()
		openTool('files', { homeShowFiles })
		expect(homeShowFiles).toHaveBeenCalledTimes(1)
	})
})

describe('a tool with a page of its own', () => {
	it('opens that page in a desktop window when the desktop offers one', async () => {
		const openPageWindow = vi.fn()
		for (const id of ['appstore', 'terminal', 'logs', 'stats', 'vms', 'multipass'])
			openTool(id, { openPageWindow })
		expect(openPageWindow.mock.calls.map(call => call[0])).toEqual(['appstore', 'terminal', 'logs', 'stats', 'vms', 'multipass'])
	})

	it('opens it on a tab without one', async () => {
		const { openPage } = await import('@/router/pageTabs')
		openTool('terminal', {})
		expect(openPage).toHaveBeenCalledWith('terminal')
	})
})

describe('the tools of the optional services', () => {
	const owner = { canWrite: true, canReadModule: () => true }
	const refs = (getters, found) => toolsFor(getters, found).map(tool => tool.ref)

	it('are the owner\'s, and only where the service answered', async () => {
		answers.ai = null
		// never answered yet: left out
		const found = await findModules(owner)
		expect(found).toEqual({ fleet: true, security: true, ai: false, multipass: true })
		expect(refs(owner, found)).toEqual(expect.arrayContaining(['tool:backups', 'tool:fleet', 'tool:security', 'tool:multipass']))
		expect(refs(owner, found)).not.toContain('tool:ai')
		expect(refs(owner)).not.toContain('tool:fleet')
		expect(await findModules({ canWrite: false })).toEqual({})
		expect(refs({ ...owner, canWrite: false }, { fleet: true })).not.toContain('tool:fleet')
		expect(refs({ ...owner, canWrite: false }, {})).not.toContain('tool:backups')
		answers.ai = true
	})

	it('do not hold the desktop up when a service never answers', async () => {
		vi.useFakeTimers()
		const { hasSecurity } = await import('@/components/Security/entry')
		hasSecurity.mockImplementationOnce(() => new Promise(() => {}))
		const reading = findModules(owner)
		await vi.advanceTimersByTimeAsync(3000)
		// what it said last stands
		expect((await reading).security).toBe(true)
		vi.useRealTimers()
	})

	it('keeps a tool whose service is busy, and drops it on a plain no', async () => {
		await findModules(owner)
		answers.security = null
		expect((await findModules(owner)).security).toBe(true)
		answers.security = false
		expect((await findModules(owner)).security).toBe(false)
		answers.security = true
	})

	it('open the Classic dashboard\'s own windows', async () => {
		const { openFleet } = await import('@/components/Fleet/entry')
		const { openSecurity } = await import('@/components/Security/entry')
		const { openAIAccess } = await import('@/components/AIAccess/entry')
		const ctx = { buefy: {}, store: { state: {} }, eventBus: { $emit: vi.fn() } }
		for (const id of ['backups', 'fleet', 'security', 'ai'])
			openTool(id, ctx)
		expect(ctx.eventBus.$emit).toHaveBeenCalledWith('casaUI:openBackups')
		expect(openFleet).toHaveBeenCalledWith(ctx.buefy, ctx.store.state)
		expect(openSecurity).toHaveBeenCalledWith(ctx.buefy)
		expect(openAIAccess).toHaveBeenCalledWith(ctx.buefy)
	})
})

describe('the answers of the optional services', () => {
	const owner = { canWrite: true, canReadModule: () => true }

	it('are not replaced by an older probe that ends late', async () => {
		const { hasSecurity } = await import('@/components/Security/entry')
		let late
		hasSecurity.mockImplementationOnce(() => new Promise((resolve) => {
			late = resolve
		}))
		const older = findModules(owner)
		answers.security = false
		expect((await findModules(owner)).security).toBe(false)
		late(true)
		expect((await older).security).toBe(false)
		answers.security = true
	})

	it('start from the account\'s kept ones after a reload, a plain no still deciding', async () => {
		vi.resetModules()
		const fresh = await import('./tools')
		Object.assign(answers, { fleet: null, security: null, ai: false })
		expect(await fresh.findModules(owner, { fleet: true, security: true, ai: true, multipass: true })).toEqual({ fleet: true, security: true, ai: false, multipass: true })
		Object.assign(answers, { fleet: true, security: true, ai: true, multipass: true })
	})
})
