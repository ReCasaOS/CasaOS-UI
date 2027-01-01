<template>
	<div v-if="shown.length" :class="{ 'is-chosen': chosen, 'is-six': shown.length === 6 && !chosen }" class="metric-cards">
		<!-- a div that acts as a button, as the compact tiles do -->
		<div v-for="key in shown"
			:key="key"
			:class="[`card-${key}`, { 'is-alert': alert[key], 'is-clickable': canWrite }]"
			:data-key="key"
			:role="canWrite && !hasPicker(key) ? 'button' : undefined"
			:tabindex="canWrite && !hasPicker(key) ? 0 : undefined"
			class="widget has-text-grey-100 metric-card"
			@click="open(key)"
			@keydown.enter.self.prevent="open(key)"
			@keydown.space.self.prevent="open(key)">
			<div class="blur-background"></div>
			<div class="widget-content">
				<!-- the anatomy of the side panels: an icon tile and the name, what it is about at the right, a word when it is bad news -->
				<div class="card-head">
					<span class="card-tile"><b-icon :icon="ICONS[key]" size="is-small" /></span>
					<!-- a card with a menu is no button itself (a control goes in none): its title opens the page -->
					<span class="card-title">
						<button v-if="canWrite && hasPicker(key)" class="card-open" type="button" @click.stop="open(key)">{{ titles[key] }}</button>
						<template v-else>{{ titles[key] }}</template>
					</span>
					<span v-if="hasPicker(key)" class="card-pick" @click.stop>
						<b-dropdown :mobile-modal="false" :model-value="pick" :trigger-tabindex="-1" aria-role="list" class="iface-picker" position="is-bottom-left" @keydown.enter="pickByKey"
							@keydown.space="pickByKey" @update:model-value="$emit('pick', $event)">
							<template #trigger>
								<button :aria-label="`${$t('Network interface')}: ${iface}`" class="iface-trigger" type="button">
									<span class="iface-name">{{ iface }}</span><b-icon icon="chevron-down" size="is-small" />
								</button>
							</template>
							<b-dropdown-item aria-role="listitem" value="">{{ $t('Automatic') }}</b-dropdown-item>
							<b-dropdown-item v-for="name in interfaces" :key="name" :value="name" aria-role="listitem">{{ name }}</b-dropdown-item>
						</b-dropdown>
					</span>
					<span v-else-if="subs[key]" :title="subs[key]" class="card-sub">{{ subs[key] }}</span>
					<span v-if="chips[key]" :class="`is-${chips[key].level}`" class="card-chip">{{ chips[key].text }}</span>
				</div>

				<template v-if="key === 'cpu'">
					<div class="card-value"><b>{{ cpuPercent }} %</b><span class="card-word">{{ $t('load') }}</span></div>
					<Sparkline v-if="drawn(curves.cpu)" :label="$t('CPU, last 15 minutes')" :lines="[{ points: curves.cpu, label: 'CPU', tone: tone('cpu'), fill: true }]" note="15 min" />
					<p v-else-if="historyAvailable" class="spark-empty">{{ $t('The curves come with the first minute of history.') }}</p>
					<div :class="{ 'is-wide': coreBars.length > 12 }" class="card-foot cpu-foot">
						<span v-if="coreBars.length" :aria-label="perCoreLabel" class="core-bars" role="img">
							<span v-for="bar in coreBars" :key="bar.label" :title="`${bar.label} · ${Math.round(bar.v)} %`" class="core-bar">
								<span :class="{ 'is-alert': bar.v > ALERT }" :style="{ height: `${clamp(bar.v)}%` }"></span>
							</span>
						</span>
						<span v-if="cpuFigures" class="cpu-figures">{{ cpuFigures }}</span>
						<!-- stop: the card around it opens the resource monitor -->
						<button :aria-controls="appListId('cpu')" :aria-expanded="String(appsOpen === 'cpu')" class="card-word apps-toggle" type="button" @click.stop="toggleApps('cpu')">
							{{ $t('My apps') }}<b-icon :icon="appsOpen === 'cpu' ? 'chevron-up' : 'chevron-down'" size="is-small" />
						</button>
					</div>
					<p v-if="appsOpen === 'cpu' && apps === false" :id="appListId('cpu')" class="app-list">{{ $t('No measure available') }}</p>
					<ul v-else-if="appsOpen === 'cpu' && apps" :id="appListId('cpu')" class="app-list">
						<li v-for="(app, index) in apps.cpu" :key="`${app.title}-${index}`">
							<img :src="app.icon || $asset('/img/app/default.svg')" alt="" @error="$event.target.src = $asset('/img/app/default.svg')">
							<span class="drive-name">{{ app.title }}</span><span class="card-word">{{ `${app.usage} %` }}</span>
						</li>
						<li v-if="!apps.cpu.length">{{ $t('No app') }}</li>
					</ul>
				</template>

				<template v-else-if="key === 'mem'">
					<div class="card-value"><b>{{ memPercent }} %</b><span class="card-word">{{ $t('{size} used', { size: size(mem.used) }) }}</span></div>
					<Sparkline v-if="drawn(curves.mem)" :label="$t('Memory, last 15 minutes')" :lines="[{ points: curves.mem, label: $t('Memory'), tone: tone('mem'), fill: true }]" note="15 min" />
					<p v-else-if="historyAvailable" class="spark-empty">{{ $t('The curves come with the first minute of history.') }}</p>
					<div class="card-foot">
						<span>{{ $t('{free} free', { free: size(memFree) }) }}</span>
						<button :aria-controls="appListId('mem')" :aria-expanded="String(appsOpen === 'mem')" class="card-word apps-toggle" type="button" @click.stop="toggleApps('mem')">
							{{ $t('My apps') }}<b-icon :icon="appsOpen === 'mem' ? 'chevron-up' : 'chevron-down'" size="is-small" />
						</button>
					</div>
					<p v-if="appsOpen === 'mem' && apps === false" :id="appListId('mem')" class="app-list">{{ $t('No measure available') }}</p>
					<ul v-else-if="appsOpen === 'mem' && apps" :id="appListId('mem')" class="app-list">
						<li v-for="(app, index) in apps.mem" :key="`${app.title}-${index}`">
							<img :src="app.icon || $asset('/img/app/default.svg')" alt="" @error="$event.target.src = $asset('/img/app/default.svg')">
							<span class="drive-name">{{ app.title }}</span><span class="card-word">{{ size(app.usage) }}</span>
						</li>
						<li v-if="!apps.mem.length">{{ $t('No app') }}</li>
					</ul>
				</template>

				<template v-else-if="key === 'storage'">
					<div class="card-value"><b>{{ diskPercent }} %</b><span class="card-word">{{ $t('{size} used', { size: size(disk.used) }) }}</span></div>
					<div class="card-bar">
						<div :class="{ 'is-alert': alert.storage }" :style="{ width: `${diskPercent}%` }"></div>
					</div>
					<!-- a failed drive, else a full one beside the system disk, takes the line of the free space: it is what matters then.
					The drives' button sits on that line too, so that the folded card is as tall as its neighbours -->
					<div class="card-foot storage-foot">
						<span v-if="driveReason" :title="driveReason" class="card-reason"><span class="reason-name">{{ reasonParts[0] }}</span><span class="reason-state">{{ reasonParts[1] }}</span></span>
						<span v-else>{{ [$t('{free} free', { free: size(diskFree) }), diskCount].filter(Boolean).join(' · ') }}</span>
						<!-- stop: the card around it opens the storage -->
						<button v-if="listedDrives.length > 1" :aria-controls="driveListId" :aria-expanded="String(drivesOpen)" class="card-word drives-toggle" type="button" @click.stop="drivesOpen = !drivesOpen">
							{{ $t('{count} drives', { count: listedDrives.length }) }}<b-icon :icon="drivesOpen ? 'chevron-up' : 'chevron-down'" size="is-small" />
						</button>
					</div>
					<!-- each drive on its own, as the classic home had them: the figure above is the system disk's, the total is one line -->
					<ul v-if="listedDrives.length > 1" v-show="drivesOpen" :id="driveListId" class="drive-list">
						<li v-for="drive in listedDrives" :key="drive.key" :title="[drive.name, drive.detail].filter(Boolean).join(' · ')">
							<span class="drive-line"><span class="drive-name">{{ drive.name }}</span><span class="card-word">{{ drive.detail || `${drive.percent} %` }}</span></span>
							<span class="card-bar is-thin"><span :class="{ 'is-alert': drive.level === 'danger' }" :style="{ width: `${drive.percent}%` }"></span></span>
						</li>
					</ul>
					<div v-if="diskSpeed" :title="$t('Read / write, all disks')" class="card-foot">
						<span>{{ $t('Read {speed}', { speed: diskSpeed.read }) }}</span>
						<span>{{ $t('Write {speed}', { speed: diskSpeed.write }) }}</span>
					</div>
				</template>

				<template v-else-if="key === 'net'">
					<!-- the arrows wear the colours of their curves: no legend needed -->
					<div v-if="speed" class="card-value">
						<b><span class="arrow tone-primary">↓</span> {{ size(speed.down) }}/s</b>
						<span class="card-word"><span class="arrow tone-secondary">↑</span> {{ size(speed.up) }}/s</span>
					</div>
					<div v-else class="card-value"><b>—</b><span class="card-word">{{ $t('no measure yet') }}</span></div>
					<Sparkline v-if="drawn(curves.rx) || drawn(curves.tx)" :label="$t('Network, last 15 minutes')" :lines="netLines" :max="netMax" note="15 min" />
					<p v-else-if="historyAvailable" class="spark-empty">{{ $t('The curves come with the first minute of history.') }}</p>
				</template>

				<template v-else-if="key === 'gpu'">
					<div v-if="gpuCards.length === 1" class="card-value">
						<template v-if="gpuReads(gpuCards[0])"><b>{{ Math.round(gpuCards[0].load) }} %</b><span class="card-word">{{ $t('load') }}</span></template>
						<b v-else class="card-when">{{ gpuState(gpuCards[0]) }}</b>
					</div>
					<div v-else class="gpu-rows">
						<div v-for="item in gpuCards" :key="item.index" class="gpu-row">
							<span :title="item.name" class="gpu-name"><span v-if="gpuReads(item)" :class="`tone-${gpuTone(item)}`" class="gpu-dot" aria-hidden="true">●</span> {{ gpuShort(item) }}</span>
							<span class="gpu-figures">{{ gpuRow(item) }}</span>
						</div>
					</div>
					<template v-if="gpuLines.length">
						<Sparkline v-if="gpuLines.some(l => drawn(l.points))" :label="$t('Graphics card, last 15 minutes')" :lines="gpuLines" note="15 min" />
						<p v-else-if="historyAvailable" class="spark-empty">{{ $t('The curves come with the first minute of history.') }}</p>
					</template>
					<template v-if="gpuCards.length === 1 && gpuReads(gpuCards[0])">
						<div v-if="gpuUsage(gpuCards[0])" class="card-foot">{{ $t('Memory {used} / {total}', { used: size(gpuCards[0].memory_used), total: size(gpuCards[0].memory_total) }) }}</div>
						<div v-if="gpuFoot" :title="gpuFoot" class="card-foot">{{ gpuFoot }}</div>
					</template>
					<div v-if="gpuGiven" :title="gpuGiven.title || null" class="card-foot gpu-given">{{ gpuGiven.text }}</div>
				</template>

				<template v-else>
					<template v-if="running">
						<div class="card-value"><b class="card-when">{{ running.title }}</b><span class="card-word">{{ running.detail }}</span></div>
						<div v-if="running.percent !== null" :aria-label="running.title" :aria-valuenow="running.percent" aria-valuemax="100" aria-valuemin="0" class="card-bar is-thin" role="progressbar">
							<div :style="{ width: `${clamp(running.percent)}%` }"></div>
						</div>
					</template>
					<div v-else-if="lastWhen" class="card-value">
						<b class="card-when">{{ lastWhen }}</b>
						<span class="card-word">{{ backup.status === 'failed' && !backup.partial ? $t('failed (last backup)') : $t('the last one') }}</span>
					</div>
					<div v-else class="card-value"><b class="card-when">{{ $t('No backup yet') }}</b></div>
					<!-- the reason of a failure is the owner's, as the Backups panel had it -->
					<div v-if="!running && backup.status === 'failed' && backup.error && canWrite" class="card-foot">
						<!-- an app that failed among good ones is named: the date above is the last good copy's -->
						<span :title="backup.error" class="card-reason">{{ backup.partial ? $t('{apps}: {reason}', { apps: backup.failedApps, reason: backup.error }) : backup.error }}</span>
					</div>
					<div class="day-row">
						<span v-for="day in days" :key="day.date" :aria-label="dayLabel(day)" :class="`is-${day.state}`" :title="dayLabel(day)" class="day-block" role="img"></span>
					</div>
					<div aria-hidden="true" class="day-row day-marks">
						<span v-for="(day, i) in days" :key="day.date">{{ i === days.length - 1 ? $t('today (short)') : dayMark(day) }}</span>
					</div>
					<div v-if="running && backup.good !== false && backup.at" class="card-foot">{{ $t('Last: {when}', { when: when(backup.at) }) }}</div>
					<div v-else-if="!running && nextBackup" class="card-foot">{{ $t('Next: {when}', { when: nextBackup }) }}</div>
					<!-- scheduled tasks wait until its report is closed: said here in words, opened from the attention list (no control inside a card that is one) -->
					<div v-if="rebuildOpen" class="card-foot">{{ cloneOpen ? $t('A clone of a box is open.') : $t('A rebuild of this box is open.') }}</div>
				</template>
			</div>
		</div>
	</div>
</template>

<script>
import { topApps } from './appUsage.js'
import { percent } from './healthTiles.js'
import { latest, localNumber, shortSize } from './metricCards.js'
import { pickByKey } from './netInterface.js'
import { shownDrives } from './shownDevices.js'
import Sparkline from './Sparkline.vue'

const ALERT = 90
const MAX_BARS = 32
const ICONS = { cpu: 'cpu-64-bit', mem: 'expansion-card-variant', storage: 'harddisk', net: 'swap-vertical', gpu: 'expansion-card', backup: 'backup-restore' }

// The five cards on top of the beta home. HealthStrip gives the figures and the curves; null for what the account may not read.
export default {
	name: 'MetricCards',
	components: { Sparkline },
	props: {
		// the utilization's sys_cpu, sys_mem, sys_disk; cpu null leaves out the four cards of the box
		cpu: { type: Object, default: null },
		mem: { type: Object, default: null },
		disk: { type: Object, default: null },
		// HealthStrip's drives: every disk and ZFS pool with its name, role, health ('passed', 'failed' or '') and healthText
		drives: { type: Array, default: () => [] },
		// the ids the account hides from the list of the drives: the card's figures and alerts keep every drive (CasaOS#354)
		hiddenDrives: { type: Array, default: () => [] },
		// the CPU's power between two samples, null on a box without the counter
		watts: { type: Number, default: null },
		// bytes per second down and up, null before a second sample
		speed: { type: Object, default: null },
		iface: { type: String, default: '' },
		// the box's network cards by name, and the one picked ('' for Automatic): two or more give the Network card its menu
		interfaces: { type: Array, default: () => [] },
		pick: { type: String, default: '' },
		// the graphics cards as the core sends them (two at most); null or empty leaves the card out
		gpu: { type: Array, default: null },
		// the apps that were given the card, [{ id, title }]; null while unknown leaves the line out
		gpuApps: { type: Array, default: null },
		// backupTile(runs); null leaves the backup card out
		backup: { type: Object, default: null },
		backupChip: { type: Object, default: null },
		// what runs now: { title, detail, percent }, percent null before the figures
		running: { type: Object, default: null },
		rebuildOpen: { type: Boolean, default: false },
		cloneOpen: { type: Boolean, default: false },
		// backupDays(runs)
		days: { type: Array, default: () => [] },
		nextBackup: { type: String, default: '' },
		curves: { type: Object, default: () => ({ cpu: [], mem: [], rx: [], tx: [], read: [], write: [], gpu: [[], []] }) },
		historyAvailable: { type: Boolean, default: false },
		canWrite: { type: Boolean, default: false },
		// which of the cards, and in which order: the home's layout. null is all five, as they come.
		only: { type: Array, default: null },
	},
	emits: ['open', 'pick'],
	data() {
		// the drive and app lists start folded at every load: nothing saved
		return { ALERT, ICONS, drivesOpen: false, appsOpen: '', apps: null }
	},
	watch: {
		appsShown(key) {
			if (!key) {
				this.closeApps()
			}
		},
	},
	beforeUnmount() {
		clearInterval(this.appsTimer)
	},
	computed: {
		shown() {
			return this.only ? this.only.filter(key => this.readable.includes(key)) : this.readable
		},
		readable() {
			return [...(this.cpu ? ['cpu', 'mem', 'storage', 'net'] : []), ...(this.cpu && this.gpu?.length ? ['gpu'] : []), ...(this.backup ? ['backup'] : [])]
		},
		// the card whose apps are listed, '' once the layout took it away
		appsShown() {
			return this.shown.includes(this.appsOpen) ? this.appsOpen : ''
		},
		// not the cards as they come: the layout hid one, moved one away, or changed the order
		chosen() {
			return this.shown.join() !== this.readable.join()
		},
		// Intl wants fr-fr, the interface says fr_fr
		locale() {
			return this.$i18n?.locale?.replace('_', '-')
		},
		titles() {
			return { cpu: 'CPU', mem: this.$t('Memory'), storage: this.$t('Storage'), net: this.$t('Network'), gpu: this.$t('Graphics card'), backup: this.$t('Backups') }
		},
		subs() {
			return {
				cpu: [this.cores > 0 ? this.$t(this.cores === 1 ? '{count} core' : '{count} cores', { count: this.cores }) : '', this.frequency].filter(Boolean).join(' · '),
				mem: this.mem?.total ? this.size(this.mem.total) : '',
				storage: this.disk?.size ? this.size(this.disk.size) : '',
				net: this.iface,
				gpu: this.gpuCards.length === 1 ? this.gpuCards[0].name : '',
			}
		},
		chips() {
			// two keys: French and Portuguese give the load and the memory a gender each
			const high = key => ({ level: 'danger', text: this.$t(key) })
			return { cpu: this.alert.cpu ? high('High (load)') : null, mem: this.alert.mem ? high('High (memory)') : null, storage: this.storageChip, backup: this.backupChip }
		},
		cpuPercent() {
			return Math.round(Number(this.cpu?.percent) || 0)
		},
		memPercent() {
			return Math.round(Number(this.mem?.usedPercent) || 0)
		},
		diskPercent() {
			return percent(this.disk?.used, this.disk?.size)
		},
		alert() {
			return { cpu: this.cpuPercent > ALERT, mem: this.memPercent > ALERT, storage: this.diskPercent > ALERT || this.failedDrives.length > 0 }
		},
		listedDrives() {
			return shownDrives(this.drives, this.hiddenDrives, { id: drive => drive.ids || drive.id, keep: drive => drive.health === 'failed' || drive.role === 'system' })
		},
		failedDrives() {
			return this.drives.filter(drive => drive.health === 'failed')
		},
		// the fullest drive past ALERT other than the system disk, whose figure is the card's own
		fullDrive() {
			const full = this.drives.filter(drive => drive.role !== 'system' && drive.percent > ALERT)
			return full.length ? full.reduce((a, b) => (b.percent > a.percent ? b : a)) : null
		},
		driveReason() {
			const failed = this.failedDrives[0]
			if (failed) {
				return `${failed.name} ${failed.healthText || this.$t('Damage')}`
			}
			return this.fullDrive ? this.$t('{name} {percent} % full', { name: this.fullDrive.name, percent: this.fullDrive.percent }) : ''
		},
		// the line starts with the drive's name in every language: the name may be cut, what is said of it may not
		reasonParts() {
			const name = (this.failedDrives[0] || this.fullDrive)?.name || ''
			const at = this.driveReason.startsWith(name) ? name.length : this.driveReason.length
			return [this.driveReason.slice(0, at), this.driveReason.slice(at)]
		},
		storageChip() {
			const count = this.failedDrives.length
			if (count) {
				return { level: 'danger', text: this.$t(count === 1 ? '{count} disk failed' : '{count} disks failed', { count }) }
			}
			if (this.diskPercent > ALERT || this.fullDrive) {
				return { level: 'danger', text: this.$t('Almost full') }
			}
			// a drive without a SMART word (USB, an unknown pool) neither vouches nor accuses
			const known = this.drives.filter(drive => drive.health)
			return known.length && known.every(drive => drive.health === 'passed') ? { level: 'ok', text: this.$t('Healthy') } : null
		},
		// several cards live on one page (the row, the side column): an id of each its own
		driveListId() {
			return `drive-list-${this.$.uid}`
		},
		// with a list, its button says the count; one drive says it here, a pool is no disk
		diskCount() {
			return this.drives.length === 1 && this.drives[0].role !== 'zfs' ? this.$t('{count} disk', { count: 1 }) : ''
		},
		frequency() {
			const mhz = Number(this.cpu?.freq)
			if (!(mhz > 0)) {
				return ''
			}
			return mhz >= 1000 ? `${this.number(mhz / 1000, 1)} GHz` : `${this.number(Math.round(mhz), 0)} MHz`
		},
		// what the box does not measure is left out, not shown as 0; a narrow no-break space before °C
		cpuFigures() {
			const temperature = Number(this.cpu?.temperature) || 0
			return [this.watts === null ? '' : `${this.number(this.watts, 1)} W`, temperature ? `${this.number(temperature, 0)}\u202F°C` : ''].filter(Boolean).join(' · ')
		},
		gpuCards() {
			return (this.gpu || []).slice(0, 2)
		},
		// one line per card that reads, as the network's two: the curve of a card is the one at its index
		gpuLines() {
			return this.gpuCards.filter(this.gpuReads).map(item => ({ points: this.curves.gpu?.[item.index] || [], label: this.gpuShort(item), tone: this.gpuTone(item), fill: item.index !== 1 }))
		},
		// what a card does not measure is left out, as for the CPU
		gpuFigures() {
			const item = this.gpuCards[0] || {}
			return [Number.isFinite(item.power) ? `${this.number(item.power, 1)} W` : '', Number.isFinite(item.temperature) ? `${this.number(item.temperature, 0)}\u202F°C` : ''].filter(Boolean).join(' · ')
		},
		// "given to", not "used by": the app has the card, it may be idle. Two names, then a count; all of them in the title.
		gpuGiven() {
			if (!this.gpuApps || !this.gpuCards.some(this.gpuReads)) {
				return null
			}
			const titles = this.gpuApps.map(app => app.title)
			if (!titles.length) {
				return { text: this.$t('No app has it'), title: '' }
			}
			const more = titles.length > 2 ? ` +${titles.length - 2}` : ''
			return { text: this.$t('Given to: {apps}', { apps: titles.slice(0, 2).join(', ') + more }), title: titles.join(', ') }
		},
		// the engines first, then what the card measures besides: one line
		gpuFoot() {
			return [this.gpuEngines(this.gpuCards[0] || {}), this.gpuFigures].filter(Boolean).join(' · ')
		},
		perCore() {
			return Array.isArray(this.cpu?.per_core) ? this.cpu.per_core.filter(Number.isFinite) : []
		},
		// logical processors: as many as bars when the core sends them
		cores() {
			return this.perCore.length || Number(this.cpu?.num) || 0
		},
		// past MAX_BARS the cores go in groups, each bar their average, so a bar stays a few pixels wide
		coreBars() {
			const size = Math.ceil(this.perCore.length / MAX_BARS)
			const bars = []
			for (let i = 0; i < this.perCore.length; i += size) {
				const group = this.perCore.slice(i, i + size)
				bars.push({ label: group.length > 1 ? `${i + 1}–${i + group.length}` : `${i + 1}`, v: group.reduce((a, b) => a + b, 0) / group.length })
			}
			return bars
		},
		perCoreLabel() {
			return this.coreBars.map(bar => `${bar.label}: ${Math.round(bar.v)} %`).join(', ')
		},
		memFree() {
			const m = this.mem || {}
			return Number.isFinite(m.available) ? m.available : (m.total || 0) - (m.used || 0)
		},
		diskFree() {
			const d = this.disk || {}
			return Number.isFinite(d.avail) ? d.avail : Math.max(0, (d.size || 0) - (d.used || 0))
		},
		diskSpeed() {
			const read = latest(this.curves.read || [])
			const write = latest(this.curves.write || [])
			if (!this.historyAvailable || read === null || write === null) {
				return null
			}
			return { read: `${this.size(read)}/s`, write: `${this.size(write)}/s` }
		},
		netLines() {
			return [
				{ points: this.curves.rx || [], label: this.$t('Received'), tone: 'primary', fill: true },
				{ points: this.curves.tx || [], label: this.$t('Sent'), tone: 'secondary' },
			]
		},
		// sparkPath draws nothing at a max of 0
		netMax() {
			return Math.max(1, ...this.netLines.flatMap(l => l.points.map(p => p.v)).filter(Number.isFinite))
		},
		// a failed last run is dated as the failure: the good date would read as a recent success
		lastWhen() {
			const b = this.backup || {}
			// an app that failed among good ones leaves the last good copy as the date: the foot names the failure
			const at = b.status === 'failed' && !b.partial ? (b.tried || b.at) : b.at
			// a stopped run with no good copy before it is no "last one": the chip says it was stopped
			return b.status === 'none' || (b.status === 'stopped' && b.good === false) || !at ? '' : this.when(at)
		},
	},
	methods: {
		pickByKey,
		appListId(key) {
			return `app-list-${key}-${this.$.uid}`
		},
		// read only while a list is open, as the classic widget does
		closeApps() {
			clearInterval(this.appsTimer)
			this.appsOpen = ''
		},
		toggleApps(key) {
			const open = this.appsOpen !== key
			this.closeApps()
			if (open) {
				this.appsOpen = key
				this.readApps()
				this.appsTimer = setInterval(this.readApps, 2000)
			}
		},
		readApps() {
			this.$api.container.getHardwareUsage().then((res) => {
				const { cpu, mem } = topApps(res.data.data)
				// an app with no memory figure is left out, as the classic widget does
				this.apps = { cpu, mem: mem.filter(app => app.usage > 0) }
			}).catch(() => {
				// false: nothing was ever read, which is not "no app"
				this.apps ||= false
			})
		},
		size(bytes) {
			return shortSize(bytes, this.locale)
		},
		number(value, digits) {
			return localNumber(value, this.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
		},
		// the year is left out: the 7 days below say how recent it is, and it would wrap the line
		when(at) {
			return new Date(at).toLocaleString(this.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
		},
		// a card with a load to show; the others get their state in words
		gpuReads(item) {
			return item.state === 'ok' && Number.isFinite(item.load)
		},
		gpuState(item) {
			return { reserved: this.$t('Reserved for virtual machines'), asleep: this.$t('Asleep') }[item.state] || this.$t('No measure available')
		},
		gpuUsage(item) {
			return Number.isFinite(item.memory_used) && Number.isFinite(item.memory_total) ? `${this.size(item.memory_used)} / ${this.size(item.memory_total)}` : ''
		},
		// the figures of one row; a card that is ok keeps its temperature even with no load to read
		gpuRow(item) {
			const temperature = item.state === 'ok' ? this.gpuTemperature(item) : ''
			if (this.gpuReads(item)) {
				return [`${Math.round(item.load)} % ${this.$t('load')}`, this.gpuUsage(item), temperature].filter(Boolean).join(' · ')
			}
			return [this.gpuState(item), temperature].filter(Boolean).join(' · ')
		},
		gpuTemperature(item) {
			return Number.isFinite(item.temperature) ? `${this.number(item.temperature, 0)}\u202F°C` : ''
		},
		// the tone of the card's line in the curve, and of its marker in the row
		gpuTone(item) {
			return item.index === 1 ? 'secondary' : 'primary'
		},
		gpuShort(item) {
			return (item.name || '').replace(/^(NVIDIA|AMD|Intel(\(R\))?)\s+/i, '')
		},
		// video first; an engine the box does not measure is left out with its word
		gpuEngines(item) {
			return [
				Number.isFinite(item.load_video) ? this.$t('Video {value}', { value: `${Math.round(item.load_video)} %` }) : '',
				Number.isFinite(item.load_3d) ? this.$t('3D {value}', { value: `${Math.round(item.load_3d)} %` }) : '',
			].filter(Boolean).join(' · ')
		},
		clamp(v) {
			return Math.min(100, Math.max(0, v))
		},
		tone(key) {
			return this.alert[key] ? 'danger' : 'primary'
		},
		// a curve with a point to draw; without the history there is neither curve nor word
		drawn(points) {
			return this.historyAvailable && (points || []).some(p => Number.isFinite(p?.v))
		},
		// a local YYYY-MM-DD: new Date('2026-12-02') would be UTC midnight, the day before west of Greenwich
		localDay(date) {
			const [y, m, d] = date.split('-').map(Number)
			return new Date(y, m - 1, d)
		},
		dayLabel({ date, state }) {
			const day = this.localDay(date).toLocaleDateString(this.locale, { weekday: 'short', day: 'numeric', month: 'short' })
			const word = { ok: this.$t('Backed up'), failed: this.$t('Backup failed'), none: this.$t('No backup'), unknown: this.$t('Not known') }[state]
			return `${day}: ${word}`
		},
		dayMark({ date }) {
			return this.localDay(date).toLocaleDateString(this.locale, { weekday: 'narrow' })
		},
		hasPicker(key) {
			return key === 'net' && this.interfaces.length > 1
		},
		open(key) {
			if (this.canWrite) {
				this.$emit('open', key)
			}
		},
	},
}
</script>

<style lang="scss" scoped>
// one alert colour for figures, bars and curves: the strip's red for text on the wallpaper
$alert: #ff9d9d;
// the curves are on the dark glass in both themes: fixed light colours, not the theme's chart tokens (Sparkline keeps those elsewhere)
$line-primary: #93c5fd;
$line-secondary: #fcd34d;
$muted: rgba(249, 250, 251, 0.78);

// three then two below 1440 px, five in a row from there (the board was drawn at 1440 with the side column); one column on a phone
.metric-cards {
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
	gap: 0.75rem;
	margin-bottom: 1rem;
	align-items: stretch;

	@media (min-width: 1440px) {
		grid-template-columns: repeat(5, minmax(0, 1fr));
	}

	@include mobile {
		grid-template-columns: minmax(0, 1fr);
	}

	// fewer cards, or another order, than the five as they come: the row is shared out evenly, a card alone has the width
	&.is-chosen {
		grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));

		.metric-card,
		.metric-card.card-net,
		.metric-card.card-backup,
		.metric-card.card-gpu:last-child {
			grid-column: auto;
		}
	}

	// six cards (the graphics card with the five): two rows of three, below and above 1440 px
	&.is-six {
		grid-template-columns: repeat(6, minmax(0, 1fr));

		.metric-card,
		.metric-card.card-net,
		.metric-card.card-backup {
			grid-column: span 2;
		}

		@include mobile {
			grid-template-columns: minmax(0, 1fr);

			.metric-card,
			.metric-card.card-net,
			.metric-card.card-backup {
				grid-column: auto;
			}
		}
	}
}

.metric-card {
	grid-column: span 2;
	min-width: 0;
	margin-bottom: 0;

	&.card-net,
	&.card-backup {
		grid-column: span 3;
	}

	// five cards ending on the graphics card (no backup): net and gpu fill the last row of six columns
	&.card-gpu:last-child {
		grid-column: span 3;
	}

	@media (min-width: 1440px) {
		&,
		&.card-net,
		&.card-backup,
		&.card-gpu:last-child {
			grid-column: auto;
		}
	}

	@include mobile {
		&,
		&.card-net,
		&.card-backup,
		&.card-gpu:last-child {
			grid-column: auto;
		}
	}

	:deep(.sparkline .tone-danger),
	.arrow.tone-danger {
		color: $alert;
	}

	:deep(.sparkline .tone-primary),
	.arrow.tone-primary,
	.gpu-dot.tone-primary {
		color: $line-primary;
	}

	:deep(.sparkline .tone-secondary),
	.arrow.tone-secondary,
	.gpu-dot.tone-secondary {
		color: $line-secondary;
	}

	:deep(.sparkline) {
		height: 2.25rem;
	}

	.widget-content {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.875rem 1rem;
	}

	&.is-clickable {
		cursor: pointer;

		&:focus-visible {
			outline: 2px solid #fff;
			outline-offset: 2px;
		}
	}
}

.card-head {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	min-height: 1.5rem;
	font-size: 0.75rem;
}

.card-tile {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 1.5rem;
	height: 1.5rem;
	border-radius: 0.5rem;
	background: rgba(255, 255, 255, 0.1);
}

.card-title {
	flex: 1;
	min-width: 0;
	font-weight: 600;
}

// the card name is the long one: it takes the ellipsis, the title stays whole
.card-gpu .card-title {
	flex: 1 0 auto;
}

.card-sub {
	color: $muted;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.card-open {
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	font: inherit;
	cursor: pointer;

	&:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 2px;
	}
}

.card-pick {
	min-width: 0;
	color: $muted;
}

// the look of the side panels' chips
.card-chip {
	flex-shrink: 0;
	height: 1.375rem;
	padding: 0 0.5625rem;
	border-radius: 0.6875rem;
	background: rgba(255, 255, 255, 0.1);
	font-weight: 600;
	line-height: 1.375rem;
	white-space: nowrap;

	&.is-ok {
		background: rgba(34, 197, 94, 0.16);
		color: #4ade80;
	}

	&.is-warning {
		background: rgba(245, 158, 11, 0.18);
		color: #fbbf24;
	}

	&.is-danger {
		background: rgba(239, 68, 68, 0.18);
		color: #fca5a5;
	}

	&.is-info {
		background: rgba(59, 130, 246, 0.18);
		color: #93c5fd;
	}
}

.card-value {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 0 0.5rem;
	min-width: 0;

	b {
		font-size: 1.375rem;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}

	// a date, an app's name or "No backup yet": wrapped rather than cut
	b.card-when {
		font-size: 1.125rem;
		line-height: 1.47;
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.is-alert & b {
		color: $alert;
	}
}

.card-word {
	font-size: 0.75rem;
	color: $muted;
	white-space: nowrap;
}

.spark-empty {
	display: flex;
	align-items: center;
	min-height: 2.25rem;
	padding: 0 0.5rem;
	border: 1px dashed rgba(255, 255, 255, 0.22);
	border-radius: 0.5rem;
	font-size: 0.6875rem;
	line-height: 1.25;
	color: $muted;
}

.card-bar {
	height: 6px;
	border-radius: 3px;
	background: rgba(255, 255, 255, 0.2);
	overflow: hidden;

	&.is-thin {
		height: 4px;
	}

	div {
		height: 100%;
		background: #fff;

		&.is-alert {
			background: $alert;
		}
	}
}

.card-foot {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	justify-content: space-between;
	gap: 0.25rem 0.5rem;
	min-width: 0;
	font-size: 0.75rem;
	color: rgba(249, 250, 251, 0.85);
}

.drive-list {
	display: flex;
	flex-direction: column;
	gap: 0.375rem;
	margin: 0.25rem 0 0;
	padding: 0;
	list-style: none;

	li {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		min-width: 0;
	}

	.card-bar span {
		display: block;
		height: 100%;
		background: #fff;

		&.is-alert {
			background: $alert;
		}
	}
}

.drive-line {
	display: flex;
	justify-content: space-between;
	gap: 0.5rem;
	min-width: 0;
	font-size: 0.75rem;
}

// no wrap: a long name is cut, the button stays beside it
.storage-foot {
	flex-wrap: nowrap;

	.card-reason {
		display: flex;
	}

	// its leading space is part of it
	.reason-state {
		flex-shrink: 0;
		white-space: pre;
	}
}

// the padding is taken back by the margin: a taller target in a line no taller
.drives-toggle,
.apps-toggle {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	margin: -0.1875rem -0.25rem;
	padding: 0.1875rem 0.25rem;
	border: 0;
	border-radius: 0.25rem;
	background: none;
	font-family: inherit;
	line-height: inherit;
	cursor: pointer;

	&:hover {
		color: #fff;
	}

	&:focus-visible {
		outline: 2px solid #fff;
	}
}

.app-list {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	margin: 0.25rem 0 0;
	padding: 0;
	list-style: none;
	font-size: 0.75rem;

	li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	img {
		width: 1rem;
		height: 1rem;
		flex-shrink: 0;
	}

	.card-word {
		margin-left: auto;
		flex-shrink: 0;
	}
}

// one line, the whole text on hover
.card-reason,
.reason-name,
.drive-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

// the bars at the left, the watts and the temperature at the right; past 12 cores the bars take the line
// wraps: 12 core bars, the figures and the apps' button do not all fit on one line
.cpu-foot {
	flex-wrap: wrap;
	margin-top: auto;

	&.is-wide {
		flex-wrap: wrap;

		.core-bars {
			flex-basis: 100%;
		}
	}
}

.core-bars {
	display: flex;
	// beside the figures the bars keep their 8 px: up to 12 of them fit
	flex-shrink: 0;
	gap: 3px;
	min-width: 0;
	height: 1.125rem;
}

.core-bar {
	display: flex;
	// a width, not a flex-basis: the row's own width is worked out from it
	flex: 0 1 auto;
	align-items: flex-end;
	width: 8px;
	min-width: 2px;
	border-radius: 2px;
	background: rgba(255, 255, 255, 0.22);
	overflow: hidden;

	span {
		width: 100%;
		border-radius: 2px;
		background: $line-primary;
		opacity: 0.85;

		&.is-alert {
			background: $alert;
			opacity: 1;
		}
	}
}

.gpu-rows {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
}

.gpu-row {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 0.5rem;
	min-width: 0;
	font-size: 0.75rem;
}

.gpu-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.gpu-figures {
	flex-shrink: 0;
	white-space: nowrap;
	color: $muted;
}

.cpu-figures {
	white-space: nowrap;
}

.day-row {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 0.25rem;
}

.day-marks {
	margin-top: -0.25rem;
	font-size: 0.625rem;
	color: rgba(249, 250, 251, 0.7);
	text-align: center;
}

.day-block {
	box-sizing: border-box;
	height: 0.625rem;
	border-radius: 3px;
	background: rgba(255, 255, 255, 0.14);

	&.is-ok {
		background: #48c78e;
	}

	// hatched as well as red: the colour is not the only sign
	&.is-failed {
		background: repeating-linear-gradient(135deg, $alert 0 4px, #7f1d1d 4px 7px);
	}

	// unknown: no record reaches back that far, outlined rather than filled
	&.is-unknown {
		background: transparent;
		border: 1px dashed rgba(255, 255, 255, 0.45);
	}
}
</style>

<!-- the menu of the network cards: this home's Network card here, and its compact tile in HealthStrip, which imports this file -->
<style lang="scss">
.iface-picker {
	max-width: 100%;

	.iface-trigger {
		display: flex;
		align-items: center;
		gap: 0.125rem;
		max-width: 100%;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	.iface-name {
		max-width: 8rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.dropdown-menu {
		z-index: 40;
		min-width: 9rem;
	}

	.dropdown-content {
		border: 1px solid rgba(255, 255, 255, 0.08);
		border-radius: 0.75rem;
		background: rgba(11, 18, 32, 0.95);
		backdrop-filter: blur(18px);
	}

	// Bulma 1 paints a.dropdown-item with the scheme's (white) surface
	.dropdown-item {
		// Bulma keeps 3rem free at the right of a link item: a 15-character name would widen the menu past a phone's tile
		padding-right: 1rem;
		background: transparent;
		color: #f1f5f9;
		font-size: 0.8125rem;
		text-transform: none;

		&:hover,
		&.is-active {
			background: rgba(255, 255, 255, 0.14);
		}
	}
}
</style>
