<template>
	<p v-if="failed" class="has-text-full-03 is-size-7" data-app-tiles role="status">{{ $t(failed) }}</p>
	<p v-else-if="!view" class="has-text-full-03 is-size-7" data-app-tiles role="status">{{ $t('Loading…') }}</p>
	<div v-else class="fleet-tiles" data-app-tiles>
		<div class="fleet-tile" data-tile="cpu">
			<span class="fleet-tile-label">{{ $t('CPU') }}</span>
			<span :class="{ 'has-text-full-03': view.cpu === null }" class="fleet-tile-value">{{ view.cpu === null ? '—' : cores(view.cpu) }}</span>
		</div>
		<div class="fleet-tile" data-tile="memory">
			<span class="fleet-tile-label">{{ $t('Memory') }}</span>
			<span :class="{ 'has-text-full-03': view.memory === null }" class="fleet-tile-value">{{ view.memory === null ? '—' : size(view.memory) }}</span>
			<template v-if="view.memory !== null">
				<span class="fleet-tile-sub">{{ view.memoryLimit ? $t('{share} % of {limit}', { share: memoryShare, limit: size(view.memoryLimit) }) : $t('No limit') }}</span>
				<div v-if="view.memoryLimit" aria-hidden="true" class="fleet-bar fleet-tile-foot"><span :class="{ 'is-warning': memoryShare >= 85 }" :style="{ width: `${memoryShare}%` }"></span></div>
			</template>
		</div>
		<div class="fleet-tile" data-tile="ports">
			<span class="fleet-tile-label">{{ $t('Published ports') }}</span>
			<span v-if="!view.ports.length" class="fleet-tile-sub">{{ $t('None') }}</span>
			<span v-else class="fleet-tile-chips"><b-tag v-for="port in view.ports" :key="port" size="is-small">{{ port }}</b-tag></span>
		</div>
		<!-- how long it has run, or how long ago it stopped, under the word of its state -->
		<div class="fleet-tile" data-tile="age">
			<span class="fleet-tile-label">{{ states[view.state] ? $t(states[view.state].label) : view.state }}</span>
			<span class="fleet-tile-value is-small">{{ age || '—' }}</span>
		</div>
	</div>
</template>

<script>
import { ageText, CONTAINER_STATES, containerRows, coresText } from '@/components/Apps/containerSummary'
import { shortSize } from '@/components/dashboard/metricCards'
import { fleetApi } from '@/service/fleet'
import { appTiles } from './appTiles'

// The open part of an app's card in the fleet: its load, its ports and how long it has run. It is read from the
// app's box when the card opens, by the two routes the relay lets through, and not again while it stays open.
// No curve: the history of a container is not a route a master may relay.
export default {
	name: 'AppTiles',
	props: {
		boxId: { type: String, required: true },
		appId: { type: String, required: true },
	},
	data() {
		// failed: the sentence to show, once the app could not be read
		return { view: null, failed: '', states: CONTAINER_STATES }
	},
	computed: {
		locale() {
			return this.$i18n?.locale?.replace('_', '-')
		},
		memoryShare() {
			return Math.min(100, Math.round((this.view.memory / this.view.memoryLimit) * 100))
		},
		age() {
			return ageText(this.view.age, this.$t)
		},
	},
	async created() {
		const get = path => fleetApi.relay(this.boxId, 'get', path).then(res => res?.data)
		const base = `/v2/app_management/compose/${encodeURIComponent(this.appId)}/containers`
		try {
			// without its measures an app still says its ports and its age
			const [containers, stats] = await Promise.all([get(base), get(`${base}/stats`).catch(() => null)])
			this.view = appTiles(containerRows(containers?.data), stats?.data)
		} catch (e) {
			// a box (or a master) from before these two routes were relayed refuses them
			this.failed = e?.response?.status === 403 ? 'Update ReCasaOS on this box first' : 'Could not be read'
		}
	},
	methods: {
		cores(value) {
			return coresText(value, this.$t, this.locale)
		},
		size(bytes) {
			return shortSize(bytes, this.locale)
		},
	},
}
</script>
