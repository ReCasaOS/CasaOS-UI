// Global test setup for Vitest
import { config } from '@vue/test-utils'
import { vi } from 'vitest'
import { assetUrl } from '@/plugins/assetUrl'

// main.js registers $asset on the app; a mounted spec has no app of its own.
config.global.mocks.$asset = assetUrl
// and $demo, the public demo's switch (src/demo.js): off, as on a box
config.global.mocks.$demo = false

// Mock matchMedia for components that use it
if (typeof window !== 'undefined' && !window.matchMedia) {
	window.matchMedia = vi.fn().mockImplementation(query => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: vi.fn(),
		removeListener: vi.fn(),
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		dispatchEvent: vi.fn(),
	}))
}
