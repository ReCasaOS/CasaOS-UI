// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import ComposeConfig from './ComposeConfig.vue'

const { parseComposeItem, outputConfigDataCommands, makeArray, volumeAutoCheck, parseComposeYaml } = ComposeConfig.methods

const composeYaml = `name: jellyfin
services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    ports:
      - "8096:8096"
      - "8920:8920"
    cpu_shares: 90
    deploy:
      resources:
        limits:
          memory: 2048M
          cpus: '2'
`

// The editor round trip: YAML in, parseComposeItem to the form model, the form
// model back out through outputConfigDataCommands, YAML out.
function editorModel(yamlText = composeYaml) {
	const parseContext = {
		makeArray,
		volumeAutoCheck,
		volumes: {},
		totalMemory: 4096,
		configData: { 'x-casaos': { title: { en_us: 'jellyfin' } } },
	}
	const source = YAML.parse(yamlText)
	const services = {}
	for (const key of Object.keys(source.services))
		services[key] = parseComposeItem.call(parseContext, source.services[key])
	return { name: source.name, services }
}

function emitYaml(configData, yamlText = composeYaml) {
	let emitted = ''
	outputConfigDataCommands.call(
		{ dockerComposeCommands: yamlText, $emit: (_event, value) => (emitted = value) },
		configData,
	)
	return YAML.parse(emitted)
}

function limits(configData, yamlText) {
	return emitYaml(configData, yamlText).services.jellyfin.deploy.resources.limits
}

describe('composeConfig cpu limit', () => {
	it('keeps an existing cpus limit through a round trip', () => {
		const model = editorModel()
		expect(model.services.jellyfin.deploy.resources.limits.cpus).toBe('2')
		expect(limits(model)).toMatchObject({ cpus: '2', memory: '2048M' })
	})

	it('writes a limit the user typed', () => {
		const model = editorModel()
		model.services.jellyfin.deploy.resources.limits.cpus = '1.5'
		expect(limits(model).cpus).toBe('1.5')
	})

	it('removes the limit when the field is cleared', () => {
		const model = editorModel()
		model.services.jellyfin.deploy.resources.limits.cpus = ''
		expect(limits(model)).not.toHaveProperty('cpus')
		expect(limits(model).memory).toBe('2048M')
	})

	it.each(['0', '-2', 'two', ' '])('treats %s as no limit', (value) => {
		const model = editorModel()
		model.services.jellyfin.deploy.resources.limits.cpus = value
		expect(limits(model)).not.toHaveProperty('cpus')
	})

	it('leaves the cpu shares weight alone', () => {
		const model = editorModel()
		expect(emitYaml(model).services.jellyfin.cpu_shares).toBe(90)
	})

	// merge() merges arrays by index, so the output path blanks the source arrays
	// first. A removed port must not come back from the file being edited.
	it('does not resurrect a removed port', () => {
		const model = editorModel()
		model.services.jellyfin.ports.pop()
		expect(emitYaml(model).services.jellyfin.ports).toHaveLength(1)
	})
})

// App Name is a required field, and a stack somebody wrote by hand carries no
// `x-casaos` for it to be filled from -- so its settings could not be saved at all
// until a name was invented, and renaming one started from an empty box rather than
// from the name the dashboard was already showing on the card.
describe('the app name of a hand-written stack', () => {
	const handWritten = `name: gluetun-stack
services:
  gluetun:
    image: qmcgaw/gluetun:latest
  qbittorrent:
    image: lscr.io/linuxserver/qbittorrent:latest
`

	function load(yamlText) {
		const context = {
			makeArray,
			volumeAutoCheck,
			parseComposeItem,
			volumes: {},
			totalMemory: 4096,
			current_service: '',
			configData: { 'name': '', 'services': {}, 'x-casaos': { title: { custom: '' } } },
		}
		parseComposeYaml.call(context, yamlText)
		return context.configData
	}

	it('takes what a service shares through an anchor', () => {
		const configData = load(`name: vecto
x-php: &php
  image: vecto-php:latest
  environment:
    DB_HOST: db
services:
  app:
    <<: *php
  queue:
    <<: *php
    command: php artisan queue:work
`)
		expect(configData.services.app.image).toBe('vecto-php:latest')
		expect(configData.services.queue.image).toBe('vecto-php:latest')
		expect(configData.services.queue.environment.map(e => e.container)).toEqual(['DB_HOST'])
	})

	it('falls back to the compose project name', () => {
		const configData = load(handWritten)
		expect(configData['x-casaos'].title.custom).toBe('gluetun-stack')
	})

	it('leaves a declared name alone', () => {
		const configData = load(`name: jellyfin
services:
  jellyfin:
    image: jellyfin/jellyfin:latest
x-casaos:
  title:
    en_us: Jellyfin Media Server
`)
		expect(configData['x-casaos'].title.custom).toBe('')
		expect(configData['x-casaos'].title.en_us).toBe('Jellyfin Media Server')
	})
})

// A stack somebody started by hand can build a service from its Dockerfile. That service
// may name no image, and the form must neither invent one nor drop the build on the way out.
const builtYaml = `name: jarvis
services:
  jarvis:
    build: .
    env_file: .env
  redis:
    image: redis:7
`

describe('composeConfig service built from a Dockerfile', () => {
	it('keeps the build section in the form model', () => {
		const model = editorModel(builtYaml)
		expect(model.services.jarvis.build).toBe('.')
		expect(model.services.jarvis.image).toBeUndefined()
	})

	it('writes the build back, and no image for it', () => {
		const out = emitYaml(editorModel(builtYaml), builtYaml)
		expect(out.services.jarvis.build).toBe('.')
		expect(out.services.jarvis).not.toHaveProperty('image')
		expect(out.services.redis.image).toBe('redis:7')
		expect(out.services.redis).not.toHaveProperty('build')
	})
})

// A Plex service asks for hardware transcoding: devices and environment come in every
// shape the compose spec allows, and none of them may stop the editor from opening.
describe('composeConfig service with non-string devices and environment', () => {
	const plexYaml = body => `name: plex
services:
  plex:
    image: plexinc/pms-docker:latest
${body}`

	it.each([
		['a host:container string', '/dev/dri:/dev/dri', { host: '/dev/dri', container: '/dev/dri' }],
		['a path without colon', '/dev/dri', { host: '/dev/dri', container: '/dev/dri' }],
		['a string with permissions', '/dev/dri:/dev/dri:rwm', { host: '/dev/dri', container: '/dev/dri', permissions: 'rwm' }],
	])('reads %s as a device', (_label, device, expected) => {
		const model = editorModel(plexYaml(`    devices:\n      - ${device}\n`))
		expect(model.services.plex.devices).toEqual([expected])
	})

	it('reads an object device and a number device', () => {
		const model = editorModel(plexYaml(`    devices:
      - source: /dev/dri
        target: /dev/dri
      - path_on_host: /dev/a
        path_in_container: /dev/b
      - 12
`))
		expect(model.services.plex.devices).toEqual([
			{ host: '/dev/dri', container: '/dev/dri' },
			{ host: '/dev/a', container: '/dev/b' },
			{ host: '12', container: '12' },
		])
	})

	it('keeps non-default device permissions through a round trip, and writes rwm short', () => {
		const text = plexYaml(`    devices:
      - /dev/dri:/dev/dri:r
      - /dev/a:/dev/a:rwm
      - /dev/snd
`)
		expect(emitYaml(editorModel(text), text).services.plex.devices).toEqual(['/dev/dri:/dev/dri:r', '/dev/a:/dev/a', '/dev/snd:/dev/snd'])
	})

	// What the compose library stores: the normalised form, every list in long syntax.
	const storedPlex = `name: plex
services:
  plex:
    image: lscr.io/linuxserver/plex:latest
    network_mode: host
    cpu_shares: 90
    command: []
    environment:
      PUID: "1000"
      TZ: Europe/Paris
    devices:
      - source: /dev/dri
        target: /dev/dri
        permissions: rwm
      - source: /dev/snd
        target: /dev/snd
        permissions: r
    ports:
      - mode: ingress
        target: 32400
        published: "32400"
        protocol: tcp
    volumes:
      - type: bind
        source: /DATA/AppData/plex/config
        target: /config
    deploy:
      resources:
        limits:
          memory: "16773021696"
x-casaos:
  title:
    en_us: Plex
`

	it('opens the stored plex service and saves it without loss', () => {
		const model = editorModel(storedPlex)
		expect(model.services.plex.devices).toEqual([
			{ host: '/dev/dri', container: '/dev/dri', permissions: 'rwm' },
			{ host: '/dev/snd', container: '/dev/snd', permissions: 'r' },
		])
		const out = emitYaml(model, storedPlex).services.plex
		expect(out.devices).toEqual(['/dev/dri:/dev/dri', '/dev/snd:/dev/snd:r'])
		expect(out.environment).toEqual(['PUID=1000', 'TZ=Europe/Paris'])
		expect(out.network_mode).toBe('host')
		expect(out.ports).toHaveLength(1)
		expect(out.ports[0]).toMatchObject({ target: 32400, published: '32400', protocol: 'tcp' })
		expect(out.volumes).toHaveLength(1)
		expect(out.volumes[0]).toMatchObject({ type: 'bind', source: '/DATA/AppData/plex/config', target: '/config' })
	})

	it('reads an environment list of strings, bare keys and numbers', () => {
		const model = editorModel(plexYaml('    environment:\n      - TZ=Europe/Paris\n      - PLEX_CLAIM\n      - 42\n      - "A=b=c"\n'))
		expect(model.services.plex.environment).toEqual([
			{ container: 'TZ', host: 'Europe/Paris' },
			{ container: 'PLEX_CLAIM', host: '' },
			{ container: '42', host: '' },
			{ container: 'A', host: 'b=c' },
		])
	})

	it('reads an environment map of numbers, booleans, null and objects', () => {
		const model = editorModel(plexYaml('    environment:\n      PLEX_UID: 1000\n      ADVERTISE_IP: null\n      X: true\n      O:\n        a: 1\n      Q: "\\"quoted\\""\n'))
		expect(model.services.plex.environment).toEqual([
			{ container: 'PLEX_UID', host: '1000' },
			{ container: 'ADVERTISE_IP', host: '' },
			{ container: 'X', host: 'true' },
			{ container: 'O', host: '{a:1}' },
			{ container: 'Q', host: 'quoted' },
		])
	})

	it('never writes the string null for a null value', () => {
		const text = plexYaml('    environment:\n      PLEX_UID: 1000\n      ADVERTISE_IP: null\n')
		expect(emitYaml(editorModel(text), text).services.plex.environment).toEqual(['PLEX_UID=1000', 'ADVERTISE_IP='])
	})

	it('reads ports as numbers, strings and objects, and volumes in long syntax', () => {
		const model = editorModel(plexYaml(`    ports:
      - 32400
      - "1900:1900/udp"
      - target: 8324
        published: 8324
        protocol: tcp
    volumes:
      - type: bind
        source: /DATA/AppData/plex/config
        target: /config
`))
		expect(model.services.plex.ports).toHaveLength(3)
		expect(model.services.plex.volumes).toHaveLength(1)
	})
})

describe('composeConfig $AppID in the settings of an installed app', () => {
	const storeYaml = `name: filebrowser
services:
  filebrowser:
    image: filebrowser/filebrowser:latest
    volumes:
      - type: bind
        source: /DATA/AppData/$AppID/data
        target: /data
    devices:
      - /DATA/AppData/\${AppID}/dev:/dev/x
`

	function parsed(state) {
		const context = {
			makeArray,
			volumeAutoCheck,
			state,
			volumes: {},
			totalMemory: 4096,
			configData: { 'name': 'filebrowser', 'x-casaos': { title: { en_us: 'filebrowser' } } },
		}
		return parseComposeItem.call(context, YAML.parse(storeYaml).services.filebrowser)
	}

	it('shows the folder the app really uses, and saves it as the same folder', () => {
		const service = parsed('update')
		expect(service.volumes[0].source).toBe('/DATA/AppData/filebrowser/data')
		expect(service.devices[0].host).toBe('/DATA/AppData/filebrowser/dev')
		const saved = emitYaml({ name: 'filebrowser', services: { filebrowser: service } }, storeYaml).services.filebrowser
		expect(saved.volumes[0].source).toBe('/DATA/AppData/filebrowser/data')
	})

	it('leaves $AppID for the install form, where the name is not settled yet', () => {
		expect(parsed('install').volumes[0].source).toBe('/DATA/AppData/$AppID/data')
	})
})

describe('composeConfig restart policy', () => {
	const withRestart = restart => `name: jellyfin
services:
  jellyfin:
    image: jellyfin/jellyfin:latest
${restart}`
	const policy = yamlText => editorModel(yamlText).services.jellyfin.restart

	it('keeps "no" for a service that must run once', () => {
		expect(policy(withRestart('    restart: "no"'))).toBe('no')
		expect(emitYaml(editorModel(withRestart('    restart: "no"')), withRestart('    restart: "no"')).services.jellyfin.restart).toBe('no')
	})

	it('reads an unquoted no, which YAML 1.1 calls false, as "no"', () => {
		expect(policy(withRestart('    restart: no'))).toBe('no')
	})

	it('keeps the other policies', () => {
		expect(policy(withRestart('    restart: always'))).toBe('always')
		expect(policy(withRestart('    restart: on-failure'))).toBe('on-failure')
	})

	it('gives a service with no policy the default', () => {
		expect(policy(withRestart(''))).toBe('unless-stopped')
	})
})

describe('gpu intent', () => {
	const withXCasaos = body => composeYaml.replace('    cpu_shares: 90', `    x-casaos:\n${body}\n    cpu_shares: 90`)
	const service = (model, yamlText) => emitYaml(model, yamlText).services.jellyfin

	it('reads the gpu intent of a service', () => {
		expect(editorModel(withXCasaos('      gpu: true')).services.jellyfin.gpu).toBe(true)
		expect(editorModel().services.jellyfin.gpu).toBe(false)
	})

	it('writes the gpu intent and keeps the keys of the store', () => {
		const text = withXCasaos('      envs:\n        - container: TZ')
		const model = editorModel(text)
		model.services.jellyfin.gpu = true
		const out = service(model, text)
		expect(out['x-casaos']).toEqual({ envs: [{ container: 'TZ' }], gpu: true })
		expect(out).not.toHaveProperty('gpu')
	})

	it('turning the gpu off leaves no trace', () => {
		const only = withXCasaos('      gpu: true')
		const model = editorModel(only)
		model.services.jellyfin.gpu = false
		expect(service(model, only)).not.toHaveProperty('x-casaos')
		const both = withXCasaos('      envs:\n        - container: TZ\n      gpu: true')
		const model2 = editorModel(both)
		model2.services.jellyfin.gpu = false
		expect(service(model2, both)['x-casaos']).toEqual({ envs: [{ container: 'TZ' }] })
	})

	it('leaves an x-casaos that never held the intent as it was', () => {
		const text = withXCasaos('      envs:\n        - container: TZ')
		const model = editorModel(text)
		model.services.jellyfin.gpu = false
		expect(service(model, text)['x-casaos']).toEqual({ envs: [{ container: 'TZ' }] })
		const empty = withXCasaos('      {}')
		const model2 = editorModel(empty)
		model2.services.jellyfin.gpu = false
		expect(service(model2, empty)['x-casaos']).toEqual({})
		const scalar = composeYaml.replace('    cpu_shares: 90', '    x-casaos: "kept"\n    cpu_shares: 90')
		const model3 = editorModel(scalar)
		model3.services.jellyfin.gpu = false
		expect(service(model3, scalar)['x-casaos']).toBe('kept')
	})

	it('leaves a hand-written gpu value that is not true alone', () => {
		for (const written of ['false', '"true"']) {
			const text = withXCasaos(`      envs:\n        - container: TZ\n      gpu: ${written}`)
			const model = editorModel(text)
			model.services.jellyfin.gpu = false
			expect(service(model, text)['x-casaos']).toEqual({ envs: [{ container: 'TZ' }], gpu: YAML.parse(written) })
		}
	})

	it('writes a whole file that never asked exactly as it was', () => {
		const text = withXCasaos('      envs:\n        - container: TZ')
		const out = emitYaml(editorModel(text), text)
		// the whole text, so a key that sneaks in for an app that never asked fails here
		expect(YAML.stringify(out)).toBe([
			'name: jellyfin',
			'services:',
			'  jellyfin:',
			'    image: jellyfin/jellyfin:latest',
			'    ports:',
			'      - host_ip: null',
			'        target: 8096',
			'        published: "8096"',
			'        protocol: tcp',
			'      - host_ip: null',
			'        target: 8920',
			'        published: "8920"',
			'        protocol: tcp',
			'    x-casaos:',
			'      envs:',
			'        - container: TZ',
			'    cpu_shares: 90',
			'    deploy:',
			'      resources:',
			'        limits:',
			'          memory: 2048M',
			'          cpus: "2"',
			'    volumes: []',
			'    devices: []',
			'    cap_add: []',
			'    command: []',
			'    environment: []',
			'    network_mode: bridge',
			'    privileged: false',
			'    restart: unless-stopped',
			'    container_name: ""',
		].join('\n').concat('\n'))
	})

	it('an app that never asked is written as before', () => {
		const out = service(editorModel())
		expect(out).not.toHaveProperty('gpu')
		expect(out).not.toHaveProperty('x-casaos')
	})

	it('a new app with no file', () => {
		const model = editorModel()
		model.services.jellyfin.gpu = true
		let emitted = ''
		outputConfigDataCommands.call({ dockerComposeCommands: '', $emit: (_e, v) => (emitted = v) }, model)
		const out = YAML.parse(emitted).services.jellyfin
		expect(out['x-casaos']).toEqual({ gpu: true })
		expect(out).not.toHaveProperty('gpu')
	})
})

describe('the icon guessed from the image', () => {
	it('falls back on icon.casaos.io, unless the icon changed while the guess was being checked', async () => {
		const loaded = []
		vi.stubGlobal('Image', class {
			get src() {
				return this.url
			}

			set src(url) {
				this.url = url
				loaded.push(() => this.onerror())
			}
		})
		const vm = { configData: { 'x-casaos': { icon: '' } } }
		const settle = async () => {
			loaded.splice(0).forEach(fail => fail())
			await new Promise(resolve => setTimeout(resolve))
		}

		ComposeConfig.methods.changeIcon.call(vm, 'pihole/pihole:latest')
		expect(vm.configData['x-casaos'].icon).toBe('https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/pihole.png')
		await settle()
		expect(vm.configData['x-casaos'].icon).toBe('https://icon.casaos.io/main/all/pihole.png')

		ComposeConfig.methods.changeIcon.call(vm, 'adguard/adguardhome')
		vm.configData['x-casaos'].icon = 'https://example.com/mine.png' // the person's own URL, typed meanwhile
		await settle()
		expect(vm.configData['x-casaos'].icon).toBe('https://example.com/mine.png')
		vi.unstubAllGlobals()
	})
})

// ReCasaOS/CasaOS#285: the box sends a container port written `${API_PORT:-8000}` as the number it
// stands for plus `x-casaos-target`; the form must send that key back, or the box cannot write
// the reference back and refuses the save.
describe('composeConfig container port kept as a reference', () => {
	it('sends x-casaos-target back unchanged', () => {
		const ref = '$' + '{API_PORT:-8000}'
		const text = `name: jellyfin
services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    ports:
      - target: 8582
        published: ${ref}
        protocol: tcp
        mode: ingress
        x-casaos-target:
          shown: 8582
          written: ${ref}
`
		const out = emitYaml(editorModel(text), text).services.jellyfin
		expect(out.ports).toHaveLength(1)
		expect(out.ports[0]).toMatchObject({ 'target': 8582, 'published': ref, 'x-casaos-target': { shown: 8582, written: ref } })
	})
})

describe('composeConfig hostname', () => {
	const file = (...lines) => `name: jellyfin
services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    container_name: media
${lines.map(line => `    ${line}\n`).join('')}`

	const written = (text, edit = () => {}) => {
		const model = editorModel(text)
		edit(model.services.jellyfin)
		return emitYaml(model, text).services.jellyfin
	}

	it('keeps the hostname of the file', () => {
		expect(written(file('hostname: tv')).hostname).toBe('tv')
	})

	it('invents none from the container name', () => {
		expect(written(file())).not.toHaveProperty('hostname')
	})

	const shared = ['host', 'container:vpn', 'service:vpn']

	it.each(shared)('writes none with network_mode %s', (mode) => {
		expect(written(file(`network_mode: "${mode}"`))).not.toHaveProperty('hostname')
	})

	it.each(shared)('drops the saved one with network_mode %s', (mode) => {
		expect(written(file(`network_mode: "${mode}"`, 'hostname: media'))).not.toHaveProperty('hostname')
	})

	it('drops it when the network is switched to the host', () => {
		const out = written(file('hostname: tv'), service => (service.network_mode = 'host'))
		expect(out).not.toHaveProperty('hostname')
	})

	// Docker refuses these files, so the save bar has to let the person write the repaired one
	it.each([['service:vpn', true], ['container:vpn', true], ['host', false], ['bridge', false]])('a saved hostname with %s: unsaved changes %s', (mode, dirty) => {
		const text = file(`network_mode: "${mode}"`, 'hostname: media')
		const events = {}
		outputConfigDataCommands.call(
			{ dockerComposeCommands: text, baseline: null, $emit: (name, value) => (events[name] = value) },
			editorModel(text),
		)
		expect(events.dirty).toBe(dirty)
	})
})
