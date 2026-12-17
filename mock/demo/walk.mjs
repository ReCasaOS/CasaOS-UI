// The public demo's walk (CasaOS#362), run by hand on a demo build: every screen of the demo, every Settings
// dialog and its tabs, every tab of the container settings of every app, the card actions, the closed doors,
// the worker stopped by the browser and a hard reload. It fails on a console error, a page error, a call the
// worker does not know or answers 4xx/5xx, a call outside the site, or an API call the worker did not answer.
// By hand: it needs a browser and playwright-core, which is not a dependency. --smoke stops after the three
// dashboards and the five pages; the demo workflow runs that on the build, then on the deployed site.
//
//   pnpm build:demo
//   node mock/demo/walk.mjs build/demo [screenshot folder] [--smoke]
//   node mock/demo/walk.mjs https://demo.recasaos.org [screenshot folder] [--smoke]
//
// PLAYWRIGHT_FROM: a folder whose node_modules holds playwright-core; PLAYWRIGHT_CHANNEL: msedge, chrome...
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, resolve, sep } from 'node:path'
import process from 'node:process'
import { headersFor } from './host.js'

const require = createRequire(process.env.PLAYWRIGHT_FROM ? join(process.env.PLAYWRIGHT_FROM, 'package.json') : import.meta.url)
const pw = require('playwright-core')

const SMOKE = process.argv.includes('--smoke')
const [TARGET = 'build/demo', OUT] = process.argv.slice(2).filter(arg => arg !== '--smoke')
const SITE = /^https?:/.test(TARGET)
const ROOT = SITE ? '' : TARGET
const PORT = 8361
const BASE = SITE ? new URL(TARGET).origin : `http://127.0.0.1:${PORT}`
const HEADERS = SITE ? '' : readFileSync(join(ROOT, '_headers'), 'utf8')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.webp': 'image/webp', '.gif': 'image/gif', '.ttf': 'font/ttf' }
// the build as Cloudflare Pages serves it, `_headers` and 404.html included; an API call that reaches it fails the walk
const server = createServer((req, res) => {
	const url = new URL(req.url, BASE)
	let path = join(ROOT, decodeURIComponent(url.pathname))
	let status = 200
	// nothing outside the build folder, whatever the path says
	if (resolve(path) !== resolve(ROOT) && !resolve(path).startsWith(resolve(ROOT) + sep)) {
		res.writeHead(403)
		return res.end()
	}
	if (url.pathname === '/') {
		path = join(ROOT, 'index.html')
	} else if (!existsSync(path) || statSync(path).isDirectory()) {
		path = join(ROOT, '404.html')
		status = 404
	}
	res.writeHead(status, { ...headersFor(HEADERS, url.pathname), 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', ...(status === 404 ? { 'cache-control': 'no-store' } : {}) })
	createReadStream(path).pipe(res)
})
if (!SITE)
	server.listen(PORT, '127.0.0.1')
const browser = await pw.chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })
const page = await context.newPage()
page.setDefaultTimeout(6000)
const problems = []
const log = []
let where = 'start'
let calls = 0
page.on('console', (m) => {
	if (m.type() === 'error')
		problems.push(`[${where}] console.error: ${m.text().slice(0, 300)}`)
})
page.on('pageerror', e => problems.push(`[${where}] pageerror: ${e.message.slice(0, 300)}`))
page.on('response', (r) => {
	const u = new URL(r.url())
	if (u.origin !== BASE) {
		problems.push(`[${where}] OUTSIDE ${r.url().slice(0, 120)}`)
		return
	}
	if (/^\/v[123]\//.test(u.pathname)) {
		calls++
		if (!r.fromServiceWorker())
			problems.push(`[${where}] NOT FROM WORKER ${u.pathname}`)
	}
	if (r.status() >= 400 || r.headers()['x-demo-unknown'])
		problems.push(`[${where}] ${r.status()} ${r.request().method()} ${u.pathname}${u.search}${r.headers()['x-demo-unknown'] ? ' UNKNOWN' : ''}`)
})
page.on('requestfailed', (r) => {
	if (!/ERR_ABORTED/.test(r.failure()?.errorText))
		problems.push(`[${where}] failed ${r.url().slice(0, 120)} ${r.failure()?.errorText}`)
})
const settle = ms => page.waitForTimeout(ms)
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` })
async function style(s) {
	await page.evaluate(async (s) => {
		const cur = await fetch('/v1/users/current/custom/system').then(r => r.json())
		const cfg = typeof cur.data === 'object' && cur.data ? cur.data : {}
		await fetch('/v1/users/current/custom/system', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cfg, dashboard_style: s, dashboard_beta: s === 'beta' }) })
	}, s)
}
async function closeAll() {
	for (let i = 0; i < 4; i++) {
		await page.keyboard.press('Escape')
		await settle(150)
		const left = await page.evaluate(() => {
			const modal = [...document.querySelectorAll('.modal.is-active')].pop()
			if (!modal)
				return 0
			const close = [...modal.querySelectorAll('button, a, .delete, .modal-close')].find(b => /^(?:Close|Cancel)$/.test(b.textContent.trim()) || /close/i.test(b.getAttribute('aria-label') || '') || b.classList.contains('delete') || b.classList.contains('modal-close'))
			close?.click()
			return 1
		})
		if (!left)
			break
		await settle(400)
	}
}
function domClick(sel, text, nth = 0) {
	return page.evaluate(({ sel, text, nth }) => {
		const els = [...document.querySelectorAll(sel)].filter(e => !text || e.textContent.trim().replace(/\s+/g, ' ').includes(text))
		const el = els[nth]
		if (el)
			el.click()
		return els.length
	}, { sel, text, nth })
}

async function finish() {
	console.log(log.join('\n'))
	console.log(`--- ${calls} API calls; ${problems.length} problems`)
	console.log(problems.join('\n') || 'NO PROBLEMS')
	await browser.close()
	server.close()
	process.exit(problems.length ? 1 : 0)
}
// what each screen shows once its data came: an app or VM card, a file, a log line... A screen that stays empty or
// on its loader says nothing on the console
const SCREENS = {
	beta: '.dashboard-beta .app-card',
	classic: '.main-content .app-card',
	desktop: '.dk-icon',
	files: '.rdata',
	appstore: '._store-app',
	vms: '.vm-item',
	stats: '.stats-item',
	logs: '.log-row',
}
async function shown(screen) {
	const count = await page.locator(SCREENS[screen]).filter({ visible: true }).count()
	if (!count)
		problems.push(`[${where}] nothing shown (${SCREENS[screen]})`)
	log.push(`${where}: ${count} ${SCREENS[screen]}`)
}

where = 'first load'
const first = await page.goto(`${BASE}/`)
// a host that leaves the policy out breaks nothing, so nothing else would tell
if (!first.headers()['content-security-policy']?.includes('default-src \'none\''))
	problems.push(`[${where}] no Content-Security-Policy`)
await settle(6000)
for (const s of ['beta', 'classic', 'desktop']) {
	where = `dashboard ${s}`
	await style(s)
	await page.reload()
	await settle(7000)
	await shot(`dashboard-${s}`)
	await shown(s)
}
await style('beta')
await page.reload()
await settle(5000)

for (const r of ['files', 'appstore', 'vms', 'stats', 'logs']) {
	where = r
	await page.goto(`${BASE}/#/${r}`)
	await settle(4500)
	await shot(r)
	await shown(r)
}
if (!calls)
	problems.push('no API call at all')
if (SMOKE)
	await finish()
// the VM creation dialog, without its image upload
where = 'vm create'
await page.goto(`${BASE}/#/vms`)
await settle(3000)
await page.evaluate(() => [...document.querySelectorAll('[title="New virtual machine"], button')].find(b => b.offsetParent && (b.title === 'New virtual machine' || b.textContent.trim() === 'New virtual machine'))?.click())
await settle(2000)
log.push(`vm create: ${await page.evaluate(() => document.querySelector('.modal.is-active') ? 'dialog open' : 'no dialog')}, upload shown: ${await page.evaluate(() => !!document.querySelector('.modal.is-active input[type=file]'))}`)
await shot('vm-create')
await closeAll()
// an app of the store opens its page; its Install button is refused
where = 'appstore detail'
await page.goto(`${BASE}/#/appstore`)
await settle(3000)
log.push(`store detail: ${await domClick('.app-card, .store-app, [class*=app-item], .common-card', 'Syncthing')} candidates`)
await settle(2500)
await shot('appstore-detail')
await closeAll()

// Install says it is not in the demo, and the terminal page opens no shell
const toast = () => page.evaluate(() => [...document.querySelectorAll('.toast, .notices .notification')].map(t => t.textContent.trim()).join(' | '))
where = 'install'
await page.goto(`${BASE}/#/appstore`)
await settle(3000)
await page.evaluate(() => [...document.querySelectorAll('button, a')].filter(b => b.offsetParent && b.textContent.trim() === 'Install').pop()?.click())
await settle(800)
log.push(`Install -> toast: ${await toast()}`)
await closeAll()
where = 'terminal page'
await page.goto(`${BASE}/#/terminal`)
await settle(2500)
log.push(`#/terminal -> toast: ${await toast()}`)
// Settings: every tab, every button of its rows
where = 'settings'
await page.goto(`${BASE}/#/`)
await settle(4000)
async function openSettings() {
	await closeAll()
	await domClick('.dropdown-trigger', 'Settings')
	await settle(900)
}
await openSettings()
const tabs = await page.evaluate(() => [...document.querySelectorAll('._settings-tab')].map(t => t.textContent.trim().replace(/\s+/g, ' ')))
for (let t = 0; t < tabs.length; t++) {
	await openSettings()
	await domClick('._settings-tab', '', t)
	await settle(700)
	const buttons = await page.evaluate(() => [...document.querySelectorAll('.dropdown-menu ._row button, .dropdown-menu ._row a.button')].filter(b => b.offsetParent).map(b => `${b.closest('._row')?.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)} > ${b.textContent.trim()}`))
	for (let b = 0; b < buttons.length; b++) {
		where = `settings ${tabs[t].slice(0, 20)} / ${buttons[b]}`
		await openSettings()
		await domClick('._settings-tab', '', t)
		await settle(500)
		await page.evaluate(b => [...document.querySelectorAll('.dropdown-menu ._row button, .dropdown-menu ._row a.button')].filter(x => x.offsetParent)[b]?.click(), b)
		await settle(2200)
		const modal = await page.evaluate(() => document.querySelector('.modal.is-active .modal-card-title, .modal.is-active h1, .modal.is-active h2, .modal.is-active header')?.textContent.trim().replace(/\s+/g, ' ').slice(0, 50))
		log.push(`${where} -> ${modal ?? 'no dialog'}`)
		// every tab of the dialog
		const inner = await page.evaluate(() => [...document.querySelectorAll('.modal.is-active .tabs li a, .modal.is-active [role=tab]')].filter(e => e.offsetParent).length)
		for (let i = 0; i < inner; i++) {
			await page.evaluate(i => [...document.querySelectorAll('.modal.is-active .tabs li a, .modal.is-active [role=tab]')].filter(e => e.offsetParent)[i]?.click(), i)
			await settle(1200)
			if (/Backup/.test(buttons[b]))
				await shot(`backups-${i}`)
		}
		if (inner)
			log.push(`  ${inner} tabs walked`)
		await closeAll()
	}
}

// the container settings of every app, every tab
const apps = ['Jellyfin', 'Nextcloud', 'Immich', 'Plex', 'MySpeed']
for (const app of apps) {
	where = `container settings ${app}`
	await page.goto(`${BASE}/#/`)
	await settle(3500)
	await closeAll()
	await page.evaluate((app) => {
		const card = [...document.querySelectorAll('.common-card')].find(c => c.querySelector('.one-line')?.textContent.trim() === app)
		card?.querySelector('.app-menu-trigger')?.click()
		return !!card
	}, app)
	await settle(800)
	await page.evaluate(() => [...document.querySelectorAll('*')].filter(e => e.offsetParent && e.children.length <= 2 && e.textContent.trim() === 'Settings').pop()?.click())
	await settle(3500)
	const sections = await page.evaluate(() => [...document.querySelectorAll('.modal.is-active .cc-tab')].length)
	for (let i = 0; i < sections; i++) {
		where = `container settings ${app} / section ${i}`
		await page.evaluate(i => document.querySelectorAll('.modal.is-active .cc-tab')[i]?.click(), i)
		await settle(700)
	}
	const tabs = ['Compose', 'Environment (.env)', 'Visibility', 'Containers', 'Settings']
	for (const tab of tabs) {
		where = `container settings ${app} / ${tab}`
		const found = await page.evaluate((tab) => {
			const e = [...document.querySelectorAll('.modal.is-active *')].find(e => e.offsetParent && e.children.length === 0 && e.textContent.trim() === tab)
			e?.click()
			return !!e
		}, tab)
		await settle(1800)
		if (app === 'Jellyfin')
			await shot(`container-settings-${tab.replace(/\W+/g, '-')}`)
		log.push(`${where}: ${found ? 'opened' : 'NOT FOUND'}`)
	}
	await closeAll()
}

// Stop, Start and Restart from an app's menu: the card follows, as the box's bus would tell it
const cardState = app => page.evaluate(app => [...document.querySelectorAll('.common-card')].find(c => c.querySelector('.one-line')?.textContent.trim() === app)?.querySelector('.app-state-link')?.textContent.trim(), app)
async function menuAction(app, action) {
	await closeAll()
	await page.evaluate(app => [...document.querySelectorAll('.common-card')].find(c => c.querySelector('.one-line')?.textContent.trim() === app)?.querySelector('.app-menu-trigger')?.click(), app)
	await settle(700)
	return page.evaluate((action) => {
		const e = [...document.querySelectorAll('*')].filter(e => e.offsetParent && e.children.length <= 2 && e.textContent.trim() === action).pop()
		e?.click()
		return !!e
	}, action)
}
where = 'card actions'
await page.goto(`${BASE}/#/`)
await settle(4000)
for (const app of ['MySpeed', 'Immich']) {
	log.push(`${app} before: ${await cardState(app)}`)
	for (const action of ['Stop', 'Start', 'Restart']) {
		const clicked = await menuAction(app, action)
		await settle(1200)
		const soon = await cardState(app)
		await settle(4500)
		log.push(`${app} ${action} (${clicked ? 'clicked' : 'NOT FOUND'}): after 1 s "${soon}", after 6 s "${await cardState(app)}"; toast: ${await toast()}`)
	}
}
// Open: an app, a module's page, from the menus; nothing may open
const opened = []
context.on('page', p => opened.push(p.url()))
where = 'open app'
await menuAction('Plex', 'Open')
await settle(1500)
log.push(`app Open -> toast: ${await toast()}; new tabs: ${opened.length}; iframe: ${await page.evaluate(() => !!document.querySelector('iframe'))}`)
await closeAll()
where = 'open module'
await page.evaluate(() => [...document.querySelectorAll('a.panel-action')].filter(a => a.offsetParent && a.textContent.trim() === 'Open')[0]?.click())
await settle(1500)
log.push(`module Open -> toast: ${await toast()}; new tabs: ${opened.length}; at ${page.url()}`)
await page.goto(`${BASE}/#/`)
await settle(3000)
where = 'power menu'
await domClick('.dropdown-trigger', 'Settings')
await settle(800)
log.push(`power buttons shown: ${await page.evaluate(() => [...document.querySelectorAll('.dropdown-menu *')].some(e => e.offsetParent && e.children.length <= 1 && /^(?:Restart|Shutdown)$/.test(e.textContent.trim())))}`)
await closeAll()

// Desktop mode: an app opened from its icon is refused, Files still opens in a window
where = 'desktop open'
await style('desktop')
// the same address does not load again: a reload takes the new style
await page.reload()
await settle(6000)
function openIcon(label) {
	return page.evaluate((label) => {
		const icon = [...document.querySelectorAll('.dk-icon')].find(i => i.querySelector('.dk-icon-label')?.textContent.trim() === label)
		icon?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
		return !!icon
	}, label)
}
const appFound = await openIcon('Jellyfin')
await settle(1200)
log.push(`desktop app (${appFound ? 'found' : 'NOT FOUND'}) -> toast: ${await toast()}; app frames: ${await page.evaluate(() => document.querySelectorAll('.dk-win iframe').length)}; at ${page.url()}`)
const filesFound = await openIcon('Files')
await settle(2000)
log.push(`desktop Files (${filesFound ? 'found' : 'NOT FOUND'}) -> windows: ${await page.evaluate(() => document.querySelectorAll('.dk-win').length)}`)
// a page of the dashboard, from the Start menu, opens in a frame of its window
await page.evaluate(() => [...document.querySelectorAll('.dk-taskbar button')].find(b => b.getAttribute('aria-label') === 'Start')?.click())
await settle(1500)
await domClick('.dk-start-pin', 'Statistics')
await settle(5000)
const framed = await page.frameLocator('.dk-win iframe').locator(SCREENS.stats).filter({ visible: true }).count()
if (!framed)
	problems.push(`[${where}] no Statistics in a window`)
log.push(`desktop Statistics -> in its window: ${framed} ${SCREENS.stats}`)
await shot('desktop-statistics')
await style('beta')
await page.reload()
await settle(3000)

// a stop and a start: the -end event comes back on the fake bus
where = 'stop and start'
const status = await page.evaluate(async () => {
	const put = s => fetch('/v2/app_management/compose/myspeed/status', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) }).then(r => r.status)
	return [await put('stop'), await put('start')]
})
log.push(`stop/start: ${status}`)

// the worker stopped by the browser keeps the box: a saved setting survives
where = 'persistence'
await page.evaluate(() => fetch('/v1/sys/autoupdate', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true }) }))
await settle(800)
const cdp = await context.newCDPSession(page)
await cdp.send('ServiceWorker.enable')
await cdp.send('ServiceWorker.stopAllWorkers')
await settle(1000)
const kept = await page.evaluate(() => fetch('/v1/sys/autoupdate').then(r => r.json()).then(j => j.data.enabled))
log.push(`after the worker stopped: autoupdate.enabled = ${kept}`)

// a hard reload leaves the page uncontrolled once: it reloads by itself and comes back
where = 'hard reload'
// simulated: the browser bypasses the worker for one reload, as Ctrl+Shift+R does
{
	await cdp.send('Network.setBypassServiceWorker', { bypass: true })
	await page.reload()
	await cdp.send('Network.setBypassServiceWorker', { bypass: false })
	await settle(6000)
	const state = await page.evaluate(() => ({ controlled: !!navigator.serviceWorker.controller, mounted: !!document.querySelector('#app')?.children.length }))
	log.push(`after a hard reload: ${JSON.stringify(state)}`)
}
await finish()
