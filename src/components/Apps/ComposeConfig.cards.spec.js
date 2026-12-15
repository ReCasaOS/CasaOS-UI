// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import ComposeConfig from './ComposeConfig.vue'

vi.mock('@/service/appInfo', () => ({ default: { supports: vi.fn().mockResolvedValue(false) } }))

const { card, cardSummary, checkStep, counted, fileGpuPath, showPorts, memoryText, sectionIn, pick, onSectionKey, discard, outputConfigDataCommands, tabIn, visible, panelOf, showService } = ComposeConfig.methods

// the form as the methods see it: no section picked by hand yet
function form(over = {}) {
	const context = {
		sections: {},
		showAll: false,
		$nextTick: run => run(),
		scrollToSection: vi.fn(),
		labelsSupported: false,
		totalMemory: 8192,
		baseUrl: 'box.lan',
		firstAppName: 'web',
		configData: { 'x-casaos': { title: { en_us: 'Demo' }, scheme: 'http', port_map: '8080', index: '/' } },
		// the key with its values put in, as the English file answers it
		$t: (key, values = {}) => key.replace(/\{(\w+)\}/g, (_, name) => values[name]),
		cardName: id => id,
		cardSummary: () => '',
		labelProblemsOf: () => [],
		newerVersions: () => [],
		counted,
		showPorts,
		memoryText,
		fileGpuPath,
		...over,
	}
	context.sectionIn = key => sectionIn.call(context, key)
	context.pick = (key, id) => pick.call(context, key, id)
	context.tabIn = key => tabIn.call(context, key)
	context.showService = key => showService.call(context, key)
	return context
}

const service = (over = {}) => ({ image: 'nginx:1.27', network_mode: 'bridge', ports: [], volumes: [], environment: [], devices: [], command: [], cap_add: [], deploy: { resources: { limits: {} } }, ...over })

describe('the sections of the settings form', () => {
	it('shows the Image section first, and the one picked after that', () => {
		const context = form()
		expect(sectionIn.call(context, 'web')).toBe('image')
		pick.call(context, 'web', 'resources')
		expect(sectionIn.call(context, 'web')).toBe('resources')
		// each service has its own
		expect(sectionIn.call(context, 'db')).toBe('image')
		// a service may be named as a key every object has
		expect(sectionIn.call(context, 'constructor')).toBe('image')
	})

	it('moves between the entries of the list with the arrows, both ways round, Home and End, "Show all" first', () => {
		const context = form()
		const press = (key, index) => {
			const event = { key, preventDefault: vi.fn() }
			onSectionKey.call(context, event, 'web', index)
			return event
		}
		expect(press('ArrowDown', 1).preventDefault).toHaveBeenCalled()
		expect(context.sections.web).toBe('general')
		press('ArrowUp', 1)
		expect(context.showAll).toBe(true)
		press('ArrowUp', 0)
		expect(context.sections.web).toBe('container')
		expect(context.showAll).toBe(false)
		// the row of pills on a phone goes left and right
		press('ArrowRight', 8)
		expect(context.showAll).toBe(true)
		press('ArrowRight', 0)
		expect(context.sections.web).toBe('image')
		press('End', 0)
		expect(context.sections.web).toBe('container')
		press('Home', 5)
		expect(context.showAll).toBe(true)
		// any other key is left to the page
		expect(press('Tab', 0).preventDefault).not.toHaveBeenCalled()
		expect(context.showAll).toBe(true)
	})

	it('colours the section that holds a refused field, a port of the Network section included, and says how many', () => {
		const network = card.call(form(), 'web', 'network', service(), { 'host-0': 'in use', 'container-0': 'in use' })
		expect(network.tone).toBe('is-bad')
		expect(network.chip).toEqual({ text: '2 fields to correct', tone: 'is-bad' })
		const container = card.call(form(), 'web', 'container', service(), { Name: 'not a name' })
		expect(container.tone).toBe('is-bad')
		expect(container.chip).toEqual({ text: '1 field to correct', tone: 'is-bad' })
		const volumes = card.call(form(), 'web', 'volumes', service(), { Name: 'not a name' })
		expect(volumes.tone).toBe('')
		expect(volumes.chip).toBeNull()
	})

	it('counts a label that is refused among the fields to correct', () => {
		const context = form({ labelsSupported: true, labelProblemsOf: () => [{ text: 'twice' }] })
		expect(card.call(context, 'web', 'environment', service({ labels: [{ container: 'a', host: 'b' }] }), {}).chip.text).toBe('1 field to correct')
	})

	it('says on the Image section how many newer versions the box found, and what is wrong first', () => {
		const context = form({ newerVersions: () => [{ tag: '1.28' }, { tag: '2.0' }] })
		expect(card.call(context, 'web', 'image', service(), {}).chip).toEqual({ text: '2 newer versions', tone: 'is-info' })
		expect(card.call(context, 'web', 'image', service(), { Image1: 'required' }).chip.tone).toBe('is-bad')
		expect(card.call(context, 'web', 'network', service(), {}).chip).toBeNull()
		expect(card.call(form({ newerVersions: () => [{ tag: '1.28' }] }), 'web', 'image', service(), {}).chip.text).toBe('1 newer version')
	})

	it('shows the first section a failed check points at, unless the one in view holds a refused field too', async () => {
		const checked = async (errors, inView) => {
			const context = form({
				configData: { services: { web: service() } },
				$refs: { webvalida: [{ validate: async () => ({ valid: false, errors }) }] },
			})
			if (inView)
				context.sections.web = inView
			expect(await checkStep.call(context)).toEqual([false])
			return sectionIn.call(context, 'web')
		}
		// Network comes before Container in the list
		expect(await checked({ 'Name': 'not a name', 'host-0': 'in use' })).toBe('network')
		expect(await checked({ Name: 'not a name' }, 'volumes')).toBe('container')
		expect(await checked({ 'Name': 'not a name', 'host-0': 'in use' }, 'container')).toBe('container')
	})

	it('goes to the tab of the service that holds the refused field, unless the tab in view holds one too', async () => {
		const answer = errors => [{ validate: async () => ({ valid: Object.keys(errors).length === 0, errors }) }]
		const checked = async (refs, tabInView) => {
			const context = form({ shown: '', tabInView, configData: { services: { web: service(), db: service() } }, $refs: refs })
			await checkStep.call(context)
			return context.shown
		}
		expect(await checked({ webvalida: answer({}), dbvalida: answer({ Name: 'not a name' }) }, 'web')).toBe('db')
		// the tab in view has its own field to correct: it stays
		expect(await checked({ webvalida: answer({ Image1: 'required' }), dbvalida: answer({ Name: 'not a name' }) }, 'web')).toBe('')
		expect(await checked({ webvalida: answer({}), dbvalida: answer({}) }, 'web')).toBe('')
	})

	it('shows the chosen tab while its service exists, else the first one', () => {
		const inView = (shown, services) => ComposeConfig.computed.tabInView.call({ shown, firstAppName: 'web', configData: { services } })
		expect(inView('', { web: {}, db: {} })).toBe('web')
		expect(inView('db', { web: {}, db: {} })).toBe('db')
		// the file was read again with other services: a name that is gone, or that every object answers to
		expect(inView('db', { web: {} })).toBe('web')
		expect(inView('constructor', { web: {} })).toBe('web')
		expect(inView('db', undefined)).toBe('web')
	})

	it('says Privileged in the list, whatever section is in view', () => {
		const made = card.call(form({ cardSummary }), 'web', 'resources', service({ privileged: true }), {})
		expect(made.tone).toBe('is-warn')
		expect(made.summary).toContain('Privileged')
	})

	it('shows the Network section of every service when the box refuses a port', () => {
		const handler = ComposeConfig.watch['errInfo.ports_in_use'].handler
		const context = { sections: { web: 'resources' }, configData: { services: { web: {}, db: {} } } }
		handler.call(context, { tcp: [], udp: [] })
		expect(context.sections).toEqual({ web: 'resources' })
		handler.call(context, { tcp: ['8080'], udp: [] })
		expect(context.sections).toEqual({ web: 'network', db: 'network' })
		// the shape the API declares
		const upper = { sections: {}, configData: { services: { web: {} } } }
		handler.call(upper, { TCP: [], UDP: ['53'] })
		expect(upper.sections).toEqual({ web: 'network' })
	})

	it('reads the memory limit out, empty for the whole memory of the box', () => {
		const context = form()
		const read = memory => memoryText.call(context, service({ deploy: { resources: { limits: { memory } } } }))
		expect(read('2048')).toBe('2 GB')
		expect(read(512)).toBe('512 MB')
		expect(read('768M')).toBe('768 MB')
		expect(read(8192)).toBe('')
		expect(read(undefined)).toBe('')
	})
})

describe('every section of the settings form on one page', () => {
	const KEY = 'casaos-settings-show-all'
	const SECTIONS = ['image', 'general', 'network', 'volumes', 'environment', 'devices', 'resources', 'container']
	const answer = errors => [{ validate: async () => ({ valid: Object.keys(errors).length === 0, errors }) }]
	afterEach(() => localStorage.clear())

	it('shows every section in "Show all", and only the one picked otherwise', () => {
		const context = form()
		const inView = () => SECTIONS.filter(id => visible.call(context, 'web', id))
		expect(inView()).toEqual(['image'])
		pick.call(context, 'web', 'all')
		expect(inView()).toEqual(SECTIONS)
		expect(tabIn.call(context, 'web')).toBe('all')
		// one choice for the dialog: the tab of every service has it
		expect(tabIn.call(context, 'db')).toBe('all')
	})

	it('goes back to one section at a time when one is picked', () => {
		const context = form()
		pick.call(context, 'web', 'all')
		pick.call(context, 'web', 'volumes')
		expect(context.showAll).toBe(false)
		expect(tabIn.call(context, 'web')).toBe('volumes')
		expect(SECTIONS.filter(id => visible.call(context, 'web', id))).toEqual(['volumes'])
	})

	it('makes a tab panel of each section, or of all of them together, never of both', () => {
		const context = form()
		expect(panelOf.call(context, 'web', 'volumes')).toEqual({ 'role': 'tabpanel', 'aria-labelledby': 'cc-tab-web-volumes' })
		expect(panelOf.call(context, 'web', 'all')).toEqual({})
		context.showAll = true
		expect(panelOf.call(context, 'web', 'volumes')).toEqual({})
		expect(panelOf.call(context, 'web', 'all')).toEqual({ 'role': 'tabpanel', 'aria-labelledby': 'cc-tab-web-all' })
	})

	it('keeps the choice for this browser and reads it back, one section at a time without one', () => {
		expect(ComposeConfig.data().showAll).toBe(false)
		const context = form()
		pick.call(context, 'web', 'all')
		expect(localStorage.getItem(KEY)).toBe('true')
		expect(ComposeConfig.data().showAll).toBe(true)
		pick.call(context, 'web', 'network')
		expect(ComposeConfig.data().showAll).toBe(false)
	})

	it('works where the browser refuses to read or write its storage', () => {
		const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('denied')
		})
		const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('denied')
		})
		try {
			expect(ComposeConfig.data().showAll).toBe(false)
			const context = form()
			pick.call(context, 'web', 'all')
			expect(context.showAll).toBe(true)
		} finally {
			get.mockRestore()
			set.mockRestore()
		}
	})

	it('scrolls to the first section a failed check points at, and stays on "Show all"', async () => {
		const context = form({
			showAll: true,
			shown: '',
			tabInView: 'web',
			configData: { services: { web: service() } },
			$refs: { webvalida: answer({ 'Name': 'not a name', 'host-0': 'in use' }) },
		})
		await checkStep.call(context)
		expect(context.scrollToSection).toHaveBeenCalledWith('web', 'network')
		expect(context.showAll).toBe(true)
		expect(localStorage.getItem(KEY)).toBeNull()
	})

	it('goes to the tab of the service to correct and scrolls there', async () => {
		const context = form({
			showAll: true,
			shown: '',
			tabInView: 'web',
			configData: { services: { web: service(), db: service() } },
			$refs: { webvalida: answer({}), dbvalida: answer({ Name: 'not a name' }) },
		})
		await checkStep.call(context)
		expect(context.shown).toBe('db')
		// the window's Terminal & Logs and the stable tag follow the service on screen
		expect(context.current_service).toBe('db')
		expect(context.scrollToSection).toHaveBeenCalledExactlyOnceWith('db', 'container')
	})

	it('scrolls nowhere when nothing is refused, or with one section at a time', async () => {
		const checked = async (showAll, errors) => {
			const context = form({ showAll, shown: '', tabInView: 'web', configData: { services: { web: service() } }, $refs: { webvalida: answer(errors) } })
			await checkStep.call(context)
			return context.scrollToSection
		}
		expect(await checked(true, {})).not.toHaveBeenCalled()
		expect(await checked(false, { Name: 'not a name' })).not.toHaveBeenCalled()
	})

	it('scrolls to Network when the box refuses a port', () => {
		const context = form({ showAll: true, tabInView: 'web', configData: { services: { web: {} } } })
		ComposeConfig.watch['errInfo.ports_in_use'].handler.call(context, { tcp: ['8080'], udp: [] })
		expect(context.scrollToSection).toHaveBeenCalledWith('web', 'network')
		expect(context.showAll).toBe(true)
	})

	it('goes to the tab of a service that publishes the refused port, unless the one in view does', () => {
		const port = (published, protocol = 'tcp') => ({ published, protocol, target: 80 })
		const refused = (val, services, showAll = true) => {
			const context = form({ showAll, shown: '', tabInView: 'web', configData: { services } })
			ComposeConfig.watch['errInfo.ports_in_use'].handler.call(context, val)
			return context
		}
		const services = { web: { ports: [port('8080'), port('53')] }, db: { ports: [port('5432'), port('53', 'udp')] } }
		const other = refused({ tcp: ['5432'], udp: [] }, services)
		expect(other.shown).toBe('db')
		expect(other.current_service).toBe('db')
		expect(other.scrollToSection).toHaveBeenCalledExactlyOnceWith('db', 'network')
		// the same number on the other protocol is another port
		expect(refused({ TCP: [], UDP: ['53'] }, services).shown).toBe('db')
		expect(refused({ tcp: ['8080', '5432'] }, services).shown).toBe('')
		// no service publishes it: the tab stays
		expect(refused({ tcp: ['9'] }, services).shown).toBe('')
		// the same with one section at a time
		expect(refused({ tcp: ['5432'] }, services, false).shown).toBe('db')
	})
})

describe('the save bar of the settings form', () => {
	it('leaves the name of a store app as it is when its field is only gone through', () => {
		const { setTitle } = ComposeConfig.methods
		const context = { configData: { 'x-casaos': { title: { en_us: 'Demo' } } } }
		setTitle.call(context, 'Demo')
		expect(context.configData['x-casaos'].title).toEqual({ en_us: 'Demo' })
		setTitle.call(context, 'My demo')
		expect(context.configData['x-casaos'].title).toEqual({ en_us: 'Demo', custom: 'My demo' })
	})

	const file = 'services:\n  web:\n    image: nginx:1.27\n'
	// the form writes its file, as the deep watcher does after each change
	const writer = () => {
		const said = []
		const context = { baseline: null, dockerComposeCommands: file, $emit: (event, value) => said.push([event, value]) }
		const write = data => outputConfigDataCommands.call(context, data)
		return { context, said, write }
	}
	const data = image => ({ services: { web: { ...service({ image }), deploy: { resources: { limits: { memory: 4096 } } } } } })

	it('has no changes for the file as it was read, and has some once a field differs, until it is back', () => {
		const { said, write } = writer()
		write(data('nginx:1.27'))
		write(data('nginx:1.28'))
		write(data('nginx:1.27'))
		expect(said.filter(([event]) => event === 'dirty').map(([, value]) => value)).toEqual([false, true, false])
		// the file goes last: the parent keeps the latest one
		expect(said.at(-1)[0]).toBe('updateDockerComposeCommands')
	})

	it('discards by reading the file again from the defaults of the form', () => {
		const parseComposeYaml = vi.fn()
		const context = {
			dockerComposeCommands: file,
			configData: { 'x-casaos': { hostname: 'typed.example' } },
			parseComposeYaml,
			$options: ComposeConfig,
		}
		discard.call(context)
		expect(parseComposeYaml).toHaveBeenCalledWith(file)
		// the person stays on the tab of the service they were on
		const second = {
			dockerComposeCommands: file,
			current_service: 'db',
			configData: {},
			$options: ComposeConfig,
			parseComposeYaml() {
				this.configData.services = { web: {}, db: {} }
				this.current_service = 'web'
			},
		}
		discard.call(second)
		expect(second.current_service).toBe('db')
		// what the person typed in a field the file does not have is gone too
		expect(context.configData['x-casaos'].hostname).toBe('')
		// an app being installed has no file to go back to
		const none = { dockerComposeCommands: null, parseComposeYaml: vi.fn() }
		discard.call(none)
		expect(none.parseComposeYaml).not.toHaveBeenCalled()
	})
})

describe('the network of a service', () => {
	const { networkOf, listsNetwork, parseComposeYaml, parseComposeItem, makeArray, volumeAutoCheck, patchNetworkValue } = ComposeConfig.methods
	const file = `name: jackett
services:
  app:
    image: linuxserver/jackett:latest
    networks:
      - default
      - proxy
  db:
    image: postgres:16
`
	// the networks as the box gives them, through the list the field really shows
	const box = () => ({
		appendNetworks: ComposeConfig.computed.appendNetworks.call({
			firstAppName: 'app',
			networks: [{ driver: 'bridge', networks: [{ name: 'bridge' }, { name: 'jackett_default' }] }, { driver: 'host', networks: [{ name: 'host' }] }],
		}),
	})
	async function read() {
		const context = { makeArray, volumeAutoCheck, parseComposeItem, volumes: {}, totalMemory: 4096, current_service: '', configData: { 'name': '', 'services': {}, 'x-casaos': { title: { custom: '' } } } }
		await parseComposeYaml.call(context, file)
		return context
	}

	it('is the mode, else the first network the file names', () => {
		expect(networkOf({ network_mode: 'host' })).toBe('host')
		expect(networkOf({ networks: ['default'] })).toBe('default')
		expect(networkOf({})).toBeUndefined()
	})

	it('is remembered as the file is read, and the box does not list a network the file names itself', async () => {
		const context = await read()
		expect(context.ownNetworks).toEqual({
			app: { name: 'default', asMode: false, networks: ['default', 'proxy'] },
			db: { name: 'bridge', asMode: true, networks: undefined },
		})
		expect(listsNetwork.call(box(), context.ownNetworks.app.name)).toBe(false)
		expect(listsNetwork.call(box(), context.ownNetworks.db.name)).toBe(true)
		// the list has an entry named after the first service, and the Docker names
		expect(listsNetwork.call(box(), 'app')).toBe(true)
		expect(listsNetwork.call(box(), 'jackett_default')).toBe(true)
	})

	it('goes back to the network of the file as the file has it, after another one was picked', async () => {
		const context = await read()
		const service = context.configData.services.app
		patchNetworkValue.call(context, 'bridge', service, 'app')
		expect(networkOf(service)).toBe('bridge')
		// still known: the way back is in the list
		expect(context.ownNetworks.app.name).toBe('default')
		patchNetworkValue.call(context, 'default', service, 'app')
		expect(service.networks).toEqual(['default', 'proxy'])
		expect(service.network_mode).toBeUndefined()
		// no definition written for it at the top of the file: it would rename the network
		expect(context.configData.networks).toBeUndefined()
	})

	it('still writes the definition of a network of the box that is picked', async () => {
		const context = await read()
		patchNetworkValue.call(context, 'jackett_default', context.configData.services.db, 'db')
		expect(context.configData.services.db.networks).toEqual(['jackett_default'])
		expect(context.configData.networks).toEqual({ jackett_default: { name: 'jackett_default' } })
	})
})

describe('what a section says of itself', () => {
	const said = (id, fields, context = form()) => cardSummary.call(context, id, 'web', service(fields))

	it('counts the variables and the commands and never shows what they hold', () => {
		const line = said('environment', { environment: [{ container: 'DB_PASSWORD', host: 's3cret' }, { container: 'TZ', host: 'Europe/Paris' }] })
		expect(line).toBe('2 variables')
		// the rows of a command are its words: it is one command
		expect(said('devices', { command: ['redis-server', '--requirepass', 's3cret'], devices: [{ host: '/dev/dri', container: '/dev/dri' }] })).toBe('1 device (container) · 1 command')
		expect(said('devices', {})).toBe('no device (container) · no command')
		expect(said('devices', { command: 'redis-server --requirepass s3cret' })).toBe('no device (container) · 1 command')
	})

	it('counts the labels only on a box that reads them', () => {
		const labels = { environment: [{ container: 'TZ', host: 'UTC' }], labels: [] }
		expect(said('environment', labels)).toBe('1 variable')
		expect(said('environment', labels, form({ labelsSupported: true }))).toBe('1 variable · no label')
	})

	it('shows the network with how many ports it publishes, the folders, the address', () => {
		expect(said('network', { ports: [{ published: '8080', target: 80 }, { published: '8443', target: 443 }] })).toBe('bridge · 2 ports')
		expect(said('network', {})).toBe('bridge · no port')
		// a network without ports of its own says nothing of them
		expect(said('network', { network_mode: 'host' })).toBe('host')
		expect(said('volumes', { volumes: [{ source: '/DATA/AppData/demo', target: '/config' }] })).toBe('1 volume')
		expect(said('volumes', {})).toBe('no volume')
		expect(said('general', {})).toBe('Demo · http://box.lan:8080/')
	})

	it('says the limits, "no limit" for what was left as it comes, and survives a file that lacks a part', () => {
		expect(said('resources', { deploy: { resources: { limits: { memory: '8192M' } } }, cpu_shares: 90 })).toBe('Memory no limit · CPU no limit · shares: High')
		expect(said('resources', { deploy: { resources: { limits: { memory: '2048M', cpus: '1.5' } } }, cpu_shares: 10 })).toBe('Memory 2 GB · CPU 1.5 · shares: Low')
		expect(said('resources', { deploy: { resources: { limits: { memory: 512 } } } })).toBe('Memory 512 MB · CPU no limit')
		// a limit that is not a whole number of megabytes reads as one
		expect(said('resources', { deploy: { resources: { limits: { memory: 953.674 } } } })).toBe('Memory 954 MB · CPU no limit')
		expect(said('resources', { deploy: undefined })).toBe('Memory no limit · CPU no limit')
		expect(said('container', { cap_add: 'NET_ADMIN', restart: 'always', container_name: 'demo' })).toBe('Restart: always · 1 capability · demo')
		expect(said('container', {})).toBe('no capability')
		expect(said('general', {}, form({ configData: {} }))).toBe('-')
	})
})
