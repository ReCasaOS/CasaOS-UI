// What the rest of the dashboard knows about Multipass: whether the module answers,
// the app card, and how to open the page.
import { defineAsyncComponent } from 'vue'
import { openWithEscape } from '@/components/VirtualMachines/modalStack'
import { assetUrl } from '@/plugins/assetUrl'

const MultipassPage = defineAsyncComponent(() => import('./MultipassPage.vue'))

let probe = null

export const MULTIPASS_APP_NAME = 'Multipass'

export function multipassApplication() {
	return {
		id: 'multipass',
		name: MULTIPASS_APP_NAME,
		title: {
			en_us: 'Multipass',
		},
		icon: assetUrl('/img/app/vms.svg'),
		status: 'running',
		app_type: 'system',
	}
}

// The module answers GET /v2/multipass/status once it is installed.
// A 404 means it is not installed: the card stays away.
export function hasMultipass() {
	if (!probe) {
		probe = import('@/service/service.js').then(({ api }) => api.get('/v2/multipass/status')).then(() => true).catch((e) => {
			if (e.response?.status !== 404) {
				probe = null
			}
			return false
		})
	}
	return probe
}

export function forgetMultipass() {
	probe = null
}

export function openMultipass(buefy) {
	return openWithEscape(buefy, {
		component: MultipassPage,
		hasModalCard: true,
		trapFocus: true,
		scroll: 'keep',
		animation: 'zoom-in',
		customClass: 'vm-modal',
	})
}
