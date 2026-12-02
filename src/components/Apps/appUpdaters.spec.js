import { describe, expect, it, vi } from 'vitest'
import { askUpdate, canUpdate, offerUpdate, updateAvailable } from './appUpdaters'

const offer = (more = {}) => ({ run: vi.fn(), available: () => true, busy: () => false, ...more })

describe('the cards that can update their app', () => {
	it('has an app updated by its first card, once, while a card offers it', () => {
		const first = offer()
		const second = offer()
		const withdrawFirst = offerUpdate('blog', first)
		const withdrawSecond = offerUpdate('blog', second)

		expect(canUpdate('blog')).toBe(true)
		expect(askUpdate('blog')).toBe(true)
		expect(first.run).toHaveBeenCalledTimes(1)
		expect(second.run).not.toHaveBeenCalled()

		// the first card left the grid: the other one answers
		withdrawFirst()
		expect(askUpdate('blog')).toBe(true)
		expect(second.run).toHaveBeenCalledTimes(1)

		withdrawSecond()
		expect(canUpdate('blog')).toBe(false)
		expect(askUpdate('blog')).toBe(false)
	})

	// the update was asked from the menu of the app's other card: the first one knows nothing of it
	it('starts none while any card of the app is at one, and still says the ask was taken', () => {
		const first = offer()
		const second = offer({ busy: () => true })
		const withdraw = [offerUpdate('blog', first), offerUpdate('blog', second)]

		expect(askUpdate('blog')).toBe(true)
		expect(first.run).not.toHaveBeenCalled()
		expect(second.run).not.toHaveBeenCalled()
		withdraw.forEach(back => back())
	})

	it('says an update is there when a card of the app knows of one', () => {
		const withdraw = [offerUpdate('blog', offer({ available: () => false })), offerUpdate('wiki', offer())]

		expect(updateAvailable('blog')).toBe(false)
		expect(updateAvailable('wiki')).toBe(true)
		expect(updateAvailable('none')).toBe(false)
		withdraw.forEach(back => back())
	})

	// the update checks of the app are off: its card cannot say, and "no" would be a guess
	it('says it is not known when no card knows of one and one cannot know', () => {
		const withdraw = [offerUpdate('blog', offer({ available: () => null })), offerUpdate('blog', offer({ available: () => false }))]
		expect(updateAvailable('blog')).toBe(null)

		withdraw.push(offerUpdate('blog', offer()))
		expect(updateAvailable('blog')).toBe(true)
		withdraw.forEach(back => back())
	})

	it('answers for no other app', () => {
		const withdraw = offerUpdate('blog', offer())

		expect(canUpdate('wiki')).toBe(false)
		expect(askUpdate('wiki')).toBe(false)
		withdraw()
	})
})
