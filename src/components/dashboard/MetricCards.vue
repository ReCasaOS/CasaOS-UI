<template>
	<div v-if="shown.length" class="metric-cards">
		<!-- a div that acts as a button, as the compact tiles do -->
		<div v-for="key in shown"
			:key="key"
			:class="[`card-${key}`, { 'is-alert': alert[key], 'is-clickable': canWrite }]"
			:data-key="key"
			:role="canWrite ? 'button' : undefined"
			:tabindex="canWrite ? 0 : undefined"
			:title="key === 'backup' && backup.status === 'failed' ? backup.error : undefined"
			class="widget has-text-grey-100 metric-card"
			@click="open(key)"
			@keydown.enter.self.prevent="open(key)"
			@keydown.space.self.prevent="open(key)">
			<div class="blur-background"></div>
			<div class="widget-content">
				<template v-if="key === 'cpu'">
					<div class="card-head">
						<span class="card-label">CPU</span>
						<span v-if="cores > 0" class="card-sub">{{ $t('{count} cores', { count: cores }) }}</span>
					</div>
					<div class="card-value">{{ cpuPercent }} %</div>
					<Sparkline v-if="historyAvailable" :label="$t('CPU, last 15 minutes')" :lines="[{ points: curves.cpu, label: 'CPU', tone: tone('cpu') }]" />
					<div v-if="coreBars.length" :aria-label="perCoreLabel" class="core-bars" role="img">
						<span v-for="bar in coreBars" :key="bar.label" :title="`${bar.label} · ${Math.round(bar.v)} %`" class="core-bar">
							<span :class="{ 'is-alert': bar.v > ALERT }" :style="{ height: `${clamp(bar.v)}%` }"></span>
						</span>
					</div>
					<div v-if="cpuDetail" class="card-foot">{{ cpuDetail }}</div>
				</template>

				<template v-else-if="key === 'mem'">
					<div class="card-head">
						<span class="card-label">{{ $t('Memory') }}</span>
						<span v-if="mem.total" class="card-sub">{{ size(mem.total) }}</span>
					</div>
					<div class="card-value">{{ memPercent }} %</div>
					<Sparkline v-if="historyAvailable" :label="$t('Memory, last 15 minutes')" :lines="[{ points: curves.mem, label: $t('Memory'), tone: tone('mem') }]" />
					<div class="card-foot">
						<span>{{ $t('Used memory') }} <b>{{ size(mem.used) }}</b></span>
						<span>{{ $t('Free') }} <b>{{ size(memFree) }}</b></span>
					</div>
				</template>

				<template v-else-if="key === 'storage'">
					<div class="card-head">
						<span class="card-label">{{ $t('Storage') }}</span>
						<span v-if="health === 'failed'" class="card-sub card-damage">{{ $t('Damage') }}</span>
						<span v-else-if="disk.size" class="card-sub">{{ size(disk.size) }}</span>
					</div>
					<div class="card-value">{{ diskPercent }} % <small>{{ size(disk.used) }}</small></div>
					<div class="card-bar">
						<div :class="{ 'is-alert': alert.storage }" :style="{ width: `${diskPercent}%` }"></div>
					</div>
					<div class="card-foot">
						<span>{{ $t('{free} free', { free: size(diskFree) }) }}</span>
						<span v-if="diskSpeed" :title="$t('Read / write, all disks')">{{ $t('Read / write, all disks') }} <b>{{ diskSpeed }}</b></span>
					</div>
				</template>

				<template v-else-if="key === 'net'">
					<div class="card-head">
						<span class="card-label">{{ $t('Network') }}</span>
						<span v-if="iface" class="card-sub">{{ iface }}</span>
					</div>
					<div class="card-value">
						<template v-if="speed">↓ {{ size(speed.down) }}/s <span class="card-up">↑ {{ size(speed.up) }}/s</span></template>
						<template v-else>—</template>
					</div>
					<template v-if="historyAvailable">
						<Sparkline :label="$t('Network, last 15 minutes')" :lines="netLines" :max="netMax" />
						<div v-if="netLines.some(l => l.points.length)" class="card-legend">
							<span><i class="swatch tone-primary"></i>{{ $t('Received') }}</span>
							<span><i class="swatch tone-secondary"></i>{{ $t('Sent') }}</span>
						</div>
					</template>
				</template>

				<template v-else>
					<div class="card-head">
						<span class="card-label">{{ $t('Backups') }}</span>
						<span v-if="backupChip" :class="`is-${backupChip.level}`" class="card-chip">{{ backupChip.text }}</span>
					</div>
					<div class="card-value card-when">{{ lastBackup }}</div>
					<div class="day-row">
						<span v-for="day in days" :key="day.date" :aria-label="dayLabel(day)" :class="`is-${day.state}`" :title="dayLabel(day)" class="day-block" role="img"></span>
					</div>
					<div class="card-foot">
						<span>{{ $t('Last 7 days') }}</span>
						<span v-if="nextBackup">{{ $t('Next: {when}', { when: nextBackup }) }}</span>
					</div>
				</template>
			</div>
		</div>
	</div>
</template>

<script>
import Sparkline from './Sparkline.vue'
import { latest, shortSize } from './metricCards.js'
import { cpuFrequency, percent } from './healthTiles.js'

const ALERT = 90
const MAX_BARS = 32

// The five cards on top of the beta home. HealthStrip gives the figures and the curves; null for what the account may not read.
export default {
	name: 'MetricCards',
	components: { Sparkline },
	props: {
		// the utilization's sys_cpu, sys_mem, sys_disk; cpu null leaves out the four cards of the box
		cpu: { type: Object, default: null },
		mem: { type: Object, default: null },
		disk: { type: Object, default: null },
		// the SMART word of the system disk: 'failed' says Damage
		health: { type: String, default: '' },
		// the CPU's power between two samples, null on a box without the counter
		watts: { type: Number, default: null },
		// bytes per second down and up, null before a second sample
		speed: { type: Object, default: null },
		iface: { type: String, default: '' },
		// backupTile(runs); null leaves the backup card out
		backup: { type: Object, default: null },
		backupChip: { type: Object, default: null },
		// backupDays(runs)
		days: { type: Array, default: () => [] },
		nextBackup: { type: String, default: '' },
		curves: { type: Object, default: () => ({ cpu: [], mem: [], rx: [], tx: [], read: [], write: [] }) },
		historyAvailable: { type: Boolean, default: false },
		canWrite: { type: Boolean, default: false },
	},
	emits: ['open'],
	data() {
		return { ALERT }
	},
	computed: {
		shown() {
			return [...(this.cpu ? ['cpu', 'mem', 'storage', 'net'] : []), ...(this.backup ? ['backup'] : [])]
		},
		// Intl wants fr-fr, the interface says fr_fr
		locale() {
			return this.$i18n?.locale?.replace('_', '-')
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
			return { cpu: this.cpuPercent > ALERT, mem: this.memPercent > ALERT, storage: this.diskPercent > ALERT || this.health === 'failed' }
		},
		// what the compact tile said beside the load: what the box does not measure is left out, not shown as 0
		cpuDetail() {
			const temperature = Number(this.cpu?.temperature) || 0
			return [cpuFrequency(this.cpu?.freq), this.watts === null ? '' : `${this.watts.toFixed(1)} W`, temperature ? `${temperature}°C` : ''].filter(Boolean).join(' · ')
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
				return ''
			}
			return `${this.size(read)}/s / ${this.size(write)}/s`
		},
		netLines() {
			return [
				{ points: this.curves.rx || [], label: this.$t('Received'), tone: 'primary' },
				{ points: this.curves.tx || [], label: this.$t('Sent'), tone: 'secondary' },
			]
		},
		// sparkPath draws nothing at a max of 0
		netMax() {
			return Math.max(1, ...this.netLines.flatMap(l => l.points.map(p => p.v)).filter(Number.isFinite))
		},
		lastBackup() {
			if (!this.backup || this.backup.status === 'none' || !this.backup.at) {
				return this.$t('No backup yet')
			}
			const when = at => new Date(at).toLocaleString(this.locale, { dateStyle: 'medium', timeStyle: 'short' })
			// a failed last run is dated as the failure: the good date would read as a recent success
			if (this.backup.status === 'failed' && this.backup.tried) {
				return this.$t('Failed: {when}', { when: when(this.backup.tried) })
			}
			return this.$t('Last: {when}', { when: when(this.backup.at) })
		},
	},
	methods: {
		size(bytes) {
			return shortSize(bytes, this.locale)
		},
		clamp(v) {
			return Math.min(100, Math.max(0, v))
		},
		tone(key) {
			return this.alert[key] ? 'danger' : 'primary'
		},
		// a local YYYY-MM-DD: new Date('2026-12-02') would be UTC midnight, the day before west of Greenwich
		dayLabel({ date, state }) {
			const [y, m, d] = date.split('-').map(Number)
			const day = new Date(y, m - 1, d).toLocaleDateString(this.locale, { weekday: 'short', day: 'numeric', month: 'short' })
			const word = { ok: this.$t('Backed up'), failed: this.$t('Backup failed'), none: this.$t('No backup'), unknown: this.$t('Not known') }[state]
			return `${day}: ${word}`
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

// CPU, Memory, Storage on one row, Network and Backups wider on the next; five in a row on a very wide screen; one column on a phone
.metric-cards {
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
	gap: 0.75rem;
	margin-bottom: 1rem;
	align-items: stretch;

	@media (min-width: 1800px) {
		grid-template-columns: repeat(5, minmax(0, 1fr));
	}

	@include mobile {
		grid-template-columns: minmax(0, 1fr);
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

	@media (min-width: 1800px) {
		&,
		&.card-net,
		&.card-backup {
			grid-column: auto;
		}
	}

	@include mobile {
		&,
		&.card-net,
		&.card-backup {
			grid-column: auto;
		}
	}

	:deep(.sparkline .tone-danger) {
		stroke: $alert;
	}

	:deep(.sparkline .tone-primary) {
		stroke: $line-primary;
	}

	:deep(.sparkline .tone-secondary) {
		stroke: $line-secondary;
	}

	.widget-content {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		padding: 0.75rem 1rem;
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
	justify-content: space-between;
	gap: 0.5rem;
	font-size: 0.75rem;
}

.card-label {
	text-transform: uppercase;
	letter-spacing: 0.04em;
	opacity: 0.8;
}

.card-sub {
	opacity: 0.8;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.card-chip {
	padding: 0 0.5rem;
	border-radius: 1rem;
	background: rgba(255, 255, 255, 0.2);

	&.is-danger {
		background: $alert;
		color: #000;
	}

	&.is-info {
		background: #3e8ed0;
	}
}

.card-value {
	font-size: 1.375rem;
	font-weight: 600;
	line-height: 1.75rem;
	overflow-wrap: anywhere;

	small,
	.card-up {
		font-size: 0.875rem;
		font-weight: 400;
		opacity: 0.85;
	}

	.is-alert & {
		color: $alert;
	}
}

.card-when {
	font-size: 1rem;
}

.card-bar {
	height: 4px;
	border-radius: 2px;
	background: rgba(255, 255, 255, 0.2);
	overflow: hidden;

	div {
		height: 100%;
		background: #fff;

		&.is-alert {
			background: $alert;
		}
	}
}

.core-bars {
	display: flex;
	gap: 2px;
	height: 1.25rem;
	align-items: flex-end;
}

.core-bar {
	flex: 1;
	height: 100%;
	display: flex;
	align-items: flex-end;
	background: rgba(255, 255, 255, 0.15);
	border-radius: 1px;

	span {
		width: 100%;
		background: #fff;
		border-radius: 1px;

		&.is-alert {
			background: $alert;
		}
	}
}

.card-damage {
	color: $alert;
	opacity: 1;
}

.card-foot,
.card-legend {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	gap: 0.25rem 0.75rem;
	font-size: 0.75rem;
	opacity: 0.85;
	margin-top: auto;
}

.card-legend {
	justify-content: flex-start;
	margin-top: 0;
}

.swatch {
	display: inline-block;
	width: 0.625rem;
	height: 2px;
	margin-right: 0.25rem;
	vertical-align: middle;

	&.tone-primary {
		background: $line-primary;
	}

	&.tone-secondary {
		background: $line-secondary;
	}
}

.day-row {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 0.25rem;
}

.day-block {
	height: 0.75rem;
	border-radius: 2px;
	background: rgba(255, 255, 255, 0.15);

	&.is-ok {
		background: #48c78e;
	}

	// hatched as well as red: the colour is not the only sign
	&.is-failed {
		background: repeating-linear-gradient(45deg, $alert 0 3px, rgba(0, 0, 0, 0.45) 3px 5px);
		box-shadow: inset 0 0 0 1px $alert;
	}

	// unknown: no record reaches back that far, outlined rather than filled
	&.is-unknown {
		background: transparent;
		border: 1px dashed rgba(255, 255, 255, 0.4);
	}
}
</style>
