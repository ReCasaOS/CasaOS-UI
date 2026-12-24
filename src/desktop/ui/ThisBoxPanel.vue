<template>
	<section :aria-label="$t('This box')" class="dk-box dk-glass" :class="{ 'is-stale': stats.stale }" @click.stop @contextmenu.stop>
		<div class="dk-box-head">
			<span class="dk-box-title">{{ $t('This box') }}</span>
			<button ref="customise" :aria-expanded="String(customizing)" :aria-label="$t('Customise this panel')" class="dk-box-btn dk-hover" type="button" @click="customizing = !customizing">
				<svg aria-hidden="true" height="16" viewBox="0 0 24 24" width="16"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" /><circle cx="16" cy="7" fill="none" r="2" stroke="currentColor" stroke-width="1.8" /><circle cx="10" cy="17" fill="none" r="2" stroke="currentColor" stroke-width="1.8" /></svg>
			</button>
			<button :aria-label="$t('Open Task Manager')" class="dk-box-btn dk-hover" type="button" @click="$emit('openMonitor')">
				<svg aria-hidden="true" height="16" viewBox="0 0 24 24" width="16"><path d="M14 4h6v6M20 4l-8 8M18 14v6H4V6h6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" /></svg>
			</button>
		</div>

		<div v-if="customizing" ref="custom" :aria-label="$t('Customise this panel')" class="dk-box-custom dk-glass" role="dialog" @keydown.esc.stop="closeCustom">
			<div class="dk-box-custom-title">
				{{ $t('Show on this panel') }}
			</div>
			<label v-for="part in partList" :key="part.key" class="dk-box-check">
				<input :checked="parts[part.key]" type="checkbox" @change="toggle(part.key, $event.target.checked)">
				{{ $t(part.label) }}
			</label>
			<!-- the drives to show, for the desktop and the dashboard alike; a drive that reports a fault is shown whatever is ticked here -->
			<template v-if="stats.disks && stats.disks.length">
				<div class="dk-box-custom-title dk-box-custom-sub">
					{{ $t('Drives shown') }}
				</div>
				<div v-for="disk in stats.disks" :key="disk.name" class="dk-box-check dk-box-drive-edit">
					<label>
						<input :checked="!isHidden(disk)" data-drive type="checkbox" @change="showDrive(disk, $event.target.checked)">
						<template v-if="editing !== disk.name">{{ nameOf(disk) }}</template>
					</label>
					<input v-if="editing === disk.name" v-model="draft" :aria-label="$t('Name of this drive')" data-drive-name :maxlength="DRIVE_NAME_MAX" :placeholder="driveLabel(disk, {}, shared)" type="text" @blur="nameDrive(disk)" @keydown.enter.prevent="nameDrive(disk)" @keydown.esc.stop.prevent="editing = ''">
					<button v-else-if="!isSystemDrive(disk)" :aria-label="$t('Rename {name}', { name: nameOf(disk) })" :title="$t('Rename')" data-drive-edit type="button" @click="editDrive(disk)">
						<b-icon icon="pencil-outline" size="is-small" />
					</button>
				</div>
				<div class="dk-box-custom-title">
					{{ $t('A drive that reports a fault is shown even when hidden.') }}
				</div>
			</template>
		</div>

		<HealthDot v-if="health" :health="health" />

		<template v-if="sample">
			<!-- the three figures people look for first, each a ring that fills -->
			<div v-if="rings.length" class="dk-box-rings">
				<div v-for="ring in rings" :key="ring.key" class="dk-ring">
					<div class="dk-ring-dial">
						<svg aria-hidden="true" height="84" viewBox="0 0 84 84" width="84">
							<circle class="dk-ring-track" cx="42" cy="42" fill="none" r="35" stroke-width="7" />
							<circle class="dk-ring-fill" :class="`is-${ring.key}`" cx="42" cy="42" fill="none" r="35" stroke-linecap="round" :stroke-dasharray="`${ring.arc} 220`" stroke-width="7" />
						</svg>
						<div class="dk-box-big">
							{{ ring.percent }}%
						</div>
					</div>
					<div class="dk-ring-name">
						{{ $t(ring.name) }}
					</div>
					<div class="dk-box-dim">
						{{ ring.sub }}
					</div>
				</div>
			</div>

			<div v-for="(gpu, at) in shownGpus" :key="gpu.index" class="dk-box-bar">
				<div class="dk-box-row">
					<span>{{ gpuName(gpu, at) }}</span>
					<span class="dk-box-dim">{{ Math.round(gpu.load) }}%<template v-if="gpu.temperature != null">, {{ Math.round(gpu.temperature) }} °C</template></span>
				</div>
				<div class="dk-meter"><span class="is-accent" :style="{ width: `${clamp(gpu.load)}%` }"></span></div>
			</div>

			<!-- the apps given the graphics card are the box's, not one card's -->
			<div v-if="shownGpus.length && gpuApps.length" class="dk-box-dim">
				{{ $t('GPU, used by {apps}', { apps: gpuApps.join(', ') }) }}
			</div>

			<div v-if="parts.drives && drives.length" class="dk-box-drives">
				<div v-for="disk in drives" :key="disk.name" class="dk-box-row">
					<span class="dk-box-drive-name">{{ nameOf(disk) }}</span>
					<span :class="disk.status === 'failed' ? 'dk-box-bad' : 'dk-box-dim'">
						{{ $t(DRIVE_WORDS[disk.status] || DRIVE_WORDS.unavailable) }}<template v-if="disk.temperature != null">, {{ Math.round(disk.temperature) }} °C</template>
					</span>
				</div>
			</div>

			<div v-if="parts.net" class="dk-box-net">
				<NetCardSelect :net="sample.net" />
				<span><span class="dk-box-dim">{{ $t('Receive') }}</span> {{ speed(stats.speed && stats.speed.down) }}</span>
				<span><span class="dk-box-dim">{{ $t('Send') }}</span> {{ speed(stats.speed && stats.speed.up) }}</span>
			</div>

			<div v-if="parts.top && topApps.length" class="dk-box-top">
				<div class="dk-box-dim">
					{{ $t('Using the most memory') }}
				</div>
				<div v-for="app in topApps.slice(0, 3)" :key="app.name" class="dk-box-row">
					<span>{{ app.title }}</span>
					<span class="dk-box-num">{{ bytes(app.memory) }}</span>
				</div>
			</div>
		</template>
		<p v-else class="dk-box-dim">
			{{ $t('Reading the box…') }}
		</p>
	</section>
</template>

<script>
// The "This box" panel of the desktop: the parts each account chose, from the stats source.
import { cleanDriveName, DRIVE_NAME_MAX, driveIds, driveKey, driveLabel, duplicateSerials, isSystemDrive, shownDrives } from '@/components/dashboard/shownDevices'
import { formatBytes, formatSpeed } from '../stats/format'
import HealthDot from './HealthDot.vue'
import NetCardSelect from './NetCardSelect.vue'

const PARTS = [
	{ key: 'cpu', label: 'CPU' },
	{ key: 'gpu', label: 'GPU' },
	{ key: 'ram', label: 'RAM' },
	{ key: 'disks', label: 'Storage' },
	{ key: 'drives', label: 'Drives' },
	{ key: 'net', label: 'Network' },
	{ key: 'top', label: 'Top apps' },
]

const DRIVE_WORDS = { passed: 'Healthy', failed: 'Replace soon', unavailable: 'No health report' }

export default {
	name: 'ThisBoxPanel',
	components: { HealthDot, NetCardSelect },
	props: {
		stats: { type: Object, required: true },
		parts: { type: Object, required: true },
		hiddenDrives: { type: Array, default: () => [] }, // the ids the account hides (CasaOS#354)
		driveNames: { type: Object, default: () => ({}) }, // what the account called its drives, by id
		topApps: { type: Array, default: () => [] }, // [{ name, title, memory }]
		gpuApps: { type: Array, default: () => [] },
		health: { type: Object, default: null }, // stats/health.js // titles of the apps given the graphics card
	},
	emits: ['parts', 'hiddenDrives', 'driveName', 'openMonitor'],
	data() {
		return { customizing: false, partList: PARTS, DRIVE_WORDS, DRIVE_NAME_MAX, editing: '', draft: '' }
	},
	computed: {
		// CPU, memory and storage as rings: what each is at, and one line under it
		rings() {
			const sample = this.sample
			if (!sample)
				return []
			const ring = (key, name, percent, sub) => {
				const p = this.clamp(percent)
				return { key, name, percent: Math.round(p), arc: (2 * Math.PI * 35 * p / 100).toFixed(1), sub }
			}
			const list = []
			if (this.parts.cpu)
				list.push(ring('cpu', 'CPU', sample.cpu.percent, sample.cpu.temperature != null ? `${Math.round(sample.cpu.temperature)} °C` : ''))
			if (this.parts.ram)
				list.push(ring('ram', 'RAM', sample.mem.percent, this.$t('{used} of {total}', { used: this.bytes(sample.mem.used), total: this.bytes(sample.mem.total) })))
			if (this.parts.disks && sample.disk.size)
				list.push(ring('disk', 'Storage', sample.disk.used / sample.disk.size * 100, this.$t('{used} of {total}', { used: this.bytes(sample.disk.used), total: this.bytes(sample.disk.size) })))
			return list
		},
		sample() {
			return this.stats.sample
		},
		// the totals and the health dot keep every drive; the list leaves out the hidden ones that are well
		drives() {
			return shownDrives(this.stats.disks || [], this.hiddenDrives)
		},
		// the serials more than one drive answers: those drives are told apart by model and name too
		shared() {
			return duplicateSerials(this.stats.disks)
		},
		shownGpus() {
			return this.parts.gpu ? this.sample.gpus : []
		},
	},
	watch: {
		// the list takes the focus when it opens
		customizing(open) {
			if (open)
				this.$nextTick(() => this.$refs.custom?.querySelector('input')?.focus())
		},
	},
	methods: {
		closeCustom() {
			this.customizing = false
			this.$refs.customise?.focus()
		},
		// each card by its name; one without a name by its place, when there are several
		gpuName(gpu, at) {
			return gpu.name || (this.shownGpus.length > 1 ? `${this.$t('GPU')} ${at + 1}` : this.$t('GPU'))
		},
		bytes: formatBytes,
		speed: formatSpeed,
		clamp(value) {
			return Math.max(0, Math.min(100, Number(value) || 0))
		},
		driveLabel,
		isSystemDrive,
		nameOf(disk) {
			return driveLabel(disk, this.driveNames, this.shared)
		},
		isHidden(disk) {
			return this.hiddenDrives.some(id => driveIds(disk, this.shared).includes(id))
		},
		// the id of an older form is dropped for the key of today
		showDrive(disk, on) {
			const ids = driveIds(disk, this.shared)
			const rest = this.hiddenDrives.filter(one => !ids.includes(one))
			this.$emit('hiddenDrives', on ? rest : [...rest, driveKey(disk, this.shared)])
		},
		editDrive(disk) {
			this.draft = driveIds(disk, this.shared).map(id => this.driveNames[id]).find(Boolean) || ''
			this.editing = disk.name
			this.$nextTick(() => this.$refs.custom?.querySelector('[data-drive-name]')?.focus())
		},
		// empty brings the automatic name back
		nameDrive(disk) {
			if (this.editing !== disk.name)
				return
			this.editing = ''
			this.$emit('driveName', { key: driveKey(disk, this.shared), ids: driveIds(disk, this.shared), name: cleanDriveName(this.draft) })
		},
		toggle(key, on) {
			this.$emit('parts', { ...this.parts, [key]: on })
		},
	},
}
</script>

<style scoped>
.dk-box {
	position: absolute;
	top: 298px;
	right: 64px;
	z-index: 5;
	width: 356px;
	/* on a short screen the panel ends above the taskbar and scrolls */
	max-height: calc(100% - 298px - 68px);
	overflow-y: auto;
	box-sizing: border-box;
	padding: 16px 20px 18px;
	display: flex;
	flex-direction: column;
	gap: 14px;
	border-radius: 16px;
	background: rgb(var(--dk-panel) / 0.62);
	box-shadow: none;
}

.dk-box.is-stale .dk-box-big,
.dk-box.is-stale .dk-meter span {
	opacity: 0.45;
}

.dk-box-head {
	display: flex;
	align-items: center;
	gap: 4px;
	/* on a touch screen the panel is moved by its head; the rest of it scrolls (DesktopRoot.blockDown) */
	touch-action: none;
}

.dk-box-title {
	flex: 1;
	font-weight: 500;
	font-size: 15px;
}

.dk-box-btn {
	width: 32px;
	height: 32px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 8px;
	background: transparent;
	color: var(--dk-text-2);
}

.dk-box-custom {
	/* inside the panel, under its title: the panel scrolls, and what scrolls cuts off anything outside it */
	position: absolute;
	top: 52px;
	left: 12px;
	right: 12px;
	z-index: 2;
	box-sizing: border-box;
	padding: 14px 16px;
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px 12px;
	border-radius: 12px;
	background: rgb(var(--dk-panel) / 0.97);
}

.dk-box-custom-title {
	grid-column: 1 / -1;
	font-size: 12.5px;
	color: var(--dk-secondary);
}

.dk-box-custom-sub {
	margin-top: 4px;
}

.dk-box-check {
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 28px;
	font-size: 13px;
	cursor: pointer;
}

.dk-box-check input[type='checkbox'] {
	width: 16px;
	height: 16px;
	margin: 0;
	accent-color: var(--dk-accent);
}

/* a drive takes the whole row of the parts' grid: the checkbox and the name share a label, the pencil and the field of a new name sit beside it */
.dk-box-drive-edit {
	grid-column: 1 / -1;
}

.dk-box-drive-edit label {
	display: flex;
	flex: 0 1 auto;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.dk-box-drive-edit input[type='text'] {
	flex: 1;
	min-width: 0;
	font-size: 13px;
}

.dk-box-drive-edit button {
	margin-left: auto;
	flex: none;
	padding: 2px 4px;
	border: 0;
	background: none;
	color: var(--dk-secondary);
	cursor: pointer;
}

.dk-box-rings {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 10px;
}

.dk-ring {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 5px;
	text-align: center;
}

.dk-ring-dial {
	position: relative;
	width: 84px;
	height: 84px;
}

.dk-ring-dial svg {
	transform: rotate(-90deg);
}

.dk-ring-track {
	stroke: rgb(var(--dk-ink) / 0.12);
}

.dk-ring-fill {
	stroke: var(--dk-accent);
	transition: stroke-dasharray 0.5s ease;
}

/* told apart by lightness as well as hue */
.dk-ring-fill.is-ram {
	stroke: #7fb7ff;
}

.dk-ring-fill.is-disk {
	stroke: var(--dk-ok);
}

.dk-box-big {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 19px;
	font-weight: 500;
	font-variant-numeric: tabular-nums;
}

.dk-ring-name {
	font-size: 13px;
}

@media (prefers-reduced-motion: reduce) {
	.dk-ring-fill {
		transition: none;
	}
}

.dk-box-dim {
	font-size: 12.5px;
	color: var(--dk-secondary);
}

.dk-box-row {
	display: flex;
	justify-content: space-between;
	gap: 10px;
	font-size: 13px;
}

.dk-box-num,
.dk-box-row .dk-box-dim {
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.dk-meter {
	height: 6px;
	margin-top: 7px;
	border-radius: 6px;
	background: rgb(var(--dk-ink) / 0.12);
	overflow: hidden;
}

.dk-meter span {
	display: block;
	height: 100%;
	border-radius: 6px;
	background: var(--dk-text);
	transition: width 0.4s;
}

.dk-meter span.is-accent {
	background: var(--dk-accent);
}

.dk-box-drives {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.dk-box-drive-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.dk-box-bad {
	font-size: 12.5px;
	color: var(--dk-bad-text);
	white-space: nowrap;
}

.dk-box-net {
	display: flex;
	gap: 18px;
	font-size: 13px;
	font-variant-numeric: tabular-nums;
}

.dk-box-top {
	display: flex;
	flex-direction: column;
	gap: 7px;
	padding-top: 12px;
	border-top: 1px solid rgb(var(--dk-ink) / 0.08);
}

@media (prefers-reduced-motion: reduce) {
	.dk-meter span {
		transition: none;
	}
}

@media (max-width: 1100px) {
	.dk-box {
		display: none;
	}
}
</style>
