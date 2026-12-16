// The normal build carries no part of the public demo (CasaOS#362): no worker, no stub, no fake bus.
// node mock/demo/check-build.mjs [build folder]; exits 1 and names what it found.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

const root = process.argv[2] ?? 'build/sysroot/var/lib/casaos/www'
// strings only the demo's files hold: page.js, the banner, sw.js, backend.js and the stats stub
const MARKERS = ['recasaos-demo-reloaded', 'docs.recasaos.org/get-started/install', 'demoBus', 'X-Demo-Unknown', 'Hello from the stub.', 'stub: immich refuses']

function* files(dir) {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) {
			yield* files(path)
		} else if (/\.(?:js|mjs|html)$/.test(name)) {
			yield path
		}
	}
}

const found = []
if (!existsSync(join(root, 'index.html'))) {
	found.push(`no index.html in ${root}: not a build`)
}
if (existsSync(join(root, 'sw.js'))) {
	found.push('sw.js: the demo\'s service worker')
}
for (const path of existsSync(root) ? files(root) : []) {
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
