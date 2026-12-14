import { describe, expect, it } from 'vitest'
import { BAR_BUTTONS, createWindowManager, snapZone, TASKBAR } from './manager'

const app = (ref, extra = {}) => ({ ref, title: ref, kind: 'app', url: `http://box/${ref}`, ...extra })

function barReachable(win, width, height) {
	const visible = Math.min(win.x + win.w, width) - Math.max(win.x, 0)
	return win.y >= 0 && win.y + 44 <= height - TASKBAR && visible >= 120
}

describe('a new window', () => {
	it('opens whole on a small desktop, its buttons and its resize corner in reach', () => {
		const wm = createWindowManager({ width: 1024, height: 768 })
		wm.open({ ref: 'tool:taskmanager', title: 'Task Manager', kind: 'monitor' })
		const win = wm.list[0]
		expect(win.x).toBeGreaterThanOrEqual(0)
		expect(win.x + win.w).toBeLessThanOrEqual(1024)
		expect(win.y + win.h).toBeLessThanOrEqual(768 - TASKBAR)
	})
})

describe('windows on a desktop that changes size', () => {
	it('keeps a snapped quarter its size, under the least size of a window', () => {
		const wm = createWindowManager({ width: 1000, height: 500 })
		const id = wm.open(app('a'))
		wm.snap(id, 'bottom-right')
		wm.viewport(1000, 500)
		const win = wm.list[0]
		expect([win.x, win.y, win.w, win.h]).toEqual([500, 220, 500, 220])
	})

	it('gives a snapped window back a place on screen when the desktop shrank meanwhile', () => {
		const wm = createWindowManager({ width: 1920, height: 1080 })
		const id = wm.open(app('a'))
		wm.move(id, 1500, 700)
		wm.snap(id, 'left')
		wm.viewport(1000, 600)
		wm.toggleMax(id)
		expect(barReachable(wm.list[0], 1000, 600)).toBe(true)
	})

	it('raises a snapped window it restores', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const a = wm.open(app('a'))
		wm.snap(a, 'right')
		const b = wm.open(app('b'))
		wm.toggleMax(a)
		expect(wm.top()).toBe(a)
		expect(b).not.toBe(a)
	})

	it('gives a maximised window its own box back after a trip through a phone width', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		wm.toggleMax(id)
		wm.viewport(390, 844)
		wm.viewport(1440, 900)
		wm.toggleMax(id)
		expect(wm.list[0].w).toBe(760)
	})

	it('stays dragging while a second window is dragged', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.setDragging(true)
		wm.setDragging(true)
		wm.setDragging(false)
		expect(wm.dragging).toBe(true)
		wm.setDragging(false)
		expect(wm.dragging).toBe(false)
	})
})

describe('windows on the desktop', () => {
	it('opens an app once: a second open focuses the window it has', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const a = wm.open(app('a'))
		wm.open(app('b'))
		expect(wm.open(app('a'))).toBe(a)
		expect(wm.list).toHaveLength(2)
		expect(wm.top()).toBe(a)
	})

	it('puts the focused window on top', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const a = wm.open(app('a'))
		const b = wm.open(app('b'))
		wm.focus(a)
		const z = id => wm.list.find(win => win.id === id).z
		expect(z(a)).toBeGreaterThan(z(b))
	})

	it('cascades new windows and sizes them by kind', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open(app('a'))
		wm.open({ ref: 'f1', title: 'Media', kind: 'folder' })
		const [a, f] = wm.list
		expect([a.x, a.y, a.w, a.h]).toEqual([220, 60, 760, 480])
		expect([f.x, f.y, f.w, f.h]).toEqual([260, 94, 470, 330])
	})

	it('keeps the title bar on screen', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		const win = () => wm.list.find(w => w.id === id)
		wm.move(id, -5000, -5000)
		expect(barReachable(win(), 1440, 900)).toBe(true)
		wm.move(id, 5000, 5000)
		expect(barReachable(win(), 1440, 900)).toBe(true)
		wm.viewport(800, 600)
		// maximised on a narrow desktop; restored, its bar is on screen
		expect(win().max).toBe(true)
		wm.toggleMax(id)
		expect(barReachable(win(), 800, 600)).toBe(true)
		wm.resize(id, 100, 100)
		expect([win().w, win().h]).toEqual([360, 240])
	})

	it('snaps to the left half above the taskbar, and restores the box it had', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		const win = () => wm.list.find(w => w.id === id)
		wm.snap(id, 'left')
		expect([win().x, win().y, win().w, win().h, win().snap]).toEqual([0, 0, 720, 900 - TASKBAR, 'left'])
		wm.toggleMax(id)
		expect([win().x, win().y, win().w, win().h, win().snap, win().max]).toEqual([220, 60, 760, 480, null, false])
	})

	it('maximises and restores', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		wm.toggleMax(id)
		expect(wm.list[0].max).toBe(true)
		wm.toggleMax(id)
		expect(wm.list[0].max).toBe(false)
	})

	it('brings a minimised window back when it is opened again', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		wm.minimize(id)
		expect(wm.list[0].min).toBe(true)
		expect(wm.top()).toBe(null)
		wm.open(app('a'))
		expect(wm.list[0].min).toBe(false)
		expect(wm.top()).toBe(id)
	})

	it('opens every window maximised on a narrow screen', () => {
		const wm = createWindowManager({ width: 800, height: 900 })
		wm.open(app('a'))
		expect(wm.list[0].max).toBe(true)
	})

	it('closes a window and forgets windows of apps that are gone', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const a = wm.open(app('a'))
		wm.open(app('b'))
		wm.close(a)
		expect(wm.list.map(w => w.ref)).toEqual(['b'])
		wm.keepOnly(new Set(['c']))
		expect(wm.list).toEqual([])
	})
	it('has no active window after the active one is minimised, until one is chosen', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const a = wm.open(app('a'))
		const b = wm.open(app('b'))
		wm.minimize(b)
		expect(wm.top()).toBe(null)
		wm.focus(a)
		expect(wm.top()).toBe(a)
		wm.close(a)
		expect(wm.top()).toBe(null)
	})

	it('keeps window layers under the taskbar and menus however often windows are focused', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const a = wm.open(app('a'))
		const b = wm.open(app('b'))
		for (let i = 0; i < 500; i++)
			wm.focus(i % 2 ? a : b)
		expect(Math.max(...wm.list.map(w => w.z))).toBeLessThan(100)
		expect(wm.top()).toBe(a)
	})

	it('leaves part of the title bar that can be dragged on screen at the left edge', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		wm.move(id, -5000, 100)
		const win = wm.list[0]
		expect(win.x + win.w - BAR_BUTTONS).toBeGreaterThanOrEqual(120)
	})
	it('opens the Task Manager, Files and a tool\'s page at their own sizes', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open({ ref: 'tool:monitor', title: 'Task Manager', kind: 'monitor' })
		wm.open({ ref: 'tool:files', title: 'Files', kind: 'files' })
		wm.open({ ref: 'tool:terminal', title: 'Terminal', kind: 'page' })
		expect(wm.list.map(w => [w.w, w.h])).toEqual([[1080, 680], [900, 560], [1000, 640]])
	})
	it('keeps a window opened on a phone when the screen grows, no longer forced to fill it', () => {
		const wm = createWindowManager({ width: 390, height: 844 })
		const id = wm.open(app('a'))
		expect(wm.list[0].max).toBe(true)
		wm.viewport(1440, 900)
		expect(wm.list[0].id).toBe(id)
		expect(wm.list[0].max).toBe(false)
	})

	it('keeps a window the person maximised on a wide screen maximised when it grows', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		wm.toggleMax(id)
		wm.viewport(1600, 1000)
		expect(wm.list[0].max).toBe(true)
	})

	it('knows the snap zone under the pointer: edges, corners and the top', () => {
		expect(snapZone(2, 400, 1440, 848)).toBe('left')
		expect(snapZone(1438, 400, 1440, 848)).toBe('right')
		expect(snapZone(700, 1, 1440, 848)).toBe('top')
		expect(snapZone(3, 3, 1440, 848)).toBe('top-left')
		expect(snapZone(1437, 845, 1440, 848)).toBe('bottom-right')
		expect(snapZone(700, 400, 1440, 848)).toBe(null)
	})

	it('keeps a snapped window on its half when the desktop changes size', () => {
		const wm = createWindowManager({ width: 1920, height: 1000 })
		const id = wm.open(app('a'))
		wm.snap(id, 'right')
		wm.viewport(1200, 800)
		const win = wm.list.find(w => w.id === id)
		expect([win.x, win.y, win.w, win.h, win.snap]).toEqual([600, 0, 600, 800 - TASKBAR, 'right'])
	})

	it('snaps to a quarter, and maximises at the top', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		const id = wm.open(app('a'))
		wm.snap(id, 'bottom-right')
		const [win] = wm.list
		expect([win.x, win.y, win.w, win.h]).toEqual([720, 420, 720, 420])
		wm.snap(id, 'top')
		expect(wm.list[0].max).toBe(true)
	})

	it('opens an app where it was last left', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open({ ...app('a'), box: { x: 300, y: 120, w: 900, h: 600, max: false } })
		expect(wm.list.map(w => [w.x, w.y, w.w, w.h])).toEqual([[300, 120, 900, 600]])
	})

	it('tells where a window was left when it is closed or let go', () => {
		const settled = []
		const wm = createWindowManager({ width: 1440, height: 900, onSettle: win => settled.push([win.ref, win.x, win.y]) })
		const id = wm.open(app('a'))
		wm.move(id, 400, 200)
		wm.settle(id)
		wm.close(id)
		expect(settled).toEqual([['a', 400, 200], ['a', 400, 200]])
	})

	it('says when something is being dragged, so frames can let the pointer through', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.setDragging(true)
		expect(wm.dragging).toBe(true)
		wm.setDragging(false)
		expect(wm.dragging).toBe(false)
	})

	it('gives a window opened on a phone its intended size when the screen grows', () => {
		const wm = createWindowManager({ width: 390, height: 844 })
		wm.open(app('a'))
		wm.viewport(1440, 900)
		expect([wm.list[0].w, wm.list[0].h]).toEqual([760, 480])
	})

	it('gives a window resized by the person its own size back after a narrow spell', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open(app('a'))
		const id = wm.list[0].id
		wm.resize(id, 900, 600)
		wm.viewport(390, 844)
		wm.viewport(1440, 900)
		expect([wm.list[0].w, wm.list[0].h]).toEqual([900, 600])
	})

	it('keeps a window the person maximised maximised after a narrow spell', () => {
		const wm = createWindowManager({ width: 390, height: 844 })
		wm.open(app('a', { box: { x: 10, y: 10, w: 800, h: 500, max: true } }))
		wm.viewport(1440, 900)
		expect(wm.list[0].max).toBe(true)
	})
})

describe('what the review of part 2 found', () => {
	it('numbers the layers again as windows keep opening, so none climbs over the taskbar', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		for (let i = 0; i < 80; i++) {
			const id = wm.open({ ref: `app${i}`, title: 'A', kind: 'app', url: 'http://x/' })
			if (i % 2)
				wm.close(id)
		}
		expect(Math.max(...wm.list.map(win => win.z))).toBeLessThanOrEqual(10 + wm.list.length + 50)
		expect(Math.max(...wm.list.map(win => win.z))).toBeLessThan(100)
	})

	it('leaves every window at a click outside them: none is in use', () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open({ ref: 'tool:files', title: 'Files', kind: 'files' })
		expect(wm.top()).not.toBe(null)
		wm.blur()
		expect(wm.top()).toBe(null)
	})
})
