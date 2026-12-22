<template>
	<div v-if="available" class="history-access" @click.stop @pointerdown.stop>
		<button :aria-expanded="String(open)" type="button" class="history-open" @click.stop="open = !open">{{ manage ? $t('Recording and history') : $t('Historical readings') }}</button>
		<template v-if="open">
			<HistorySettings v-if="manage" :id="id" :insecure="insecure" :refresh="refresh" @changed="load" />
			<HistoryPanel v-if="config?.series?.length" :id="id" :card="card" />
		</template>
	</div>
</template>

<script>
import HistoryPanel from './HistoryPanel.vue'
import { capability, chartChanges, configFor, historySession } from './historyPreferences'
import HistorySettings from './HistorySettings.vue'

export default {
	components: { HistoryPanel, HistorySettings },
	props: {
		id: { type: String, required: true },
		card: { type: Object, default: null },
		manage: Boolean,
		insecure: Boolean,
		refresh: { type: Number, default: 300 },
	},
	data: () => ({ available: false, config: null, open: false, serial: 0 }),
	computed: {
		account() { return this.$store?.state?.user?.username },
		admin() { return this.$store?.getters?.isAdmin && this.$store?.state?.roleConfirmed === true },
		changes() { return chartChanges.value },
	},
	watch: { id: 'load', card: 'load', admin: 'load', account: 'load', changes: 'load' },
	mounted() {
		window.addEventListener('storage', this.load)
		document.addEventListener('visibilitychange', this.load)
		this.load()
	},
	beforeUnmount() {
		window.removeEventListener('storage', this.load)
		document.removeEventListener('visibilitychange', this.load)
		this.serial++
	},
	methods: {
		async load() {
			const serial = ++this.serial
			const scope = historySession(this.$store)
			if (!scope) {
				this.open = this.available = false
				this.config = null
				return
			}
			if (document.hidden)
				return
			try {
				const caps = await capability(scope)
				const { data } = caps?.data ? await configFor(scope, this.id) : { data: null }
				if (serial !== this.serial || scope !== historySession(this.$store))
					return
				this.config = data
				this.available = Boolean(data && (this.manage || data.series?.length))
			} catch {
				if (serial === this.serial) {
					this.available = this.open = false
					this.config = null
				}
			}
		},
	},
}
</script>

<style scoped>
.history-access { min-width: 0; }
.history-open { min-height: 44px; margin-block: .2rem; padding: 5px 9px; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: 6px; }
</style>
