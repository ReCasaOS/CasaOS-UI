import messages from '@/assets/lang'

const DEFAULT = 'en_us'

// The listed language closest to what the browser says: 'fr', 'fr-FR' and
// 'fr-CA' all give 'fr_fr'; English when no listed language fits.
export function languageFromBrowser(value) {
	const lang = String(value || '').toLowerCase().replace(/-/g, '_')
	if (messages[lang]) {
		return lang
	}
	let [base] = lang.split('_')
	if (base === 'nb' || base === 'nn') {
		base = 'no'
	}
	if (base === 'zh' && /_(?:hant|tw|hk|mo)(?:_|$)/.test(lang)) {
		return messages.zh_tw ? 'zh_tw' : DEFAULT
	}
	const same = Object.keys(messages).filter(key => key.startsWith(`${base}_`))
	return same.find(key => key === `${base}_${base}`) || same[0] || DEFAULT
}

// A saved language that is not listed: English, the language the dashboard
// showed for it so far (older builds saved 'fr' as the browser said it).
export function knownLanguage(value) {
	return messages[value] ? value : DEFAULT
}
