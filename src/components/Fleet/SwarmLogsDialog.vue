<template>
	<!-- the last lines of every task of a service: a snapshot read through the manager, read again on Refresh -->
	<div class="modal-card swarm-logs-dialog">
		<header class="modal-card-head">
			<h3 class="title is-header mb-0">{{ $t('Logs of {name}', { name: service.name }) }}</h3>
		</header>

		<section class="modal-card-body">
			<div class="swarm-logs-toolbar mb-3">
				<span class="is-size-7">{{ $t('Last lines') }}</span>
				<b-select v-model="tail" :aria-label="$t('Last lines')" size="is-small">
					<option v-for="n in TAILS" :key="n" :value="n">{{ n }}</option>
				</b-select>
				<span class="swarm-logs-gap"></span>
				<b-button :loading="loading" rounded size="is-small" @click="load">{{ $t('Refresh') }}</b-button>
			</div>

			<b-message v-if="error" class="mb-3" role="alert" size="is-small" type="is-danger">{{ error }}</b-message>
			<p v-if="answer && !answer.complete" class="mb-2 is-size-7 has-text-warning">{{ $t('Not every box answered in time, or Docker could not read every task: some lines may be missing.') }}</p>
			<p v-if="answer && answer.truncated" class="mb-2 is-size-7 has-text-warning">{{ $t('The logs were too big to read whole: some lines are missing.') }}</p>
			<p v-if="answer && !answer.lines.length" class="has-text-full-03">{{ $t('No line yet') }}</p>

			<ol v-if="answer && answer.lines.length" :aria-label="$t('Logs of {name}', { name: service.name })" class="swarm-logs">
				<li v-for="(line, i) in answer.lines" :key="i" :class="`is-${line.stream}`">
					<template v-if="line.stream === 'error'">
						<b-tag size="is-small" type="is-danger">Docker</b-tag>
					</template>
					<template v-else>
						<span class="swarm-logs-where">{{ line.box_name || shortId(line.node_id) }}</span>
						<time :datetime="line.time" class="swarm-logs-time">{{ timeText(line.time) }}</time>
						<b-tag v-if="line.stream === 'stderr'" size="is-small" type="is-warning">stderr</b-tag>
					</template>
					<span class="swarm-logs-text">{{ line.text }}</span>
				</li>
			</ol>
			<b-loading :active="loading && !answer" :is-full-page="false" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import { fleetApi } from '@/service/fleet'
import { serviceRefusal } from './swarmServiceData'

export default {
	name: 'SwarmLogsDialog',
	props: {
		service: { type: Object, required: true },
	},
	emits: ['close'],
	data() {
		return {
			tail: 200,
			// { lines, complete, truncated }, or null before the first answer
			answer: null,
			loading: false,
			error: '',
			// counts the reads: an answer to an older one is dropped
			generation: 0,
			TAILS: [50, 200, 500, 1000],
		}
	},
	watch: {
		tail() {
			this.load()
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		shortId: id => String(id || '').slice(0, 12),
		timeText(time) {
			const at = new Date(time)
			return Number.isNaN(at.getTime()) ? '' : at.toLocaleString(this.$i18n?.locale?.replace('_', '-') || undefined)
		},
		async load() {
			const generation = ++this.generation
			this.loading = true
			try {
				const res = await fleetApi.swarmServiceLogs(this.service.id, this.tail)
				if (generation !== this.generation) {
					return
				}
				const data = res?.data?.data || {}
				this.answer = { lines: Array.isArray(data.lines) ? data.lines : [], complete: data.complete !== false, truncated: !!data.truncated }
				this.error = ''
			} catch (e) {
				if (generation === this.generation) {
					this.error = serviceRefusal(e, this.$t)
				}
			} finally {
				if (generation === this.generation) {
					this.loading = false
				}
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.swarm-logs-toolbar {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	align-items: center;
}

.swarm-logs-gap {
	flex-grow: 1;
}

.swarm-logs {
	margin: 0;
	padding: 0;
	list-style: none;
	font-family: monospace;
	font-size: 0.8125rem;

	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		align-items: baseline;
		padding: 0.125rem 0;
		border-bottom: 1px solid var(--casa-hover-tint);
	}

	.is-stderr .swarm-logs-text {
		color: var(--casa-text-warning);
	}

	.is-error .swarm-logs-text {
		color: var(--casa-text-danger);
	}
}

.swarm-logs-where {
	font-weight: 600;
}

.swarm-logs-time {
	opacity: 0.7;
}

.swarm-logs-text {
	flex-basis: 100%;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
</style>
