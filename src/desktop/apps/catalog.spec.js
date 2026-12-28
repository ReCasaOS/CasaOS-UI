import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appUrl, buildCatalog, cachedCatalog, forgetLogsAnswer, loadCatalog } from './catalog'
import { toolsFor } from './tools'

// what the box answers about its logs: kept (200), none (404), or no answer (500)
const logsAnswer = vi.hoisted(() => ({ status: 200 }))
vi.mock('@/service/logs', () => ({ logsApi: { settings: async () => ({ ok: logsAnswer.status === 200, status: logsAnswer.status }) } }))
beforeEach(() => {
	logsAnswer.status = 200
	forgetLogsAnswer()
})

const owner = { canWrite: true, isAdmin: true, canReadModule: () => true }
const family = { canWrite: false, isAdmin: false, canReadModule: m => m === 'files' }

const jellyfin = { name: 'jellyfin', title: { en_us: 'Jellyfin', fr_fr: 'Jellyfin FR' }, icon: '/j.png', status: 'running', app_type: 'v2app', scheme: 'http', hostname: '', port: '8096', index: '/' }
const legacy = { name: 'old', title: { en_us: 'Old' }, app_type: 'v1app', port: '80' }
const container = { name: 'bare', title: { en_us: 'Bare' }, app_type: 'container', port: '81' }
const noUi = { name: 'worker', title: {}, app_type: 'v2app', status: 'running', port: '', index: '', hostname: '' }
const wiki = { name: 'wiki', type: 'LinkApp', host: 'https://wiki.example.org', state: 'running', icon: '/w.png' }

describe('the tools an account may open', () => {
	it('is Files, Logs and Statistics for a family account that reads files, as in Classic', () => {
		expect(toolsFor(family).map(tool => tool.ref)).toEqual(['tool:files', 'tool:logs', 'tool:stats'])
	})

	it('keeps the storage management panel to an account that may write, as Settings does', () => {
		const reader = { ...family, canReadModule: m => m === 'storage' || m === 'system' }
		expect(toolsFor(reader).map(tool => tool.ref)).not.toContain('tool:storage')
	})

	it('is all but the optional services\' for the owner', () => {
		expect(toolsFor(owner).map(tool => tool.ref).sort()).toEqual(
			['tool:appstore', 'tool:backups', 'tool:files', 'tool:logs', 'tool:monitor', 'tool:stats', 'tool:storage', 'tool:terminal', 'tool:vms'],
		)
	})

	it('has the System monitor for an account with the system right only', () => {
		expect(toolsFor({ ...family, canReadModule: m => m === 'system' }).map(tool => tool.ref)).toContain('tool:monitor')
		expect(toolsFor(family).map(tool => tool.ref)).not.toContain('tool:monitor')
	})
})

describe('the address of an app', () => {
	it('is the box with the app\'s port and page', () => {
		expect(appUrl(jellyfin, '192.168.1.5')).toBe('http://192.168.1.5:8096/')
	})

	it('takes a bare IPv6 hostname that is the box itself for the dashboard', () => {
		expect(appUrl({ ...jellyfin, hostname: 'fd00::5', port: '', index: '' }, '[fd00::5]')).toBe(null)
	})

	it('brackets an IPv6 host', () => {
		expect(appUrl({ ...jellyfin, hostname: 'fd00::5', port: '8080', index: '' }, '192.168.1.5')).toBe('http://[fd00::5]:8080')
	})

	it('is the app\'s own host when it has one', () => {
		expect(appUrl({ ...jellyfin, hostname: 'tv.example.org', port: '', index: '' }, '192.168.1.5')).toBe('http://tv.example.org')
	})

	it('is nothing for an app with no web page', () => {
		expect(appUrl(noUi, '192.168.1.5')).toBeNull()
	})

	it('is nothing for an app whose only address is the box itself: that is the dashboard', () => {
		expect(appUrl({ ...noUi, hostname: '192.168.1.5' }, '192.168.1.5')).toBeNull()
	})
})

describe('the apps on the desktop', () => {
	const catalog = buildCatalog({ grid: [jellyfin, legacy, container, noUi], links: [wiki], getters: owner, lang: 'fr_fr', baseIp: '10.0.0.2' })
	const byRef = Object.fromEntries(catalog.map(app => [app.ref, app]))

	it('leaves out the apps the classic dashboard leaves out', () => {
		expect(byRef.old).toBeUndefined()
		expect(byRef.bare).toBeUndefined()
	})

	it('names an app in the account\'s language, then English, then by its name', () => {
		expect(byRef.jellyfin.title).toBe('Jellyfin FR')
		expect(buildCatalog({ grid: [jellyfin], links: [], getters: family, lang: 'de_de', baseIp: 'x' }).find(app => app.ref === 'jellyfin').title).toBe('Jellyfin')
		expect(byRef.worker.title).toBe('worker')
	})

	it('gives an app its address, kind and state', () => {
		expect(byRef.jellyfin).toMatchObject({ kind: 'app', status: 'running', url: 'http://10.0.0.2:8096/', icon: '/j.png' })
		expect(byRef.worker.url).toBeNull()
	})

	it('reads a link app saved in the old shape', () => {
		expect(byRef['link:wiki']).toMatchObject({ kind: 'link', title: 'wiki', url: 'https://wiki.example.org', status: 'running' })
	})

	it('holds the tools and is sorted by title', () => {
		expect(byRef['tool:files'].kind).toBe('tool')
		const titles = catalog.map(app => app.title)
		expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)))
	})
})

describe('loading the apps', () => {
	it('keeps the links and the tools when the app list cannot be read', async () => {
		const vm = {
			$openAPI: { appGrid: { getAppGrid: vi.fn(async () => { throw new Error('down') }) } },
			$api: { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [wiki] } })) } },
			$store: { getters: family },
			$i18n: { locale: 'en_us' },
			$baseIp: '10.0.0.2',
		}
		const { apps, complete } = await loadCatalog(vm)
		const refs = apps.map(app => app.ref)
		expect(refs).toContain('link:wiki')
		expect(refs).toContain('tool:files')
		expect(complete).toBe(false)
	})

	it('says it is complete when every read answered and the account\'s rights are confirmed', async () => {
		const vm = {
			$openAPI: { appGrid: { getAppGrid: vi.fn(async () => ({ data: { data: [jellyfin] } })) } },
			$api: { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [] } })) } },
			$store: { getters: family, state: { roleConfirmed: true } },
			$baseIp: '10.0.0.2',
		}
		expect((await loadCatalog(vm)).complete).toBe(true)
		vm.$store.state.roleConfirmed = false
		expect((await loadCatalog(vm)).complete).toBe(false)
	})

	it('shows a renamed link by its new name, and knows it by the one it had', () => {
		const [link] = buildCatalog({ grid: [], links: [{ name: 'nas', label: 'My NAS', hostname: 'http://nas' }], getters: family, lang: 'en_us', baseIp: 'b' }).filter(app => app.kind === 'link')
		expect(link).toMatchObject({ ref: 'link:nas', title: 'My NAS' })
	})

	it('opens a link only at an http or https address', () => {
		const bad = buildCatalog({ grid: [], links: [{ name: 'x', type: 'LinkApp', host: 'javascript:alert(1)' }, { name: 'y', type: 'LinkApp', host: 'https://ok.example' }], getters: family, lang: 'en_us', baseIp: 'b' })
		expect(bad.find(app => app.ref === 'link:x').url).toBeNull()
		expect(bad.find(app => app.ref === 'link:y').url).toBe('https://ok.example')
	})

	it('says what still exists, shown or not: hidden older apps, links and every tool', async () => {
		const vm = {
			$openAPI: { appGrid: { getAppGrid: vi.fn(async () => ({ data: { data: [jellyfin, container] } })) } },
			$api: { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [wiki] } })) } },
			$store: { getters: family, state: { roleConfirmed: true, existingAppsSwitch: false } },
			$baseIp: '10.0.0.2',
		}
		const { apps, present, met } = await loadCatalog(vm)
		expect(apps.map(app => app.ref)).not.toContain('bare')
		expect([...present]).toEqual(expect.arrayContaining(['jellyfin', 'bare', 'link:wiki', 'tool:terminal', 'tool:logs']))
		// one key per app, a container by its name only: the desktop's count does not hold it twice
		expect([...met].sort()).toEqual(['docker:Bare', 'jellyfin', 'link:wiki'])
	})

	it('offers Logs only where the box keeps logs, as the Classic card', async () => {
		const vm = {
			$openAPI: { appGrid: { getAppGrid: vi.fn(async () => ({ data: { data: [] } })) } },
			$api: { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [] } })) } },
			$store: { getters: family, state: { roleConfirmed: true } },
			$baseIp: '10.0.0.2',
		}
		const kept = new Map()
		vi.stubGlobal('localStorage', { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) })
		vm.$store.state.user = { username: 'anna' }
		const refs = async () => {
			const { apps, complete } = await loadCatalog(vm, 'anna')
			return { logs: apps.some(app => app.ref === 'tool:logs'), complete }
		}
		// no answer: Logs stays, and the list cannot drop it from the layout
		logsAnswer.status = 500
		expect(await refs()).toEqual({ logs: true, complete: false })
		// an older box (404): no Logs, a complete list, and the next first paint knows it too
		logsAnswer.status = 404
		expect(await refs()).toEqual({ logs: false, complete: true })
		expect(cachedCatalog(vm, 'anna').some(app => app.ref === 'tool:logs')).toBe(false)
		// asked once: the box's answer holds
		logsAnswer.status = 200
		expect((await refs()).logs).toBe(false)
		forgetLogsAnswer()
		expect(await refs()).toEqual({ logs: true, complete: true })
		vi.unstubAllGlobals()
	})

	it('keeps an account\'s last complete list for the next first paint', async () => {
		const kept = new Map()
		vi.stubGlobal('localStorage', { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) })
		const vm = {
			$openAPI: { appGrid: { getAppGrid: vi.fn(async () => ({ data: { data: [jellyfin] } })) } },
			$api: { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [] } })) } },
			$store: { getters: family, state: { roleConfirmed: true, user: { username: 'anna' } } },
			$baseIp: '10.0.0.2',
		}
		expect(cachedCatalog(vm, 'anna')).toEqual([])
		const reading = await loadCatalog(vm, 'anna')
		// kept only once the desktop takes this reading as the one it uses
		expect(cachedCatalog(vm, 'anna')).toEqual([])
		reading.keep()
		expect(cachedCatalog(vm, 'anna').map(app => app.ref)).toContain('jellyfin')
		expect(cachedCatalog(vm, 'bob')).toEqual([])
		vi.unstubAllGlobals()
	})

	it('keeps the reading asked last when two tabs of the account keep theirs', async () => {
		const kept = new Map()
		vi.stubGlobal('localStorage', { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) })
		const answers = []
		const vm = {
			$openAPI: { appGrid: { getAppGrid: vi.fn(() => new Promise((resolve) => {
				answers.push(resolve)
			})) } },
			$api: { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [] } })) } },
			$store: { getters: family, state: { roleConfirmed: true, user: { username: 'anna' } } },
			$baseIp: '10.0.0.2',
		}
		const older = loadCatalog(vm, 'anna')
		// another tab asks a moment later, after an app was removed, and keeps its answer first
		await new Promise(resolve => setTimeout(resolve, 5))
		const newer = loadCatalog(vm, 'anna')
		await vi.waitFor(() => expect(answers).toHaveLength(2))
		answers[1]({ data: { data: [] } })
		const second = await newer
		expect(second.complete).toBe(true)
		second.keep()
		answers[0]({ data: { data: [jellyfin] } })
		;(await older).keep()
		expect(cachedCatalog(vm, 'anna').map(app => app.ref)).not.toContain('jellyfin')
		vi.unstubAllGlobals()
	})

	it('is incomplete, and kept nowhere, when the account signs out while it is read', async () => {
		const { forgetDesktop } = await import('../forget')
		const kept = new Map()
		vi.stubGlobal('localStorage', { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: key => kept.delete(key), key: () => null, length: 0 })
		let answer
		const vm = {
			$openAPI: { appGrid: { getAppGrid: vi.fn(() => new Promise((resolve) => {
				answer = resolve
			})) } },
			$api: { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [] } })) } },
			$store: { getters: family, state: { roleConfirmed: true, user: { username: 'anna' } } },
			$baseIp: '10.0.0.2',
		}
		// signed out, rights withdrawn
		let reading = loadCatalog(vm, 'anna')
		vm.$store.state.roleConfirmed = false
		answer({ data: { data: [jellyfin] } })
		const first = await reading
		expect(first.complete).toBe(false)
		first.keep()
		expect(cachedCatalog(vm, 'anna')).toEqual([])
		// signed out and in again before the answer: the old reading writes nothing back
		vm.$store.state.roleConfirmed = true
		reading = loadCatalog(vm, 'anna')
		forgetDesktop()
		answer({ data: { data: [jellyfin] } })
		;(await reading).keep()
		expect(cachedCatalog(vm, 'anna')).toEqual([])
		vi.unstubAllGlobals()
	})

	it('never opens a script address hidden by tabs, line breaks or control characters', () => {
		const hosts = ['java\tscript:alert(1)', 'jav\nascript:alert(1)', '\u0001javascript:alert(1)', 'javascript\t:x', ' JaVaScRiPt:x', 'data:text/html,x']
		const apps = buildCatalog({ grid: [], links: hosts.map((host, i) => ({ name: `l${i}`, type: 'LinkApp', host })), getters: family, lang: 'en_us', baseIp: 'b' })
		expect(apps.filter(app => app.kind === 'link').map(app => app.url)).toEqual(hosts.map(() => null))
		const ok = buildCatalog({ grid: [], links: [{ name: 'p', type: 'LinkApp', host: '//10.0.0.2:5000' }], getters: family, lang: 'en_us', baseIp: 'b' })
		expect(ok.find(app => app.ref === 'link:p').url).toBe('//10.0.0.2:5000')
	})
})

describe('the older apps the Classic dashboard shows', () => {
	const v1 = { name: 'oldapp', title: { en_us: 'Old app' }, app_type: 'v1app', status: 'running', port: '81', hostname: '' }
	const loose = { name: 'portainer', title: { en_us: 'Portainer' }, app_type: 'container', status: 'running', port: '9000', hostname: '' }
	const getters = { canWrite: false, canReadModule: () => false }

	it('are on the desktop when its "existing apps" switch shows them, as on the Classic grid', () => {
		const refs = legacy => buildCatalog({ grid: [v1, loose], links: [], getters, lang: 'en_us', baseIp: 'box', legacy }).filter(app => app.kind !== 'tool').map(app => app.ref)
		expect(refs(true)).toEqual(['oldapp', 'portainer'])
		expect(refs(false)).toEqual([])
	})
})

describe('the optional services\' tools', () => {
	it('are listed where the service was found', () => {
		const refs = found => buildCatalog({ grid: [], links: [], getters: owner, lang: 'en_us', baseIp: '10.0.0.2', found }).map(app => app.ref)
		expect(refs({ security: true })).toContain('tool:security')
		expect(refs()).not.toContain('tool:security')
	})
})
