<template>
	<dialog ref="panel" class="reading-settings" :aria-label="$t('Widget layout')" @click.stop @contextmenu.stop @keydown.stop @pointerdown.stop>
		<form method="dialog" @submit.prevent="save">
			<h2>{{ title || $t('Desktop defaults') }}</h2>
			<div class="choices">
				<label v-for="(labels, key) in options" :key="key">
					{{ $t(names[key]) }}
					<select v-model="draft[key]">
						<option v-if="title" :value="undefined">{{ $t('Default') }} · {{ $t(labels[defaults[key]]) }}</option>
						<option v-for="(label, index) in labels" :key="label" :value="index">{{ $t(label) }}</option>
					</select>
				</label>
			</div>
			<template v-if="title">
				<button type="button" @click="inherit">{{ $t('Use desktop defaults') }}</button>
				<p v-if="model.stale">{{ $t('Some readings changed. Check the selection.') }}</p>
				<div v-if="model.unique.length" class="choices">
					<label v-for="(label, key) in fields" :key="key">
						{{ $t(label) }}
						<select v-model="draft[key]">
							<option :value="undefined">{{ $t('Automatic') }}</option>
							<option v-if="key !== 'primary'" value="">{{ $t('None') }}</option>
							<option v-for="row in model.unique" :key="row.id" :value="row.id">{{ group.widgets.length > 1 ? `${row.title} · ` : '' }}{{ row.label }}</option>
						</select>
					</label>
				</div>
				<template v-if="model.ordered.length">
					<h3>{{ $t('Rows') }}</h3>
					<div v-for="(row, index) in ordered" :key="row.id" class="line">
						<label><input :checked="!draft.hidden?.includes(row.id)" :disabled="!draft.hidden?.includes(row.id) && visibleCount <= 1" type="checkbox" @change="toggle(row.id)"> {{ row.label }}</label>
						<span>{{ row.value }}</span>
						<button :aria-label="$t('Move up')" :disabled="!index" type="button" @click="move(index, -1)">↑</button>
						<button :aria-label="$t('Move down')" :disabled="index === ordered.length - 1" type="button" @click="move(index, 1)">↓</button>
					</div>
					<p v-if="ordered.length !== model.ordered.length">{{ $t('Repeated labels follow the API order.') }}</p>
					<button type="button" @click="resetRows">{{ $t('Restore API order') }}</button>
				</template>
			</template>
			<label v-else><input v-model="clear" type="checkbox"> {{ $t('Reset layout overrides for all apps') }}</label>
			<footer>
				<button v-if="title" type="button" @click="$refs.panel.close(); $emit('defaults')">{{ $t('Desktop defaults') }}</button>
				<button type="button" @click="$refs.panel.close()">{{ $t('Cancel') }}</button>
				<button class="save" type="submit">{{ $t('Save') }}</button>
			</footer>
		</form>
	</dialog>
</template>

<script>
import { initial, options, present } from '../layout/readings'

export default {
	props: {
		title: { type: String, default: '' },
		group: { type: Object, default: null },
		cards: { type: Map, default: () => new Map() },
		defaults: { type: Object, default: () => initial },
	},
	emits: ['save', 'defaults'],
	data: () => ({
		options,
		names: { size: 'Size', mode: 'Display' },
		fields: { primary: 'Primary value', left: 'Summary left', right: 'Summary right' },
		draft: {},
		clear: false,
	}),
	computed: {
		model() {
			return present(this.group?.widgets || [], this.cards, this.draft)
		},
		ordered() {
			return this.model.ordered.filter(row => this.model.unique.includes(row))
		},
		// The tile shows every row, repeated labels included: hiding is blocked only when no
		// row would remain visible. Stale references make present() ignore hidden altogether,
		// so then no row would disappear and none is counted away.
		visibleCount() {
			if (this.model.stale)
				return this.model.ordered.length
			const hidden = this.draft.hidden || []
			return this.model.ordered.filter(row => !hidden.includes(row.id)).length
		},
	},
	methods: {
		open() {
			this.clear = false
			this.draft = { ...(this.group ? this.group.own : { ...initial, ...this.defaults }) }
			this.$refs.panel.showModal()
		},
		inherit() {
			for (const key of Object.keys(options))
				delete this.draft[key]
		},
		resetRows() {
			delete this.draft.order
			delete this.draft.hidden
		},
		toggle(id) {
			const hidden = new Set(this.draft.hidden || [])
			if (hidden.has(id))
				hidden.delete(id)
			else
				hidden.add(id)
			this.draft.hidden = [...hidden]
		},
		move(index, step) {
			const ids = this.ordered.map(row => row.id)
			ids.splice(index + step, 0, ids.splice(index, 1)[0])
			this.draft.order = ids
		},
		save() {
			// References the API no longer delivers would make present() mark the settings stale
			// and ignore the row choices: keep only the ids of the unique rows it still offers.
			// An id on a repeated row is dropped too — present() counts it stale as well, and the
			// editor cannot toggle such a row anyway.
			if (this.draft.hidden)
				this.draft.hidden = this.draft.hidden.filter(id => this.model.unique.some(row => row.id === id))
			this.$emit('save', this.draft, this.clear)
			this.$refs.panel.close()
		},
	},
}
</script>

<style scoped>
dialog.reading-settings { margin: auto; width: min(660px, 96vw); max-height: 90dvh; padding: 22px; background: #102334; color: #eef6ff; border: 1px solid #ffffff36; border-radius: 20px; }
dialog::backdrop { background: #040e1cb3; }
h2, h3 { font-weight: 600; margin-bottom: 12px; }
.choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; margin: 14px 0; }
label { min-width: 0; display: block; overflow-wrap: anywhere; }
select, button { background: #1b354c; color: #eef6ff; border: 1px solid #ffffff38; border-radius: 9px; padding: 8px; min-height: 40px; }
select { display: block; width: 100%; margin-top: 5px; }
button:disabled { opacity: .4; }
.line { display: grid; grid-template-columns: 1fr auto 42px 42px; align-items: center; gap: 6px; margin-bottom: 6px; }
.line span { overflow-wrap: anywhere; max-width: 30vw; color: #9cebd9; }
footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
button.save { background: #92ecdc; color: #081b29; }
@media (max-width: 767px) {
	dialog.reading-settings { margin: auto auto 0; width: 100%; max-width: 100%; border-radius: 20px 20px 0 0; padding-bottom: max(20px, env(safe-area-inset-bottom)); }
}
</style>
