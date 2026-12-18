// The copy of an app's data taken before its last update: going back to it, or deleting it. The
// dashboard's app card and the desktop's menu ask and call the same way. `name` is the app's, `title`
// the name a person reads, `changed` is called once the box took the request.
import escape from 'lodash/escape'
import { renderSize } from '@/mixins/file_utils'
import updates from '@/service/updates'

// the apps whose restore or deletion is on its way: a second confirmation meanwhile sends nothing
const sending = new Set()
async function send(name, work) {
	if (sending.has(name))
		return
	sending.add(name)
	try {
		await work()
	} finally {
		sending.delete(name)
	}
}

// noCopy: the box said there is no copy, by its answer or a go-back's 404
function failed(vm, err, noCopy = false) {
	const fallback = noCopy ? vm.$t('There is no copy from before the last update.') : err?.message || vm.$t('The box did not answer: try again.')
	vm.$buefy.toast.open({
		message: escape(err?.response?.data?.message || fallback),
		type: 'is-danger',
		duration: 5000,
	})
}

// The copy as the box has it now: the grid says only that there is one.
async function readCopy(vm, name) {
	try {
		const copy = (await updates.getBeforeUpdate(name)).data.data?.copy
		if (copy)
			return copy
		failed(vm, null, true)
	} catch (err) {
		failed(vm, err)
	}
	return null
}

export async function goBackConfirm(vm, name, title, changed) {
	const copy = await readCopy(vm, name)
	if (!copy)
		return
	let message = vm.$t('Go back to {from}, as it was on {date}? Everything {app} wrote since the update is lost.', {
		from: copy.from,
		date: new Date(copy.taken_at).toLocaleString(),
		app: title,
	})
	if (copy.not_covered?.length)
		message += vm.$t(' Not put back: {paths}.', { paths: copy.not_covered.join(', ') })
	vm.$buefy.dialog.confirm({
		title: vm.$t('Go back to the version before'),
		message: escape(message),
		type: 'is-danger',
		confirmText: vm.$t('Go back'),
		cancelText: vm.$t('Cancel'),
		// 202: the box goes back in the background, and the app's journal says how it went
		onConfirm: () => send(name, async () => {
			try {
				await updates.restoreBeforeUpdate(name)
				vm.$buefy.toast.open({ message: escape(vm.$t('{app} is going back to the version before.', { app: title })), type: 'is-success' })
				changed()
			} catch (err) {
				failed(vm, err, err?.response?.status === 404)
			}
		}),
	})
}

export async function dropCopyConfirm(vm, name, title, changed) {
	const copy = await readCopy(vm, name)
	if (!copy)
		return
	vm.$buefy.dialog.confirm({
		title: vm.$t('Delete the copy before the update'),
		message: escape(vm.$t('Delete the copy of {app} taken before its last update ({size})? Going back will no longer be possible.', { app: title, size: renderSize(copy.bytes) })),
		type: 'is-danger',
		confirmText: vm.$t('Delete'),
		cancelText: vm.$t('Cancel'),
		onConfirm: () => send(name, async () => {
			try {
				await updates.dropBeforeUpdate(name)
				changed()
			} catch (err) {
				failed(vm, err)
			}
		}),
	})
}
