// Multipass routes of the module, for the mock dashboard.
const core = data => ({ status: 200, body: { success: 200, message: 'ok', data } })

const IMAGES = [
	{ name: '24.04', aliases: ['noble'], release: '24.04 LTS', os: 'Ubuntu', remote: 'release', description: 'Ubuntu 24.04 LTS' },
	{ name: '26.04', aliases: ['resolute', 'lts'], release: '26.04 LTS', os: 'Ubuntu', remote: 'release', description: 'Ubuntu 26.04 LTS' },
	{ name: 'debian', aliases: ['trixie'], release: 'Trixie', os: 'Debian', remote: 'release', description: 'Debian Trixie' },
]

export function newMultipass() {
	return {
		installed: false,
		install: { state: 'idle' },
		launch: { state: 'idle' },
		instances: [],
	}
}

function statusOf(box) {
	return {
		supported: true,
		kvm: true,
		installed: box.installed,
		ready: box.installed,
		version: box.installed ? '1.15.0' : '',
		reason: box.installed ? '' : 'not_installed',
		install: box.install,
		launch: box.launch,
	}
}

const ONE = /^\/v2\/multipass\/instances\/([^/]+)(?:\/([^/]+))?$/

export function handleMultipass(verb, path, body, state) {
	if (!path.startsWith('/v2/multipass')) {
		return null
	}
	state.multipass ??= newMultipass()
	const box = state.multipass

	if (verb === 'GET' && path === '/v2/multipass/status') {
		return core(statusOf(box))
	}
	if (verb === 'POST' && path === '/v2/multipass/install') {
		box.installed = true
		box.install = { state: 'succeeded', log: 'Multipass is installed' }
		return core(statusOf(box))
	}
	if (!box.installed) {
		return { status: 409, body: { success: 409, message: 'Multipass is not ready', data: statusOf(box) } }
	}
	if (verb === 'GET' && path === '/v2/multipass/images') {
		return core({ images: IMAGES })
	}
	if (verb === 'GET' && path === '/v2/multipass/instances') {
		return core({ instances: box.instances })
	}
	if (verb === 'POST' && path === '/v2/multipass/instances') {
		const name = body?.name
		if (!name) {
			return { status: 400, body: { success: 400, message: 'the instance name is not a Multipass name' } }
		}
		box.instances.push({
			name,
			state: 'Running',
			ipv4: ['10.218.69.20'],
			release: 'Ubuntu 26.04 LTS',
			cpus: body.cpus || 1,
			memory: body.memory || '1GiB',
			disk: body.disk || '5GiB',
		})
		box.launch = { state: 'succeeded', name }
		return core(statusOf(box))
	}
	const one = path.match(ONE)
	if (one) {
		const name = decodeURIComponent(one[1])
		const action = one[2]
		const item = box.instances.find(instance => instance.name === name)
		if (!item) {
			return { status: 404, body: { success: 404, message: 'no such instance' } }
		}
		if (verb === 'DELETE' && !action) {
			box.instances = box.instances.filter(instance => instance.name !== name)
			return core(null)
		}
		if (verb === 'POST' && action) {
			if (action === 'start' || action === 'restart') {
				item.state = 'Running'
			} else if (action === 'stop' || action === 'suspend') {
				item.state = action === 'suspend' ? 'Suspended' : 'Stopped'
			} else {
				return { status: 400, body: { success: 400, message: 'the action is refused' } }
			}
			return core(null)
		}
	}
	return null
}
