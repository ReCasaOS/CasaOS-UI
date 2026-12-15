<template>
	<div class="dk-bell">
		<button ref="bell" :aria-expanded="String(open)" :aria-label="$t('Notifications, {n} new', { n: notices.unread })" class="dk-bell-btn dk-hover" type="button" @click.stop="toggle">
			<svg aria-hidden="true" height="17" viewBox="0 0 24 24" width="17"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20h4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" /></svg>
			<span v-if="notices.unread" class="dk-bell-count">{{ notices.unread > 99 ? '99+' : notices.unread }}</span>
		</button>
		<div v-if="open" ref="panel" :aria-label="$t('Notifications')" class="dk-bell-panel dk-glass dk-pop" role="dialog" tabindex="-1" @click.stop @keydown.esc.stop="close(true)">
			<div class="dk-bell-head">
				<span>{{ $t('Notifications') }}</span>
				<button v-if="owner" class="dk-bell-settings dk-hover" type="button" @click="$emit('alertSettings')">
					{{ $t('Alert settings') }}
				</button>
			</div>
			<ul v-if="notices.list.length" class="dk-bell-list">
				<li v-for="notice in notices.list" :key="notice.id" :class="`is-${notice.level}`">
					<component :is="leads(notice) ? 'button' : 'span'" :class="{ 'dk-bell-open dk-hover': leads(notice) }" :type="leads(notice) ? 'button' : null" @click="follow(notice)"><span v-if="notice.level === 'bad' || notice.level === 'warn'" class="is-sr-only">{{ $t(notice.level === 'bad' ? 'Problem' : 'Warning') }}: </span>{{ $t(notice.words, notice.params || {}) }}<span v-if="notice.count > 1" class="dk-bell-times"> ×{{ notice.count }}</span></component>
					<time v-if="Number.isFinite(new Date(notice.at).getTime())" :datetime="new Date(notice.at).toISOString()">{{ ago(notice.at) }}</time>
				</li>
			</ul>
			<p v-else class="dk-bell-empty">
				{{ $t('Nothing new.') }}
			</p>
		</div>
	</div>
</template>

<script>
// the notices that lead to a window of the owner's, by kind: read at the click, nothing is kept in storage
const LEADS = ['os-update', 'backup-failed']

// The bell in the tray: what the desktop saw happen (stats/notices.js). An owner gets a way to the
// box's alert settings, where its Telegram, ntfy and e-mail channels live, and from some notices to
// the window that deals with them.
export default {
	name: 'NoticeBell',
	props: {
		notices: { type: Object, required: true },
		owner: { type: Boolean, default: false },
	},
	emits: ['alertSettings', 'open'],
	data() {
		return { open: false }
	},
	mounted() {
		document.addEventListener('mousedown', this.outside, true)
	},
	beforeUnmount() {
		document.removeEventListener('mousedown', this.outside, true)
	},
	methods: {
		leads(notice) {
			return this.owner && LEADS.includes(notice.kind)
		},
		follow(notice) {
			if (!this.leads(notice))
				return
			// the button clicked goes with the panel; a window that may not open leaves the focus on the bell
			this.close(true)
			this.$emit('open', notice.kind)
		},
		toggle() {
			this.open = !this.open
			if (this.open) {
				this.notices.markRead()
				// the panel takes the focus, so Esc closes it and a screen reader is in it
				this.$nextTick(() => this.$refs.panel?.focus())
			}
		},
		close(refocus) {
			this.open = false
			if (refocus)
				this.$refs.bell?.focus()
		},
		outside(event) {
			if (this.open && !this.$el.contains(event.target))
				this.open = false
		},
		ago(at) {
			const minutes = Math.round((Date.now() - at) / 60000)
			const format = new Intl.RelativeTimeFormat(this.$i18n?.locale?.replace('_', '-') || 'en', { numeric: 'auto' })
			if (minutes < 60)
				return format.format(-minutes, 'minute')
			if (minutes < 60 * 24)
				return format.format(-Math.round(minutes / 60), 'hour')
			return format.format(-Math.round(minutes / 1440), 'day')
		},
	},
}
</script>

<style scoped>
.dk-bell {
	position: relative;
}

.dk-bell-btn {
	position: relative;
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 8px;
	background: transparent;
	color: var(--dk-text-2);
}

.dk-bell-count {
	position: absolute;
	top: 5px;
	right: 4px;
	min-width: 16px;
	height: 16px;
	padding: 0 4px;
	box-sizing: border-box;
	border-radius: 8px;
	background: var(--dk-accent);
	color: var(--dk-ground);
	font-size: 10.5px;
	font-weight: 600;
	line-height: 16px;
}

.dk-bell-panel {
	position: absolute;
	right: 0;
	bottom: calc(100% + 14px);
	width: 340px;
	max-height: 420px;
	display: flex;
	flex-direction: column;
	border-radius: 12px;
	overflow: hidden;
}

.dk-bell-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 12px 14px;
	font-weight: 500;
	border-bottom: 1px solid rgb(var(--dk-ink) / 0.08);
}

.dk-bell-settings {
	padding: 6px 10px;
	border: 0;
	border-radius: 7px;
	background: transparent;
	font-size: 12.5px;
	color: var(--dk-text-2);
}

.dk-bell-list {
	margin: 0;
	padding: 6px;
	list-style: none;
	overflow: auto;
}

.dk-bell-list li {
	display: flex;
	justify-content: space-between;
	gap: 10px;
	padding: 9px 10px;
	border-radius: 8px;
	font-size: 13px;
	border-left: 3px solid transparent;
}

.dk-bell-open {
	padding: 0;
	border: 0;
	border-radius: 4px;
	background: transparent;
	color: inherit;
	font: inherit;
	text-align: left;
	text-decoration: underline;
	text-underline-offset: 3px;
	cursor: pointer;
}

.dk-bell-list li.is-warn {
	border-left-color: var(--dk-warn);
}

.dk-bell-list li.is-bad {
	border-left-color: var(--dk-bad);
}

.dk-bell-list time,
.dk-bell-times {
	color: var(--dk-muted);
	font-size: 12px;
	white-space: nowrap;
}

.dk-bell-empty {
	padding: 16px 14px;
	color: var(--dk-muted);
	font-size: 13px;
}
</style>
