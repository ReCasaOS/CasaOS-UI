// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import ComposeConfig from './ComposeConfig.vue'

vi.mock('@/service/appInfo', () => ({ default: { supports: vi.fn().mockResolvedValue(false) } }))

const { card, cardSummary, checkStep, counted, showPorts } = ComposeConfig.methods

// the form as the methods see it: nothing folded or opened by hand yet
function form(over = {}) {
	return {
		folds: {},
		narrow: false,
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
		...over,
	}
}

const service = (over = {}) => ({ image: 'nginx:1.27', network_mode: 'bridge', ports: [], volumes: [], environment: [], devices: [], command: [], cap_add: [], deploy: { resources: { limits: {} } }, ...over })

describe('the cards of the settings form', () => {
	it('starts with the essential cards open and the rest folded; on a phone with the first one only', () => {
		const open = context => ['image', 'general', 'network', 'volumes', 'environment', 'devices', 'resources', 'container'].filter(id => card.call(context, 'web', id, service(), {}).open)
		expect(open(form())).toEqual(['image', 'general', 'network', 'volumes', 'environment'])
		expect(open(form({ narrow: true }))).toEqual(['image'])
	})

	it('colours the card that holds a refused field, a port of the Network card included, and says how many', () => {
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

	it('says on the Image card how many newer versions the box found, and what is wrong first', () => {
		const context = form({ newerVersions: () => [{ tag: '1.28' }, { tag: '2.0' }] })
		expect(card.call(context, 'web', 'image', service(), {}).chip).toEqual({ text: '2 newer versions', tone: 'is-info' })
		expect(card.call(context, 'web', 'image', service(), { Image1: 'required' }).chip.tone).toBe('is-bad')
		expect(card.call(context, 'web', 'network', service(), {}).chip).toBeNull()
		expect(card.call(form({ newerVersions: () => [{ tag: '1.28' }] }), 'web', 'image', service(), {}).chip.text).toBe('1 newer version')
	})

	it('opens the cards a failed check points at, and leaves them open once the field is right', async () => {
		const scrollIntoView = vi.fn()
		const hidden = vi.fn()
		const context = form({
			narrow: true,
			configData: { services: { web: service() } },
			$refs: { webvalida: [{ validate: async () => ({ valid: false, errors: { 'host-0': 'in use', 'Name': 'not a name' } }) }] },
			$nextTick: run => run(),
			// the first refused card is on the tab of another service, which is not shown
			$el: { querySelectorAll: selector => (selector === '.fold-card.is-flagged' ? [{ offsetParent: null, scrollIntoView: hidden }, { offsetParent: {}, scrollIntoView }] : []) },
		})
		expect(await checkStep.call(context)).toEqual([false])
		// the screen follows the card that opened, the one in view
		expect(scrollIntoView).toHaveBeenCalled()
		expect(hidden).not.toHaveBeenCalled()
		expect(card.call(context, 'web', 'network', service(), {}).open).toBe(true)
		expect(card.call(context, 'web', 'container', service(), {}).open).toBe(true)
		expect(card.call(context, 'web', 'volumes', service(), {}).open).toBe(false)
	})

	it('goes to the tab of the service that holds the refused field, unless the tab in view holds one too', async () => {
		const answer = errors => [{ validate: async () => ({ valid: Object.keys(errors).length === 0, errors }) }]
		const checked = async (refs, tabInView) => {
			const context = form({ shown: '', tabInView, configData: { services: { web: service(), db: service() } }, $refs: refs, $nextTick: run => run(), $el: { querySelectorAll: () => [] } })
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

	it('keeps a card as the person left it', () => {
		const context = form({ folds: { 'web/image': false, 'web/resources': true } })
		expect(card.call(context, 'web', 'image', service(), {}).open).toBe(false)
		expect(card.call(context, 'web', 'resources', service(), {}).open).toBe(true)
	})

	it('says Privileged on the folded Resources card', () => {
		const made = card.call(form({ cardSummary }), 'web', 'resources', service({ privileged: true }), {})
		expect(made.tone).toBe('is-warn')
		expect(made.summary).toContain('Privileged')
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

describe('what a card says of itself', () => {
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
