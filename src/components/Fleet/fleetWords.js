import { SWARM_WORDS } from './swarmData'
import { SERVICE_WORDS } from './swarmServiceData'

// The words the tabs pick by a value a box sends (language-file keys), kept here so that the keys' test sees them.

// A grid item's status; anything else is shown as the box wrote it.
export const STATE_WORDS = { running: 'Running', exited: 'Stopped', paused: 'Paused', restarting: 'Restarting' }

// A VM's state, as the VM page words them.
export const VM_STATE_WORDS = { 'running': 'Running', 'shut-off': 'Stopped', 'paused': 'Paused', 'crashed': 'Crashed' }

// GET /v1/sys/autoupdate state, as the top bar words them.
export const AUTO_WORDS = { up_to_date: 'Up to date', waiting: 'Waiting', updating: 'Updating…', paused: 'Paused' }

// GET /v1/sys/os support.state: the word and the tag's tone. `unknown` shows no tag.
export const SUPPORT_WORDS = { supported: ['Supported', 'is-success'], ending_soon: ['Support ends soon', 'is-warning'], security_ended: ['Support ended', 'is-danger'] }

// GET /v1/fleet/backups: a couple's state, and the word of a box that is not green for another reason than its couples.
export const BACKUP_WORDS = { ok: 'Backed up', failed: 'Failed', late: 'Late', never: 'Never run', unknown: 'Unknown', suspended: 'Suspended', none: 'No backup' }

// the verification of a couple (restore test)
export const VERIFY_WORDS = { none: 'Not verified', passed: 'Verified', failed: 'Verification failed', not_verifiable: 'Not verifiable', running: 'Verifying…', unknown: 'Unknown' }

// GET /v1/fleet/journal: a line's kind, said without its box (the tab shows the box's name beside it). `unknown` is
// what a kind of a newer core is said with.
export const JOURNAL_WORDS = {
	box_offline: 'Went offline',
	box_online: 'Back online',
	box_added: 'Added to the fleet',
	box_renamed: 'Renamed from {old}',
	box_removed: 'Removed from the fleet',
	box_code: 'Given a new code',
	master_on: 'Master role turned on over {relay}',
	master_off: 'Master role turned off',
	relay_changed: 'Relay changed to {relay}',
	action: 'An action was sent to the box',
	backup_problem: 'A backup has a problem',
	backup_resolved: 'A backup problem is resolved',
	backup_more: '{count} more backup changes',
	// shortcut: only the ReCasaOS update can wait for a box, so these say it; word them by route when another action can
	queue_added: 'ReCasaOS update asked, it waits for the box',
	queue_sent: 'Waiting ReCasaOS update sent',
	queue_cancelled: 'Waiting ReCasaOS update cancelled',
	queue_expired: 'Waiting ReCasaOS update dropped, the box stayed away too long',
	queue_failed: 'Waiting ReCasaOS update given up, the box came back but did not take it',
	swarm_on: 'Cluster turned on',
	swarm_off: 'Cluster turned off',
	swarm_join: 'Joined the cluster',
	swarm_removed: 'Removed from the cluster',
	swarm_left: 'Left the cluster',
	swarm_told_leave: 'Told to leave the cluster',
	swarm_role: 'Role in the cluster: {role}',
	swarm_labels: 'Cluster labels changed',
	swarm_leave_failed: 'Could not leave the cluster when it was turned off',
	unknown: 'Something happened',
}

// why a relayed action got no answer. It reached the box: `cancelled`, the page that sent it went away; `sent`, a
// restart or a shutdown that may take the box down before it answers.
export const JOURNAL_RESULT_WORDS = { offline: 'Box offline', busy: 'Box busy', timeout: 'No answer in time', cancelled: 'Sent, answer not seen', sent: 'Sent', failed: 'Failed' }

// a relayed action, by the row of the master's relay table it went through; {target} is the row's {id}
export const ACTION_WORDS = {
	'POST /v1/sys/update': 'ReCasaOS update started',
	'POST /v1/sys/packages/update': 'System packages update started',
	'PUT /v2/app_management/compose/{id}/status': '{target} started or stopped',
	'PATCH /v2/app_management/compose/{id}': 'Update of {target} started',
	'POST /v2/app_management/compose/updates': 'App updates started',
	'POST /v2/app_management/apps/{id}/install': 'Installation of {target}',
	'POST /v2/app_management/image-updates': 'Image updates checked',
	'POST /v2/virt_management/vms/{id}/start': 'Virtual machine {target} started',
	'POST /v2/virt_management/vms/{id}/shutdown': 'Virtual machine {target} shut down',
	'POST /v2/virt_management/vms/{id}/reboot': 'Virtual machine {target} restarted',
	'POST /v2/virt_management/vms/{id}/force-off': 'Virtual machine {target} forced off',
	'POST /v2/app_management/backup/schedules/run': 'Backup started',
	'POST /v2/app_management/backup/verifications': 'Backup verification started',
	'POST /v2/app_management/backup/verifications/{id}/cancel': 'Backup verification cancelled',
	'POST /v2/app_management/backup/destinations/{id}/restic/check': 'Repository check of {target} started',
	'PUT /v2/app_management/backup/verification-schedule': 'Verification schedule changed',
	'PUT /v1/sys/state/restart': 'Restart asked',
	'PUT /v1/sys/state/off': 'Shutdown asked',
}

export const FLEET_WORDS = [
	...SWARM_WORDS,
	...SERVICE_WORDS,
	...Object.values(STATE_WORDS),
	...Object.values(VM_STATE_WORDS),
	...Object.values(AUTO_WORDS),
	...Object.values(BACKUP_WORDS),
	...Object.values(VERIFY_WORDS),
	...Object.values(SUPPORT_WORDS).map(([word]) => word),
	...Object.values(JOURNAL_WORDS),
	...Object.values(JOURNAL_RESULT_WORDS),
	...Object.values(ACTION_WORDS),
]
