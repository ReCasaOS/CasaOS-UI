// The literal words of a translated hint (`.env`, `${KEY}`, `KEY=VALUE`, a lone `#`, `TZ`/`PUID`/`PGID`), so a
// template can show them as code without changing the translation keys. Text at even indexes, code at odd ones.
const CODE_WORDS = /(\$\{\w+\}|\.env\b|\b\p{Lu}+=\p{Lu}+\b|(?<=\s)#(?=\s)|\b(?:TZ|PUID|PGID)\b)/u

export function codeParts(text) {
	return String(text).split(CODE_WORDS)
}
