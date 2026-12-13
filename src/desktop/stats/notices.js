// What the desktop saw happen, kept per account in this browser (the box keeps no history of
// its alerts): the newest first, the same thing again grouped with a count, a hundred at most.
import { reactive } from 'vue'

export const MAX_NOTICES = 100
const key = username => `recasaos.desktop.notices.${username}`

function read(username) {
	try {
		const saved = JSON.parse(localStorage.getItem(key(username)))
		if (saved && Array.isArray(saved.list))
			return { list: saved.list.slice(0, MAX_NOTICES), seen: Number(saved.seen) || 0 }
	} catch {}
	return { list: [], seen: 0 }
}

/**
 * @param {string} username the signed-in account
 * @param {() => number} [now] the clock (tests)
 * @returns {object} reactive { list, unread } with add(notice) and markRead()
 */
export function createNotices(username, now = Date.now) {
	const saved = read(username)
	const state = reactive({ list: saved.list, seen: saved.seen, unread: 0 })
	const recount = () => {
		state.unread = state.list.filter(notice => notice.at > state.seen).length
	}
	const write = () => {
		try {
			localStorage.setItem(key(username), JSON.stringify({ list: state.list, seen: state.seen }))
		} catch {}
	}
	recount()
	// Another tab of this browser keeps the same list: what it adds or reads shows here too, so a
	// notice read there is not rung again here, and neither tab writes over the other's.
	const onStorage = (event) => {
		if (event.key !== key(username))
			return
		const other = read(username)
		state.list = other.list
		state.seen = Math.max(state.seen, other.seen)
		recount()
	}
	if (typeof window !== 'undefined')
		window.addEventListener('storage', onStorage)
	// what another tab wrote since this one last looked, taken in before this one writes
	const catchUp = () => {
		const other = read(username)
		// a notice both tabs have is the newer one: the other tab may have counted it again
		const mine = new Map(state.list.map(notice => [notice.id, notice]))
		const newer = other.list.filter(notice => !mine.has(notice.id) || notice.at > mine.get(notice.id).at)
		if (newer.length) {
			newer.forEach(notice => mine.set(notice.id, notice))
			state.list = [...mine.values()].sort((a, b) => b.at - a.at).slice(0, MAX_NOTICES)
		}
		state.seen = Math.max(state.seen, other.seen)
		// what came in may be unread, even when add() then returns quietly
		recount()
	}
	return Object.assign(state, {
		stop() {
			if (typeof window !== 'undefined')
				window.removeEventListener('storage', onStorage)
		},
		/**
		 * @param {{ kind: string, subject: string, words: string, params?: object, level?: 'ok'|'warn'|'bad' }} notice
		 *   words: an i18n key; the same kind and subject again is grouped
		 * @param {{ quietFor?: number }} [options] quietFor: ms during which the same notice is not
		 *   rung again (a lasting condition, like a failing disk, seen anew at each sign-in)
		 */
		add(notice, { quietFor = 0 } = {}) {
			catchUp()
			const at = now()
			const same = state.list.find(old => old.kind === notice.kind && old.subject === notice.subject)
			if (same && quietFor && at - same.at < quietFor)
				return
			const rest = state.list.filter(old => old !== same)
			const entry = { id: `${notice.kind}:${notice.subject}`, level: 'warn', params: {}, ...notice, at, count: same ? same.count + 1 : 1 }
			state.list = [entry, ...rest].slice(0, MAX_NOTICES)
			recount()
			write()
		},
		markRead() {
			catchUp()
			state.seen = now()
			recount()
			write()
		},
	})
}
