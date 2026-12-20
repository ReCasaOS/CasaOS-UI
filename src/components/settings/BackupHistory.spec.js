// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import BackupHistory from './BackupHistory.vue'

// keys are shown as they are, so the assertions read the English
vi.mock('@/assets/lang', () => ({ default: { en_us: { 'Also stopped: {apps}': 'Also stopped: {apps}', 'Not stopped by this copy: {apps}': 'Not stopped by this copy: {apps}' } } }))

const run = fields => ({ app: 'jellyfin', destination: 'nas', stamp: 's', started_at: '2026-12-10T03:00:00Z', copied: 1, ...fields })

let wrapper

async function open(runs) {
	wrapper = mount(BackupHistory, {
		global: {
			plugins: [Buefy, i18n],
			mocks: { $api: { backup: { getRuns: () => Promise.resolve({ data: { data: runs } }) } }, $buefy: { toast: { open() {} }, dialog: { confirm() {} } } },
		},
	})
	await flushPromises()
	return wrapper
}

describe('the history of backups', () => {
	afterEach(() => wrapper?.unmount())

	// CasaOS#284: a backup that copied only the compose file is not a plain success
	it('says when a finished backup holds none of the app\'s data, and why', async () => {
		const why = 'none of the app\'s data was copied, only its definition: every folder of it is left out by this box\'s backup settings'
		await open([run({ warning: why })])

		const chips = wrapper.findAll('._chip').map(c => c.text())
		expect(chips).toEqual(['Done, no data'])
		expect(wrapper.text()).toContain(why)
	})

	it('names the linked apps stopped for the copy, and those left running', async () => {
		await open([run({ app: 'redis', also_stopped: ['freshrss', 'submaker'], not_stopped: ['pihole'] }), run({})])

		expect(wrapper.findAll('._linked').map(c => c.text())).toEqual(['Also stopped: freshrss, submaker', 'Not stopped by this copy: pihole'])
	})

	it('says Done for a backup that holds data', async () => {
		await open([run({})])

		expect(wrapper.findAll('._chip').map(c => c.text())).toEqual(['Done'])
	})
})
