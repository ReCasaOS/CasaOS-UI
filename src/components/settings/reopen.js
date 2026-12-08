import { openWithEscape } from '../VirtualMachines/modalStack'

let opened = 0

// A window opened from the Settings menu shuts the menu; when the window closes, the menu opens again
// where it was: the same category (kept in localStorage), inside it on a phone, the same search, the focus
// on the control that opened the window (CasaOS#269).
// vm is the TopBar; params go to Buefy's modal.open unchanged (to openWithEscape when escape is set), plus a
// class that marks the window and the onClose that brings the menu back. reopen: false for a window after
// which the page reloads or goes to another address: the menu would only flash before it.
export function openFromSettings(vm, params, { escape = false, reopen = true } = {}) {
	const drop = vm.$refs.settingsDrop
	// opened some other way (the menu shut): nothing to come back to
	const fromMenu = drop?.isActive !== false
	const back = { inside: vm.settingsIn, query: vm.settingsQuery, focus: document.activeElement }
	const route = vm.$route?.fullPath
	// Buefy keeps "modal is-active" on a window while it fades out: the mark tells this one apart
	const mark = `settings-window-${++opened}`
	const onClose = () => {
		params.onClose?.()
		if (!fromMenu || !reopen)
			return
		// after the window's own close has gone through: by then a window it opened is in the page
		setTimeout(() => {
			const another = [...document.querySelectorAll('.modal.is-active')]
				.some(modal => !modal.classList.contains(mark) && modal.style.display !== 'none')
			if (vm.$route?.fullPath !== route || another || drop?.isActive)
				return
			vm.settingsReturn = back
			drop?.toggle()
		})
	}
	const customClass = [params.customClass, mark].filter(Boolean).join(' ')
	if (fromMenu)
		drop?.toggle()
	if (escape)
		return openWithEscape(vm.$buefy, { ...params, customClass, onClose })
	return vm.$buefy.modal.open({ ...params, customClass, onClose })
}

// Once the menu is open again: the control that opened the window, if it is still there to take the focus.
export function focusSettingsReturn(back) {
	const control = back?.focus
	if (control?.isConnected && control !== document.body && control.offsetParent !== null)
		control.focus()
}
