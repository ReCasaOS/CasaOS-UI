<template>
	<section class="tm-perf">
		<ul :aria-label="$t('Performance')" class="tm-parts" role="listbox">
			<li v-for="part in parts" :key="part.id" :aria-selected="chosen.id === part.id" class="tm-part dk-hover" :class="{ 'is-on': chosen.id === part.id }" role="option" tabindex="0"
				@click="pick = part.id" @keydown.enter="pick = part.id">
				<div class="tm-thumb">
					<TmGraph v-if="part.series" :max="part.max" :series="part.series" small />
					<span v-else class="tm-thumb-bar"><span :style="{ width: `${part.share || 0}%` }"></span></span>
				</div>
				<div class="tm-part-words">
					<strong>{{ $t(part.label, part.params || {}) }}</strong>
					<span class="tm-figure">{{ part.line }}</span>
				</div>
			</li>
		</ul>

		<div v-if="chosen" class="tm-detail">
			<header class="tm-detail-head">
				<h2>{{ $t(chosen.label, chosen.params || {}) }}</h2>
				<span class="tm-detail-name">{{ chosen.name }}</span>
				<NetCardSelect v-if="chosen.id === 'network'" :net="sample.net" />
			</header>
			<template v-if="chosen.series">
				<div class="tm-axis">
					<span>{{ $t(chosen.axis) }}</span><span>{{ chosen.top }}</span>
				</div>
				<div class="tm-big">
					<TmGraph :max="chosen.max" :series="chosen.series" />
				</div>
				<div class="tm-axis">
					<span>{{ $t('The last {n} readings', { n: 60 }) }}</span><span>0</span>
				</div>
			</template>
			<div v-else class="tm-capacity">
				<span :style="{ width: `${chosen.share || 0}%` }"></span>
			</div>
			<dl class="tm-facts">
				<div v-for="fact in chosen.facts" :key="fact.label" class="tm-fact">
					<dt>
						<span v-if="fact.colour" aria-hidden="true" class="tm-key" :style="{ background: fact.colour }"></span>{{ $t(fact.label) }}
					</dt>
					<dd class="tm-figure">
						{{ fact.value }}
					</dd>
				</div>
			</dl>
			<table v-if="chosen.id === 'storage' && listedDisks.length" class="tm-disks">
				<thead>
					<tr>
						<th>{{ $t('Disk') }}</th><th>{{ $t('Size') }}</th><th>{{ $t('Health') }}</th><th>{{ $t('Temperature') }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="disk in listedDisks" :key="disk.name">
						<td>{{ diskName(disk) }}</td>
						<td>{{ bytes(disk.size) }}</td>
						<td :class="{ 'is-bad': disk.status === 'failed' }">
							{{ $t(disk.status === 'failed' ? 'Needs replacing' : disk.status === 'passed' ? 'Good' : 'Not known') }}
						</td>
						<td>{{ disk.temperature ? `${disk.temperature} °C` : '' }}</td>
					</tr>
				</tbody>
			</table>
		</div>
		<p v-else class="tm-wait">
			{{ $t('Waiting for the box’s figures…') }}
		</p>
	</section>
</template>

<script>
// The Performance page: each part of the box in a list with a small graph, and the chosen part
// large with its figures, as the Windows Task Manager shows them.
import { driveLabel, duplicateSerials, shownDrives } from '@/components/dashboard/shownDevices'
import { formatBytes, formatSpeed } from '../stats/format'
import NetCardSelect from '../ui/NetCardSelect.vue'
import { niceTop } from './model'
import TmGraph from './TmGraph.vue'

const CPU = '#3ea6ff'
const MEM = '#b072f5'
const NET = '#e8a33d'
const GPU = '#4cc38a'

export default {
	name: 'PerformancePage',
	components: { NetCardSelect, TmGraph },
	props: {
		sample: { type: Object, default: null },
		speed: { type: Object, default: null }, // { up, down } bytes per second
		iface: { type: String, default: '' }, // the card the speed is measured on
		disks: { type: Array, default: () => [] },
		hiddenDrives: { type: Array, default: () => [] }, // the ids the account hides (CasaOS#354)
		history: { type: Object, required: true }, // TaskManager's points: cpu, mem, down, up, gpu[]
	},
	data() {
		return { pick: 'cpu' }
	},
	computed: {
		parts() {
			const s = this.sample
			if (!s)
				return []
			const h = this.history
			const parts = [{
				id: 'cpu',
				label: 'CPU',
				name: s.cpu.cores ? this.$t('{n} cores', { n: s.cpu.cores }) : '',
				line: `${Math.round(s.cpu.percent)}%${s.cpu.temperature ? ` · ${s.cpu.temperature} °C` : ''}`,
				series: [{ points: h.cpu, colour: CPU }],
				max: 100,
				top: '100%',
				axis: '% Utilisation',
				facts: [
					{ label: 'Utilisation', value: `${Math.round(s.cpu.percent)}%` },
					{ label: 'Cores', value: s.cpu.cores || '—' },
					{ label: 'Temperature', value: s.cpu.temperature ? `${s.cpu.temperature} °C` : '—' },
				],
			}, {
				id: 'memory',
				label: 'Memory',
				name: formatBytes(s.mem.total),
				line: `${formatBytes(s.mem.used)} / ${formatBytes(s.mem.total)} (${Math.round(s.mem.percent)}%)`,
				series: [{ points: h.mem, colour: MEM }],
				max: 100,
				top: formatBytes(s.mem.total),
				axis: 'Memory usage',
				facts: [
					{ label: 'In use', value: formatBytes(s.mem.used) },
					{ label: 'Available', value: formatBytes(Math.max(0, s.mem.total - s.mem.used)) },
					{ label: 'Total', value: formatBytes(s.mem.total) },
				],
			}]
			if (s.disk.size) {
				const share = s.disk.used / s.disk.size * 100
				parts.push({
					id: 'storage',
					label: 'Storage',
					name: formatBytes(s.disk.size),
					line: `${Math.round(share)}% ${this.$t('used')}`,
					share,
					facts: [
						{ label: 'Used', value: formatBytes(s.disk.used) },
						{ label: 'Free', value: formatBytes(Math.max(0, s.disk.size - s.disk.used)) },
						{ label: 'Capacity', value: formatBytes(s.disk.size) },
					],
				})
			}
			const iface = this.iface
			if (iface) {
				const top = niceTop([...h.down, ...h.up])
				parts.push({
					id: 'network',
					label: 'Network',
					name: iface,
					line: `↓ ${formatSpeed(this.speed?.down)}  ↑ ${formatSpeed(this.speed?.up)}`,
					series: [{ points: h.down, colour: NET }, { points: h.up, colour: NET }],
					max: top,
					top: formatSpeed(top),
					axis: 'Throughput',
					facts: [
						{ label: 'Receive', value: formatSpeed(this.speed?.down), colour: NET },
						{ label: 'Send', value: formatSpeed(this.speed?.up) },
						{ label: 'Adapter', value: iface },
					],
				})
			}
			s.gpus.forEach((card, index) => {
				parts.push({
					id: `gpu${index}`,
					label: 'GPU {n}',
					params: { n: index },
					name: card.name || '',
					line: `${Math.round(card.load)}%${card.temperature ? ` · ${card.temperature} °C` : ''}`,
					series: [{ points: h.gpu[index] || [], colour: GPU }],
					max: 100,
					top: '100%',
					axis: '% Utilisation',
					facts: [
						{ label: 'Utilisation', value: `${Math.round(card.load)}%` },
						{ label: 'Temperature', value: card.temperature ? `${card.temperature} °C` : '—' },
					],
				})
			})
			return parts
		},
		// the totals above keep every drive; the table leaves out the hidden ones that are well
		listedDisks() {
			return shownDrives(this.disks, this.hiddenDrives)
		},
		chosen() {
			return this.parts.find(part => part.id === this.pick) || this.parts[0] || null
		},
	},
	methods: {
		diskName(disk) {
			return driveLabel(disk, this.$store?.state?.driveNames, duplicateSerials(this.disks))
		},
		bytes: formatBytes,
	},
}
</script>

<style scoped>
.tm-perf {
	flex: 1;
	min-width: 0;
	display: flex;
}

.tm-parts {
	flex: none;
	width: 236px;
	margin: 0;
	padding: 10px 8px;
	list-style: none;
	overflow-y: auto;
	border-right: 1px solid rgb(var(--dk-ink) / 0.08);
}

.tm-part {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px;
	border-radius: 6px;
	cursor: pointer;
}

.tm-part.is-on {
	background: var(--dk-accent-soft);
}

.tm-thumb {
	flex: none;
	width: 64px;
	height: 42px;
}

.tm-thumb-bar,
.tm-capacity {
	display: block;
	height: 100%;
	border: 1px solid rgb(var(--dk-ink) / 0.16);
	border-radius: 4px;
	overflow: hidden;
	background: rgb(var(--dk-well) / 0.35);
}

.tm-thumb-bar span,
.tm-capacity span {
	display: block;
	height: 100%;
	background: rgb(76 195 138 / 0.55);
}

.tm-part-words {
	min-width: 0;
	display: flex;
	flex-direction: column;
	font-size: 13px;
}

.tm-part-words strong {
	color: inherit;
	font-weight: 600;
}

.tm-part-words span {
	color: var(--dk-secondary);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.tm-detail {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	padding: 14px 20px 18px;
	overflow-y: auto;
}

.tm-detail-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 10px;
}

.tm-detail-head h2 {
	margin: 0;
	font-size: 24px;
	font-weight: 600;
}

.tm-detail-name {
	color: var(--dk-secondary);
	font-size: 14px;
	text-align: right;
}

.tm-axis {
	display: flex;
	justify-content: space-between;
	padding: 3px 0;
	font-size: 12px;
	color: var(--dk-secondary);
}

.tm-big {
	flex: 1;
	min-height: 160px;
	max-height: 320px;
}

.tm-capacity {
	height: 26px;
	margin: 8px 0 4px;
}

.tm-facts {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
	gap: 14px 22px;
	margin: 16px 0 0;
}

.tm-fact dt {
	font-size: 12px;
	color: var(--dk-secondary);
}

.tm-fact dd {
	margin: 2px 0 0;
	font-size: 19px;
	font-variant-numeric: tabular-nums;
}

.tm-key {
	display: inline-block;
	width: 10px;
	height: 2px;
	margin-right: 6px;
	vertical-align: 3px;
}

.tm-disks {
	width: 100%;
	margin-top: 20px;
	border-collapse: collapse;
	font-size: 13px;
}

.tm-disks th {
	padding: 6px 8px;
	text-align: left;
	font-weight: 400;
	color: var(--dk-secondary);
	border-bottom: 1px solid rgb(var(--dk-ink) / 0.12);
}

.tm-disks td {
	padding: 6px 8px;
	border-bottom: 1px solid rgb(var(--dk-ink) / 0.05);
}

.tm-disks .is-bad {
	color: var(--dk-bad, #ff6b6b);
}

.tm-wait {
	margin: auto;
	color: var(--dk-secondary);
}

@container (max-width: 700px) {
	.tm-parts {
		width: 150px;
	}

	.tm-thumb {
		display: none;
	}
}
</style>
