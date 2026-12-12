import { describe, expect, it, vi } from 'vitest'
import { openTool } from './tools'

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
		for (const id of ['appstore', 'terminal', 'logs', 'stats', 'vms'])
			openTool(id, { openPageWindow })
		expect(openPageWindow.mock.calls.map(call => call[0])).toEqual(['appstore', 'terminal', 'logs', 'stats', 'vms'])
	})

	it('opens it on a tab without one', async () => {
		const { openPage } = await import('@/router/pageTabs')
		openTool('terminal', {})
		expect(openPage).toHaveBeenCalledWith('terminal')
	})
})
