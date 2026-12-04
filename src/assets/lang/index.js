// import.meta.glob is Vite's; the keys are './en_us.json', the values the modules.
const files = import.meta.glob('./*.json', { eager: true })
const langs = {}
for (const [key, mod] of Object.entries(files)) {
	langs[key.replace(/(\.\/|\.json$)/g, '').toLowerCase()] = mod.default
}

export default langs
