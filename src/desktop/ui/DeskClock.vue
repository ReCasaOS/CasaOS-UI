<template>
	<div class="desk-clock">
		<div class="desk-time">
			{{ time }}
		</div>
		<div class="desk-date">
			{{ date }}<NewYearHint :now="now" />
		</div>
		<div v-if="total > 0" class="desk-status">
			<span aria-hidden="true" class="desk-dot" :class="{ 'is-quiet': running < total }"></span>
			<span>{{ status }}</span>
		</div>
	</div>
</template>

<script>
import NewYearHint from '@/newYear/NewYearHint.vue'

// The large clock of the desktop and its one line on the apps.
export default {
	name: 'DeskClock',
	components: { NewYearHint },
	props: {
		now: { type: Date, required: true },
		running: { type: Number, default: 0 },
		total: { type: Number, default: 0 },
		// the person's own way of writing dates; the browser's by default
		locale: { type: String, default: () => (typeof navigator !== 'undefined' && navigator.language) || 'en-GB' },
	},
	computed: {
		time() {
			return new Intl.DateTimeFormat(this.locale, { hour: '2-digit', minute: '2-digit' }).format(this.now)
		},
		date() {
			return new Intl.DateTimeFormat(this.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(this.now)
		},
		status() {
			return this.running >= this.total
				? this.$t('All {n} apps are running', { n: this.total })
				: this.$t('{r} of {n} apps are running', { r: this.running, n: this.total })
		},
	},
}
</script>

<style scoped>
.desk-clock {
	text-align: right;
	color: var(--dk-on-wall);
	/* thin light text straight on a wallpaper: readable on a bright one too */
	text-shadow: var(--dk-text-shadow);
}

.desk-time {
	font-size: 112px;
	font-weight: 300;
	line-height: 1;
	letter-spacing: -3px;
	font-variant-numeric: tabular-nums;
}

.desk-date {
	margin-top: 10px;
	font-size: 20px;
	color: var(--dk-text-2);
}

.desk-status {
	display: inline-flex;
	align-items: center;
	gap: 10px;
	margin-top: 18px;
	padding: 9px 14px;
	border-radius: 999px;
	background: rgb(var(--dk-panel) / 0.55);
	border: 1px solid rgb(var(--dk-ink) / 0.1);
	font-size: 13.5px;
	color: var(--dk-text-2);
	text-shadow: none;
}

.desk-dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;
	background: var(--dk-ok);
	box-shadow: 0 0 10px var(--dk-ok);
}

.desk-dot.is-quiet {
	background: var(--dk-muted);
	box-shadow: none;
}

@media (max-width: 900px) {
	.desk-time {
		font-size: 76px;
	}
}
</style>
