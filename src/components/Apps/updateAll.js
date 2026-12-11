// The words of the update-every-app dialog, kept out of the component so they can
// be checked without mounting it.

import { renderSize } from '@/mixins/file_utils'

// One line per service of the plan: what the image moves to, or that a newer
// build of the same tag is waiting.
export function describeService(app, service) {
	if (app.kind === 'catalogue' && service.from !== service.to) {
		return { message: '{service}: {from} → {to}', params: { service: service.name, from: service.from, to: service.to } }
	}

	return { message: '{service}: a newer build of {image}', params: { service: service.name, image: service.from } }
}

// Where a run stands: how many are done, and what became of them once it is over.
export function runSummary(run) {
	const apps = (run && run.apps) || []
	const count = state => apps.filter(app => app.state === state).length
	const done = count('updated') + count('current') + count('failed') + count('blocked') + count('no_copy_room')

	if (!run || !run.finished_at) {
		return { message: '{done} of {total} done', params: { done, total: apps.length } }
	}

	const params = { updated: count('updated'), current: count('current'), failed: count('failed') }
	if (!count('blocked')) {
		return { message: 'Done: {updated} updated, {current} already current, {failed} failed.', params }
	}

	return {
		message: 'Done: {updated} updated, {current} already current, {failed} failed, {blocked} blocked.',
		params: { ...params, blocked: count('blocked') },
	}
}

// Why the copy of an app's data before its update has no room, from the box's measure (room):
// the room could not be measured, or its disk would keep too little free. An older box says
// only the size (bytes).
export function copyRoomSentence(room, bytes) {
	if (room?.error) {
		return { message: 'The room for the copy before the update could not be measured: {reason}.', params: { reason: room.error } }
	}
	if (room?.disk) {
		return {
			message: 'Not enough room on {disk} for the copy before the update: it needs {size}, {free} is free and {keep} must stay free.',
			params: { disk: room.disk, size: renderSize(room.bytes || 0), free: renderSize(room.free || 0), keep: renderSize(room.keep || 0) },
		}
	}

	return { message: 'No room for the copy before the update ({size} needed).', params: { size: renderSize(bytes || 0) } }
}

export const STATE_LABELS = {
	queued: 'waiting',
	updating: 'updating…',
	updated: 'updated',
	current: 'already current',
	failed: 'failed',
	blocked: 'blocked',
	no_copy_room: 'not updated: no room for the copy',
}
