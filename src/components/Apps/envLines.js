// A name the add row takes; compose reads more (`.`, `-`, `[`, `]`), the editor stays for those.
export const ENV_KEY = /^[A-Z_]\w*$/i

// One statement as compose-go's dotenv parser reads it: indent and `export`, the name, then `=` or
// `:` and the value (or nothing, a bare name). A quoted value is one unit, even over several lines,
// so a `NAME=` inside it is not a statement; ` #` ends an unquoted one.
const STATEMENT = /^([ \t]*(?:export[ \t]+)?)([\w.[\]-]+)(?:([ \t]*[=:][ \t]*)("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?:(?! #)[^\r\n])*)|(?=[ \t]*\r?$))/gm

// Bare when nothing in it means anything to the parser, else single quotes (literal), else double
// quotes with `\`, `"` and `$` escaped: single quotes cannot carry every `'` and `\`.
function formatValue(value) {
	if (/^[\w./:@%+,=-]+$/.test(value))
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
	const formatted = formatValue(value)
	const found = [...text.matchAll(STATEMENT)].filter(match => match[2] === name).pop()
	if (!found)
		return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${name}=${formatted}\n`

	const [statement, indent, , separator = '='] = found
	const rest = text.slice(found.index + statement.length)
	// a `#` right after the closing quote of the old value would join a bare new one
	return `${text.slice(0, found.index)}${indent}${name}${separator}${formatted}${rest.startsWith('#') ? ' ' : ''}${rest}`
}
