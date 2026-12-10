// A name the add row takes; compose reads more (`.`, `-`, `[`, `]`), the editor stays for those.
export const ENV_KEY = /^[A-Z_]\w*$/i

// compose-go's blanks inside a line, `\r` left out so that a CRLF end is never taken for one
const BLANK = String.raw`[\t\v\f \x85\xA0]`
// only a LF ends a line for the parser; `$` would also stop at a lone CR
const END = String.raw`\r?(?![^\n])`

// One statement as compose-go's dotenv parser reads it. Sticky: each starts where the last one
// ended, as the parser walks the file, so a second statement after a closing quote is seen and a
// `NAME=` inside a quoted value is not. The name is cut where compose cuts it, whatever it holds:
// a statement compose would refuse is still taken whole, so no line stops the walk. A comment is
// only ever taken whole (`(?![^\n])`), else a banner of `#` backtracks forever.
const STATEMENT = new RegExp(
	String.raw`((?:[\s\x85]|#[^\n]*(?![^\n]))*(?:export${BLANK}+(?!${BLANK}))?)` // what precedes the name
	+ String.raw`((?:[^\s\x85#=:][^\n=:]*)?)` // the name, its trailing blanks with it
	+ String.raw`(?:([=:]${BLANK}*)("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?:(?! #|${END})[^\n])*))?`, // ` #` ends an unquoted value
	'guy',
)

// Bare when nothing in it means anything to the parser, else single quotes (literal), else double
// quotes with `\`, `"` and `$` escaped: single quotes cannot carry every `'` and `\`.
function formatValue(value, quoted) {
	if (!quoted && /^[\w./:@%+,=-]+$/.test(value))
		return value
	if (!/['\\]/.test(value))
		return `'${value}'`
	return `"${value.replace(/[\\"$]/g, '\\$&')}"`
}

/**
 * `.env` text with name set to value: its last definition (the one compose keeps) gets the new
 * value, otherwise a line is appended. Everything else is left as it was.
 */
export function setVariable(text, name, value) {
	const found = [...text.matchAll(STATEMENT)].filter(match => match[2].trimEnd() === name).pop()
	if (!found)
		return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${name}=${formatValue(value)}\n`

	const [statement, before, raw, separator, old = ''] = found
	const blanks = raw.slice(name.length)
	const rest = text.slice(found.index + statement.length)
	// something follows the closing quote on that line: a bare value would take it in
	const quoted = /^["']/.test(old) && rest.split('\n', 1)[0].trim() !== ''
	const written = formatValue(value, quoted)
	// a bare name has no `=`: its blanks, a CRLF's `\r` among them, go after the value
	const statementNow = separator ? `${name}${blanks}${separator}${written}` : `${name}=${written}${blanks}`
	return `${text.slice(0, found.index)}${before}${statementNow}${rest}`
}
