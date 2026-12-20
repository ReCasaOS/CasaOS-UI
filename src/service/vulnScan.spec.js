import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { instance } from '@/service/service.js'
import { followRescan, refresh, resetVulnScan, updateFixesNothing, vulnScan, vulnScanApi } from './vulnScan.js'

vi.mock('@/service/service.js', () => {
	const answer = () => Promise.resolve({ data: { data: [] } })
	return { instance: { get: vi.fn(answer), post: vi.fn(answer) } }
})

const NOW = Date.parse('2026-11-24T06:00:00Z')
const body = data => Promise.resolve({ data: { data } })
const reads = () => instance.get.mock.calls.filter(([url]) => url === '/v2/vuln_scan/apps').length
const gone = () => Promise.reject(Object.assign(new Error('not found'), { response: { status: 404 } }))

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(NOW)
	vi.clearAllMocks()
	instance.get.mockImplementation(() => body([]))
	resetVulnScan()
})
afterEach(() => {
	vi.useRealTimers()
})

describe('the vulnerability scans of this box', () => {
	// a check that ended during a read may not be in it: the read asked for then follows it
	it('reads once more when asked to during a read', async () => {
		const held = {}
		instance.get.mockImplementationOnce(() => new Promise((resolve) => {
			held.answer = resolve
		}))
		const first = refresh({ force: true })
		const asked = refresh({ force: true })
		refresh({ force: true })
		await vi.waitFor(() => expect(held.answer).toBeDefined())
		held.answer({ data: { data: [] } })
		await Promise.all([first, asked])
		expect(reads()).toBe(2)
	})

	it('reads the apps once in five minutes at most, whoever asks, and keeps them by name', async () => {
		instance.get.mockImplementation(() => body([
			{ app: 'vaultwarden', loose: false, critical: 4, high: 117, actionable: true, os_only: false, skipped: '' },
			{ app: 'mailpit', loose: false, critical: 0, high: 0, actionable: false, os_only: false, skipped: '' },
		]))
		await Promise.all([refresh(), refresh()])
		expect(reads()).toBe(1)
		expect(instance.get).toHaveBeenCalledWith('/v2/vuln_scan/apps')
		expect(vulnScan.ok).toBe(true)
		expect(vulnScan.apps.vaultwarden).toMatchObject({ critical: 4, high: 117, actionable: true })
		expect(vulnScan.apps.mailpit).toMatchObject({ critical: 0, actionable: false })

		vi.setSystemTime(NOW + 4 * 60000)
		await refresh()
		expect(reads()).toBe(1)
		vi.setSystemTime(NOW + 5 * 60000)
		await refresh()
		expect(reads()).toBe(2)
		await refresh({ force: true })
		expect(reads()).toBe(3)
	})

	it('leaves out a container made by hand: it may carry the name of an app', async () => {
		instance.get.mockImplementation(() => body([
			{ app: 'redis', loose: true, critical: 9, high: 0, actionable: false },
			{ app: 'redis', loose: false, critical: 0, high: 1, actionable: false },
		]))
		await refresh()
		expect(vulnScan.apps.redis).toMatchObject({ critical: 0, high: 1 })
	})

	it('shows nothing on a box without the module', async () => {
		instance.get.mockImplementation(gone)
		await refresh()
		expect(vulnScan).toMatchObject({ ok: false, apps: {} })
	})

	it('shows nothing when the answer is not a list of apps', async () => {
		for (const data of [null, 'x', { app: 'vaultwarden' }, [null, 3, { critical: 1 }, { app: '__proto__', critical: 1 }]]) {
			resetVulnScan()
			instance.get.mockImplementation(() => body(data))
			await refresh()
			expect(Object.keys(vulnScan.apps)).toEqual([])
		}
	})

	// an update checked and found to fix none of the critical ones is no longer offered: the list and the card say only what was found
	it('stops offering an update its check found to fix none of the critical vulnerabilities, and only then', async () => {
		const pair = { current_id: 'sha256:old', fixed_ids: [], remaining_ids: ['CVE-1', 'CVE-9'], verdict: 'not_worse' }
		const checks = {
			anythingllm: { state: 'done', images: [pair] },
			// fixes high ones, not the critical one: still nothing that matters
			n8n: { state: 'done', images: [{ ...pair, fixed_ids: ['CVE-7'] }] },
			vaultwarden: { state: 'done', images: [{ ...pair, fixed_ids: ['CVE-1'], remaining_ids: ['CVE-9'] }] },
			jellyfin: { state: 'running', images: [] },
		}
		const detail = { images: [{ image_id: 'sha256:old', findings: [{ id: 'CVE-1', severity: 'CRITICAL' }, { id: 'CVE-7', severity: 'HIGH' }, { id: 'CVE-9', severity: 'HIGH' }] }] }
		instance.get.mockImplementation((url) => {
			const app = url.match(/update-check\/(.+)$/)?.[1]
			if (app) {
				return checks[app] ? body(checks[app]) : gone()
			}
			if (url.startsWith('/v2/vuln_scan/apps/')) {
				return body(detail)
			}
			return body(['anythingllm', 'n8n', 'vaultwarden', 'jellyfin', 'calibre'].map(app => ({ app, loose: false, critical: 1, high: 2, actionable: true })))
		})
		await refresh()
		for (const app of ['anythingllm', 'n8n']) {
			expect(vulnScan.apps[app]).toMatchObject({ actionable: false, update_fixes_nothing: true })
		}
		for (const app of ['vaultwarden', 'jellyfin', 'calibre']) {
			expect(vulnScan.apps[app]).toMatchObject({ actionable: true })
		}
	})

	it('reads a check as fixing nothing only when each critical or exploited vulnerability is said to remain', () => {
		const pair = { current_id: 'sha256:old', fixed_ids: [], remaining_ids: ['CVE-1', 'CVE-2'] }
		const detail = { images: [{ image_id: 'sha256:old', findings: [{ id: 'CVE-1', severity: 'CRITICAL' }, { id: 'CVE-2', severity: 'HIGH', exploited: true }, { id: 'CVE-3', severity: 'HIGH' }] }] }
		const done = images => ({ state: 'done', images })
		expect(updateFixesNothing(done([pair]), detail)).toBe(true)
		expect(updateFixesNothing(done([{ ...pair, fixed_ids: ['CVE-3'] }]), detail)).toBe(true)
		// one fixed, or one the check did not sort, or an image it could not compare: not "fixes nothing"
		expect(updateFixesNothing(done([{ ...pair, fixed_ids: ['CVE-2'], remaining_ids: ['CVE-1'] }]), detail)).toBe(false)
		expect(updateFixesNothing(done([{ ...pair, remaining_ids: ['CVE-1'] }]), detail)).toBe(false)
		expect(updateFixesNothing(done([{ ...pair, reason: 'not enough room' }]), detail)).toBe(false)
		// an image the update leaves as it is keeps what it has
		expect(updateFixesNothing({ state: 'done', images: [{ ...pair, current_id: 'sha256:db' }], unchanged_ids: ['sha256:old'] }, detail)).toBe(true)
		expect(updateFixesNothing(done([]), detail)).toBe(false)
		expect(updateFixesNothing(done([pair]), { images: [] })).toBe(false)
		expect(updateFixesNothing({ state: 'failed', images: [pair] }, detail)).toBe(false)
		expect(updateFixesNothing(null, detail)).toBe(false)
	})

	it('drops what it showed when the module stops answering', async () => {
		instance.get.mockImplementation(() => body([{ app: 'vaultwarden', loose: false, critical: 4, high: 0, actionable: true }]))
		await refresh()
		instance.get.mockImplementation(gone)
		await refresh({ force: true })
		expect(vulnScan).toMatchObject({ ok: false, apps: {} })
	})

	// the module scans by itself when an app runs a new image, a little after the update is over
	describe('after an app was installed, updated or removed', () => {
		let lastRun, running, apps
		const calls = path => instance.get.mock.calls.filter(([url]) => url === path).length
		beforeEach(async () => {
			lastRun = '2026-11-24T05:31:00Z'
			running = false
			apps = [{ app: 'jellyfin', loose: false, critical: 2, high: 0, actionable: true }]
			instance.get.mockImplementation(url => body(url.endsWith('/status') ? { running, last_run: lastRun } : apps))
			await refresh()
			instance.get.mockClear()
		})

		it('reads the apps at once, then again when the scan that follows is over', async () => {
			const done = followRescan()
			await vi.advanceTimersByTimeAsync(0)
			expect(calls('/v2/vuln_scan/apps')).toBe(1)

			// the module has not started yet: the old scan is not the one waited for
			await vi.advanceTimersByTimeAsync(10000)
			expect(calls('/v2/vuln_scan/apps')).toBe(1)

			running = true
			await vi.advanceTimersByTimeAsync(10000)
			expect(calls('/v2/vuln_scan/apps')).toBe(1)

			apps = [{ app: 'jellyfin', loose: false, critical: 0, high: 0, actionable: false }]
			running = false
			lastRun = '2026-11-24T06:02:00Z'
			await vi.advanceTimersByTimeAsync(10000)
			await done
			expect(calls('/v2/vuln_scan/apps')).toBe(2)
			expect(vulnScan.apps.jellyfin).toMatchObject({ critical: 0, actionable: false })

			const asked = calls('/v2/vuln_scan/status')
			await vi.advanceTimersByTimeAsync(60000)
			expect(calls('/v2/vuln_scan/status')).toBe(asked)
		})

		it('gives up after three minutes when no scan follows', async () => {
			const done = followRescan()
			await vi.advanceTimersByTimeAsync(180000)
			await done
			const asked = calls('/v2/vuln_scan/status')
			expect(asked).toBeLessThanOrEqual(20)
			await vi.advanceTimersByTimeAsync(60000)
			expect(calls('/v2/vuln_scan/status')).toBe(asked)
			expect(calls('/v2/vuln_scan/apps')).toBe(1)
		})

		it('waits for a scan that runs, however long a large image takes', async () => {
			const done = followRescan()
			running = true
			await vi.advanceTimersByTimeAsync(10 * 60000)
			running = false
			lastRun = '2026-11-24T06:12:00Z'
			await vi.advanceTimersByTimeAsync(10000)
			await done
			expect(calls('/v2/vuln_scan/apps')).toBe(2)
		})

		it('asks nothing of a box without the module', async () => {
			resetVulnScan()
			await followRescan()
			await vi.advanceTimersByTimeAsync(60000)
			expect(instance.get).not.toHaveBeenCalled()
		})

		it('waits once when two apps change one after the other', async () => {
			followRescan()
			await vi.advanceTimersByTimeAsync(0)
			followRescan()
			await vi.advanceTimersByTimeAsync(0)
			const asked = calls('/v2/vuln_scan/status')
			await vi.advanceTimersByTimeAsync(10000)
			expect(calls('/v2/vuln_scan/status')).toBe(asked + 1)
		})
	})

	it('asks for one app by its name, whatever is in it', async () => {
		await vulnScanApi.app('my app/../x')
		expect(instance.get).toHaveBeenCalledWith('/v2/vuln_scan/apps/my%20app%2F..%2Fx')
		await vulnScanApi.status()
		expect(instance.get).toHaveBeenCalledWith('/v2/vuln_scan/status')
		await vulnScanApi.scan()
		expect(instance.post).toHaveBeenCalledWith('/v2/vuln_scan/scan')
		await vulnScanApi.scanApp('my app/../x')
		expect(instance.post).toHaveBeenCalledWith('/v2/vuln_scan/apps/my%20app%2F..%2Fx/scan')
	})
})
