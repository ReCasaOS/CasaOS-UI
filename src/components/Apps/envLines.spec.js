import { describe, expect, it } from 'vitest'
import { ENV_KEY, setVariable } from './envLines'

// every output below, but those of files compose refuses, was fed once through compose-go
// v2.15.0's dotenv parser (the box's version) and read back as the same value, other keys untouched
describe('envLines', () => {
	it('takes only letters, digits and _ as a name, not starting with a digit', () => {
		for (const ok of ['A', '_a', 'API_KEY2'])
			expect(ENV_KEY.test(ok), ok).toBe(true)
		for (const bad of ['', '2A', 'A-B', 'A.B', 'A B', 'A=', 'é', 'export A'])
			expect(ENV_KEY.test(bad), bad).toBe(false)
	})

	// String.raw: what is written here is what lands in the file, backslashes included
	it.each([
		['plain/path:1.2,x%+@=-_', 'plain/path:1.2,x%+@=-_'],
		['', `''`],
		['two words', `'two words'`],
		['  padded  ', `'  padded  '`],
		['a #b', `'a #b'`],
		['#x', `'#x'`],
		['say "hi"', `'say "hi"'`],
		// eslint-disable-next-line no-template-curly-in-string -- the literal value under test
		['$HOME ${X} $$', `'$HOME \${X} $$'`],
		[`it's`, `"it's"`],
		[`'quoted'`, `"'quoted'"`],
		[`it's "$5"`, String.raw`"it's \"\$5\""`],
		[String.raw`a\nb`, String.raw`"a\\nb"`],
		['C:\\dir\\', String.raw`"C:\\dir\\"`],
		[`\\'`, String.raw`"\\'"`],
	])('writes %j so that compose reads the same value', (value, written) => {
		expect(setVariable('', 'K', value)).toBe(`K=${written}\n`)
	})

	it('appends on its own line and leaves the rest as it was', () => {
		expect(setVariable('# c\nA=1', 'B', '2')).toBe('# c\nA=1\nB=2\n')
		expect(setVariable('A=1\n\n', 'B', '2')).toBe('A=1\n\nB=2\n')
		// neither a comment nor a longer name is the key
		expect(setVariable('# A=old\nA_B=1\n', 'A', '2')).toBe('# A=old\nA_B=1\nA=2\n')
	})

	it('replaces the value of the line compose reads, the last one, keeping its shape', () => {
		expect(setVariable('A=1\n# keep\nB=2\n', 'A', 'x y')).toBe(`A='x y'\n# keep\nB=2\n`)
		expect(setVariable('A=1\nA=2\n', 'A', '3')).toBe('A=1\nA=3\n')
		expect(setVariable('  export A = old value # why\nB=2', 'A', 'new')).toBe('  export A = new # why\nB=2')
		expect(setVariable('A: old\r\nB=2\r\n', 'A', 'new')).toBe('A: new\r\nB=2\r\n')
		expect(setVariable('export A\nB=2\n', 'A', '1')).toBe('export A=1\nB=2\n')
		expect(setVariable('A=\nB=2\n', 'A', '1')).toBe('A=1\nB=2\n')
	})

	it('keeps a quoted value quoted when something follows it on its line', () => {
		// bare, the new value would take the rest of the line into itself
		expect(setVariable(`A='old # not a comment' # why\n`, 'A', 'new')).toBe(`A='new' # why\n`)
		expect(setVariable('A="old"#why\n', 'A', 'new')).toBe(`A='new'#why\n`)
		expect(setVariable('A="old"\t#why\n', 'A', 'new')).toBe(`A='new'\t#why\n`)
		expect(setVariable('A="old" B=2\n', 'A', 'new')).toBe(`A='new' B=2\n`)
		// nothing after it: as plain as the value allows
		expect(setVariable('A="old"  \r\nB=2', 'A', 'new')).toBe('A=new  \r\nB=2')
	})

	it('finds a definition wherever compose reads one', () => {
		// a non-breaking space before `=` is a blank to compose
		expect(setVariable('A=1\nA =2\n', 'A', '3')).toBe('A=1\nA =3\n')
		// a second statement after a closing quote, on the same line
		expect(setVariable('B=0\nA="x" B=2\n', 'B', '3')).toBe('B=0\nA="x" B=3\n')
		// a lone CR ends no line: `B=2` is part of A's value, not a definition
		expect(setVariable('A=foo\rB=2\n', 'B', '3')).toBe('A=foo\rB=2\nB=3\n')
		expect(setVariable('A=foo\rB=2\r\n', 'A', 'new')).toBe('A=new\r\n')
		// compose takes `A<tab>B` for a name of its own, its value over as many lines as it quotes
		expect(setVariable('A=1\nA\tB=2\nA=3\n', 'A', '4')).toBe('A=1\nA\tB=2\nA=4\n')
		expect(setVariable(`A=1\nX\tY='hello\nA=inside\nZ=end'\n`, 'A', 'new')).toBe(`A=new\nX\tY='hello\nA=inside\nZ=end'\n`)
		// a name compose refuses: its quoted value is still not read as lines of the file
		expect(setVariable(`A=1\nNO SPACE="x\nA=inside"\n`, 'A', '2')).toBe(`A=2\nNO SPACE="x\nA=inside"\n`)
		expect(setVariable('A=1\nA\r=2\n', 'A', '3')).toBe('A=1\nA\r=3\n')
		expect(setVariable('﻿A=1\n', 'A', '2')).toBe('﻿A=2\n')
		expect(setVariable('É=1\n##########\nA=1\n', 'A', '2')).toBe('É=1\n##########\nA=2\n')
		// a banner above a line nobody can read must not hang the scan
		const broken = `${'#'.repeat(200)}\n!\n`
		expect(setVariable(broken, 'A', '1')).toBe(`${broken}A=1\n`)
	})

	it('takes a quoted value over several lines as one', () => {
		const file = 'CERT="line one\nA=not a key\n\\"end\\""\nA=1\n'
		expect(setVariable(file, 'A', '2')).toBe('CERT="line one\nA=not a key\n\\"end\\""\nA=2\n')
		expect(setVariable(file, 'CERT', 'short')).toBe('CERT=short\nA=1\n')
		expect(setVariable(`K='x\nA=inside'\n`, 'A', '1')).toBe(`K='x\nA=inside'\nA=1\n`)
	})
})
