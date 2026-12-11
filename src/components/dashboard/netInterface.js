// The network card the dashboard follows (CasaOS#291): '' is Automatic, else a card's name. The account's copy is on the box
// (UserService custom storage), localStorage the copy read before the box answers.
export const NET_INTERFACE_KEY = 'networkInterface'
export const NET_INTERFACE_SERVER_KEY = 'network_interface'

export function readNetInterface() {
	return (typeof localStorage === 'undefined' ? '' : localStorage.getItem(NET_INTERFACE_KEY)) || ''
}

// Buefy's menu items are anchors with no href, which Enter and Space do not click.
export function pickByKey(event) {
	if (event.target.classList.contains('dropdown-item')) {
		event.preventDefault()
		event.target.click()
	}
}

// counts the picks: an answer of the box asked for before a pick is older than it
let picks = 0

export function pickNetInterface(api, store, name) {
	picks++
	store.commit('SET_NETWORK_INTERFACE', name)
	// a box that does not take it leaves the pick to this browser
	api.users.setCustomStorage(NET_INTERFACE_SERVER_KEY, { interface: name }).catch(() => {})
}

// An account that never chose, or a box that does not answer, leaves this browser's copy.
export async function loadAccountNetInterface(api, store) {
	const before = picks
	try {
		const res = await api.users.getCustomStorage(NET_INTERFACE_SERVER_KEY)
		const name = res?.data?.success === 200 ? res.data.data?.interface : undefined
		if (typeof name === 'string' && picks === before) {
			store.commit('SET_NETWORK_INTERFACE', name)
		}
	} catch {
		// the browser's copy stays
	}
}

// The pick of before was an index in the list, kept by this browser (`networkId`): read once, as the name it points at, and dropped.
export function migrateNetPick(store, list) {
	const old = localStorage.getItem('networkId')
	if (old === null || !list?.length) {
		return
	}
	localStorage.removeItem('networkId')
	const name = old === '' ? undefined : list[Number(old)]?.name
	// a choice kept by name since, this browser's or the account's, wins
	if (name && localStorage.getItem(NET_INTERFACE_KEY) === null) {
		store.commit('SET_NETWORK_INTERFACE', name)
	}
}
