// A name the add row takes; compose reads more (`.`, `-`, `[`, `]`), the editor stays for those.
export const ENV_KEY = /^[A-Z_]\w*$/i

// compose-go's blanks inside a line, `\r` left out so that a CRLF end is never taken for one
const BLANK = String.raw`[\t\v\f \x85\xA0]`

// One statement as compose-go's dotenv parser reads it. Sticky: each starts where the last one
// ended, as the parser walks the file, so a second statement after a closing quote is seen and a
// `NAME=` inside a quoted value is not. A comment is only ever taken whole (`(?![^\n])`), else a
// banner of `#` backtracks forever.
const STATEMENT = new RegExp(
	String.raw`((?:[\s\x85]|#[^\n]*(?![^\n]))*(?:export${BLANK}+)?)` // what precedes the name
	+ String.raw`([\p{L}\p{N}_.[\]-]+)` // the name, then `=` or `:` and the value; ` #` ends an unquoted one
	+ String.raw`(?:(${BLANK}*[=:]${BLANK}*)("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?:(?! #)[^\r\n])*)`
	+ String.raw`|(?=${BLANK}*\r?$))`, // or nothing: a bare name
	'gmuy',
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
	const found = [...text.matchAll(STATEMENT)].filter(match => match[2] === name).pop()
	if (!found)
		return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${name}=${formatValue(value)}\n`

	const [statement, before, , separator = '=', old = ''] = found
	const rest = text.slice(found.index + statement.length)
	// something follows the closing quote on that line: a bare value would take it in
	const quoted = /^["']/.test(old) && rest.split('\n', 1)[0].trim() !== ''
	return `${text.slice(0, found.index)}${before}${name}${separator}${formatValue(value, quoted)}${rest}`
}
