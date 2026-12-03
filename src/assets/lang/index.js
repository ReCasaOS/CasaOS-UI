// The language files are gathered with Vite's import.meta.glob (require.context is webpack-only).
const files = import.meta.glob('./*.json', { eager: true })
const langs = {}
for (const [key, mod] of Object.entries(files)) {
	langs[key.replace(/(\.\/|\.json$)/g, '').toLowerCase()] = mod.default
}

export default langs
