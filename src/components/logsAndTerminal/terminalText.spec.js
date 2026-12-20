// @vitest-environment happy-dom
import { Terminal } from '@xterm/xterm'
import { describe, expect, it } from 'vitest'
import { pastedLines, terminalText } from './terminalText'

async function shown(text, options) {
	const term = new Terminal({ cols: 10, rows: 4, ...options })
	await new Promise(resolve => term.write(text, resolve))
	return terminalText(term)
}

describe('the terminal\'s text, to copy it', () => {
	it('gives back one line for a long one the screen folded', async () => {
		expect(await shown('echo abcdefghijklmnopqrstuvwxyz\r\nok')).toBe('echo abcdefghijklmnopqrstuvwxyz\nok')
	})

	it('keeps the space a fold falls on', async () => {
		expect(await shown('123456789 abc')).toBe('123456789 abc')
	})

	it('includes what scrolled off the screen', async () => {
		expect(await shown('1\r\n2\r\n3\r\n4\r\n5\r\n6')).toBe('1\n2\n3\n4\n5\n6')
	})

	it('keeps the blank lines between two, not those after the last', async () => {
		expect(await shown('a\r\n\r\nb   \r\n')).toBe('a\n\nb')
	})

	it('starts with the rest of a folded line whose start is gone', async () => {
		expect(await shown('aaaaaaaaaabbbbbbbbbbcc\r\nd', { rows: 2, scrollback: 0 })).toBe('cc\nd')
	})
})

describe('the lines of a pasted text', () => {
	it.each([['', 0], ['ls', 1], ['ls\n', 1], ['ls\npwd', 2], ['ls\r\npwd\r\n', 2], ['a\n\nb', 3]])('%j holds %i', (text, n) => {
		expect(pastedLines(text)).toBe(n)
	})
})
