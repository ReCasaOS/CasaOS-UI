// What the terminal holds, as text: xterm draws it, and a finger selects nothing
// there (CasaOS#373). A line the screen folded comes back as one.
export function terminalText(term) {
	const buffer = term.buffer.active
	const lines = []
	for (let i = 0; i < buffer.length; i++) {
		const line = buffer.getLine(i)
		// trimmed at the end of the line only, not where it folds
		const text = line.translateToString(!buffer.getLine(i + 1)?.isWrapped)
		if (line.isWrapped && lines.length) {
			lines[lines.length - 1] += text
		} else {
			lines.push(text)
		}
	}
	return lines.join('\n').trimEnd()
}

// The newline that ends the last line starts no other.
export function pastedLines(text) {
	return text ? text.replace(/\r?\n$/, '').split('\n').length : 0
}
