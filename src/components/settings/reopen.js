import { openWithEscape } from '../VirtualMachines/modalStack'

let opened = 0

// The click on a row of the Settings menu: shut the menu and note where it was, at once, before a window
// loaded on demand has arrived. What it returns goes to openFromSettings as `left`.
export function leaveSettings(vm) {
	const drop = vm.$refs.settingsDrop
	// opened some other way (the menu shut): nothing to come back to
	const fromMenu = drop?.isActive !== false
	const left = {
		fromMenu,
		route: vm.$route?.fullPath,
		back: { inside: vm.settingsIn, query: vm.settingsQuery, focus: document.activeElement },
	}
	if (fromMenu)
		drop?.toggle()
	return left
}

// A window opened from the Settings menu shuts the menu; when the window closes, the menu opens again
// where it was: the same category (kept in localStorage), inside it on a phone, the same search, the focus
// on the control that opened the window (CasaOS#269). It stays shut when the window led to another page, or
// when another window is still open (one this window opened, such as the API widget editor).
// vm is the TopBar; params go to Buefy's modal.open unchanged (to openWithEscape when escape is set), plus a
// class that marks the window and the onClose that brings the menu back.
export function openFromSettings(vm, params, { escape = false, left = leaveSettings(vm) } = {}) {
	const drop = vm.$refs.settingsDrop
	// Buefy keeps "modal is-active" on a window while it fades out: the mark tells this one apart
	const mark = `settings-window-${++opened}`
	let done = false
	const onClose = () => {
		params.onClose?.()
		// a second close in the same tick would toggle the menu shut again
		if (done || !left.fromMenu)
			return
		done = true
		// after the window's own close has gone through: by then a window it opened is in the page
		setTimeout(() => {
			const another = [...document.querySelectorAll('.modal.is-active')]
				.some(modal => !modal.classList.contains(mark) && modal.style.display !== 'none')
			if (vm.$route?.fullPath !== left.route || another || drop?.isActive)
				return
			vm.settingsReturn = left.back
			drop?.toggle()
		})
	}
	const customClass = [params.customClass, mark].filter(Boolean).join(' ')
	if (escape)
		return openWithEscape(vm.$buefy, { ...params, customClass, onClose })
	return vm.$buefy.modal.open({ ...params, customClass, onClose })
}

// Once the menu is open again: the control that opened the window, if the menu is still open and the
// control still shown.
export function focusSettingsReturn(back, drop) {
	const control = back?.focus
	if (drop?.isActive && control?.isConnected && control !== document.body && control.offsetParent !== null)
		control.focus()
}
