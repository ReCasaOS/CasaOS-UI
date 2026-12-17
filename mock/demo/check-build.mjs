// The normal build carries no part of the public demo (CasaOS#362): no worker, no stub, no fake bus,
// no headers for its static host.
// node mock/demo/check-build.mjs [build folder]; exits 1 and names what it found.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import process from 'node:process'

// the whole tree the release archives (tar build): a demo left in build/demo would ship with it
const root = process.argv[2] ?? 'build'
// strings only the demo's files hold: page.js, the banner, sw.js, backend.js and the stats stub
const MARKERS = ['recasaos-demo-reloaded', 'data-demo-banner', 'demoBus', 'X-Demo-Unknown', 'Hello from the stub.', 'stub: immich refuses']

function* files(dir) {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) {
			yield* files(path)
		} else if (/\.(?:js|mjs|html)$|^_headers$/.test(name)) {
			yield path
		}
	}
}

const found = []
const all = existsSync(root) ? [...files(root)] : []
if (!all.some(path => basename(path) === 'index.html')) {
	found.push(`no index.html in ${root}: not a build`)
}
for (const path of all) {
	if (basename(path) === 'sw.js') {
		found.push(`${path}: the demo's service worker`)
	}
	if (basename(path) === '_headers') {
		found.push(`${path}: the headers of the demo's static host`)
	}
	const text = readFileSync(path, 'utf8')
	for (const marker of MARKERS.filter(m => text.includes(m))) {
		found.push(`${path}: "${marker}"`)
	}
}
if (found.length) {
	console.error(`The build carries the public demo:\n${found.join('\n')}`)
	process.exit(1)
}
console.log(`${root}: no part of the public demo`)
