<template>
	<fullscreen v-model:fullscreen="fullscreen" :class="{ 'mt-4': !fullscreen }" :page-only="true" :teleport="true"
		class="fullScreen  pl-2 pt-2 pb-2 fdark-bg" @change="onWindowResize">
		<a class="fullscreen-button" @click="toggleFullScreen">
			<b-icon :icon="buttonIcon"></b-icon>
		</a>
		<div id="logs" :class="[fullscreen ? 'fullheight' : 'sheight']" class="logs scrollbars">
			<!-- the core's own log: one row per zap line, a line that is not one shown as it is -->
			<div v-if="format === 'zap'" class="content zap-log" tabindex="0" @keydown.ctrl.a.prevent="selectAll" @keydown.meta.a.prevent="selectAll">
				<p v-if="zap.skipped" class="zap-skipped">{{ $t('{n} earlier lines: download the log to read them', { n: zap.skipped }) }}</p>
				<template v-for="(row, i) in zap.rows" :key="zap.skipped + i">
					<div v-if="row.day" class="zap-day">{{ dayOf(row.day) }}</div>
					<div v-if="row.raw !== undefined" :class="`is-${row.level}`" class="zap-row is-raw">{{ row.raw }}</div>
					<div v-else :class="[`is-${row.level}`, { 'is-open': opened.has(zap.skipped + i) }]" class="zap-row" @click="toggle(zap.skipped + i)">
						<!-- inline, with real spaces: a copied row reads as one line of text -->
						<span :title="row.at" class="zap-time">{{ row.time }}</span>{{ ' ' }}<span class="zap-level">{{ row.level }}</span>{{ ' ' }}<span class="zap-body">
							<span class="zap-message">{{ row.message }}</span>
							<template v-if="opened.has(zap.skipped + i)">
								<span v-for="[k, v] in Object.entries(row.full)" :key="k" class="zap-field is-full"><span class="zap-key">{{ k }}=</span>{{ typeof v === 'string' ? v : JSON.stringify(v) }}</span>
							</template>
							<span v-for="[k, v] in row.fields" v-else :key="k" class="zap-field">{{ '  ' }}<span class="zap-key">{{ k }}=</span>{{ v }}</span>
						</span>
					</div>
				</template>
			</div>
			<div v-else v-dompurify-html="data" contenteditable class="content"></div>
		</div>
	</fullscreen>
</template>

<script>
import { parseZapLog } from './zapLine'

// past this many rows, every poll that brings a line would freeze the tab (33 000 lines on a real box)
const SHOWN_LINES = 1000

export default {
	name: 'logs-card',
	props: {
		data: String,
		// 'zap': the core's log, read line by line; otherwise the text is shown as it comes
		format: { type: String, default: '' },
	},
	data() {
		return {
			fullscreen: false,
			state: true,
			opened: new Set(),
		}
	},
	computed: {
		buttonSzie() {
			return this.$store.state.device == 'mobile' ? 'is-small' : ''
		},
		zap() {
			return this.format === 'zap' ? parseZapLog(this.data, SHOWN_LINES) : { rows: [], skipped: 0 }
		},
		buttonIcon() {
			return this.fullscreen ? 'fullscreen-exit' : 'fullscreen'
		},
	},
	beforeUnmount() {
		window.removeEventListener('resize', this.onWindowResize)
	},
	created() {
		window.addEventListener('resize', this.onWindowResize)
		this.onWindowResize()
	},
	mounted() {
		this.onWindowResize()
	},
	methods: {

		// a click that ends a text selection is a copy, not a request to open the row
		toggle(i) {
			if (window.getSelection?.()?.toString())
				return
			const opened = new Set(this.opened)
			opened.has(i) ? opened.delete(i) : opened.add(i)
			this.opened = opened
		},
		// Ctrl+A takes the log only, as it did when the log was an editable block
		selectAll(e) {
			window.getSelection().selectAllChildren(e.currentTarget)
		},
		dayOf(day) {
			return new Date(`${day}T12:00:00`).toLocaleDateString(this.$i18n?.locale?.replace('_', '-'), { dateStyle: 'full' })
		},
		toggleFullScreen() {
			this.fullscreen = !this.fullscreen
		},
		onWindowResize() {

		},
		getTop(e) {
			let offset = e.offsetTop
			if (e.offsetParent != null)
				offset += this.getTop(e.offsetParent)
			return offset
		},
		active(state) {
			this.state = state
			if (state) {
				this.onWindowResize()
				this.srcollToBottom()
			}
		},
		srcollToBottom() {
			const logs = document.getElementById('logs')
			const logsConetent = document.querySelector('#logs .content')
			this.$nextTick(() => {
				logs.scrollTo(0, logsConetent.clientHeight)
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.logs {
	white-space: pre-wrap;
	color: #fff;
	font-size: 13px;
	font-family: 'Monaco', 'Consolas', monospace !important;
	padding: 0 0.25rem;
	line-height: 1.5em;
	overflow-y: auto;
	overflow-x: hidden;
	// its ground is dark in every look: a light thumb (the desk look would give Daylight's dark ink)
	scrollbar-color: rgba(255, 255, 255, 0.4) transparent;

	>div {
		outline: none;
	}

	&.fullheight {
		height: 100%;
	}

	&.sheight {
		height: 35rem;
	}
}

// on the panel's dark ground in both themes, as the terminal beside it
.zap-log {
	// clear of the fullscreen button at the top right
	padding-right: 1.5rem;
	white-space: normal;
	font-size: 12px;
}

// a hanging indent: a long row wraps under its message, clear of the time and the level
.zap-row {
	padding: 0.125rem 0.375rem 0.125rem calc(0.375rem + 16.5ch);
	text-indent: -16.5ch;
	overflow-wrap: break-word;
	border-radius: 4px;
	cursor: pointer;

	&:hover {
		background: rgb(255 255 255 / 6%);
	}

	&.is-raw {
		padding-left: 0.375rem;
		text-indent: 0;
		white-space: pre-wrap;
		color: #c9ccd1;
		cursor: text;
	}

	&.is-warn {
		background: rgb(245 166 35 / 10%);
	}

	&.is-error,
	&.is-dpanic,
	&.is-panic,
	&.is-fatal {
		background: rgb(255 69 58 / 16%);
	}
}

.zap-day {
	margin: 0.5rem 0 0.25rem;
	padding: 0 0.375rem;
	color: #8b9099;
	font-size: 11px;
	font-weight: 600;
	border-bottom: 1px solid rgb(255 255 255 / 8%);
}

.zap-skipped {
	padding: 0.25rem 0.375rem 0.5rem;
	color: #8b9099;
	font-style: italic;
}

.zap-time,
.zap-level {
	display: inline-block;
	text-indent: 0;
}

.zap-time {
	width: 9ch;
	color: #8b9099;
}

.zap-level {
	width: 6ch;
	color: #6f8fb8;
	text-transform: uppercase;
	font-size: 11px;
	font-weight: 600;
	letter-spacing: 0.03em;

	.is-debug & {
		color: #8b9099;
	}

	.is-warn & {
		color: #ffb547;
	}

	.is-error &,
	.is-dpanic &,
	.is-panic &,
	.is-fatal & {
		color: #ff7a70;
	}
}

// a phone: the message under its time and level, on the whole width
@media screen and (max-width: 768px) {
	.zap-row {
		padding-left: 0.375rem;
		text-indent: 0;
	}

	.zap-body {
		display: block;
	}
}

.zap-message {
	color: #f2f3f5;
}

.zap-field {
	color: #9ea4ad;
	white-space: pre-wrap;

	&.is-full {
		display: block;
	}
}

.zap-key {
	color: #6e747d;
}
</style>
