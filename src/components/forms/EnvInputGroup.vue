<template>
	<div class="mb-5">
		<div class="field is-flex is-align-items-center mb-2">
			<label class="label mb-0 is-flex-grow-1">{{ label }}</label>
			<!-- a filter on the names and values, once there are rows to look through (CasaOS#275) -->
			<b-input v-if="filterable && items.length > 0" v-model="filter" :aria-label="$t('Filter variables')" :placeholder="$t('Filter')" class="mr-2 env-filter" icon="magnify" size="is-small" type="search" />
			<b-button icon-left="plus-outline" icon-pack="casa" rounded size="is-small" @click="addItem">{{ $t('Add') }}</b-button>
		</div>
		<div v-if="items.length == 0" class="is-flex is-align-items-center mb-5 info">
			<b-icon icon="warning-solid" size="is-small" pack="casa" class="mr-2 "></b-icon>
			<span>
				{{ message }}
			</span>

		</div>
		<p v-if="matched && !items.some(shows)" class="is-size-7 mb-3 info">{{ $t('No variable matches “{query}”.', { query: filter.trim() }) }}</p>
		<!-- a row is hidden, never taken out: its index stays the one remove and the save use. The rows shown are the
			ones that matched when the filter was typed: a row being edited stays in view, whatever it now holds -->
		<div v-for="(item, index) in items" v-show="shows(item)" :key="`port${index}`" class="port-item  mr-4">
			<button :aria-label="$t('Remove')" class="env-remove" type="button" @click="removeItem(index)">
				<b-icon icon="close-outline" pack="casa" size="is-small" />
			</button>
			<template v-if="index < 1">
				<b-field grouped>
					<b-field :label="$t(name1)" expanded>
						<b-input v-model="item.container" :placeholder="$t(name1)" class="env-key" expanded></b-input>
					</b-field>
					<b-field :label="$t(name2)" expanded>
						<b-input v-model="item.host" :placeholder="$t(name2)" expanded></b-input>
					</b-field>

				</b-field>
			</template>
			<template v-else>

				<b-field grouped>
					<b-input v-model="item.container" :placeholder="$t(name1)" class="env-key" expanded></b-input>
					<b-input v-model="item.host" :placeholder="$t(name2)" expanded></b-input>
				</b-field>

			</template>
		</div>

	</div>
</template>

<script>
export default {
	name: 'env-input-group',
	props: {
		modelValue: Array,
		label: String,
		message: String,
		name1: {
			type: String,
			default: 'Key',
		},
		// a filter field above the rows
		filterable: {
			type: Boolean,
			default: false,
		},
		name2: {
			type: String,
			default: 'Value',
		},

	},
	emits: ['update:modelValue'],
	data() {
		return {
			isLoading: false,
			filter: '',
			// the rows that matched the filter when it was typed, null with no filter
			matched: null,
			min: 0,
		}
	},
	computed: {
		items: {
			get() {
				return this.modelValue
			},
			set(val) {
				this.$emit('update:modelValue', val)
			},
		},
	},
	watch: {
		filter() {
			this.match()
		},
		// another list (the form read its file again): the rows of the old one are gone
		modelValue() {
			this.match()
		},
	},
	methods: {
		// the rows whose name or value holds the filter, case aside
		match() {
			const words = this.filter.trim().toLowerCase()
			this.matched = words ? (this.items || []).filter(item => `${item.container}=${item.host}`.toLowerCase().includes(words)) : null
		},
		shows(item) {
			return !this.matched || this.matched.includes(item)
		},
		addItem() {
			// the new row is empty: a filter would hide it
			this.filter = ''

			const itemObj = {
				container: '',
				host: '',
			}
			this.items.push(itemObj)
		},

		removeItem(index) {
			this.items.splice(index, 1)
		},
	},
}
</script>

<style lang="scss" scoped>
// the remove button sits where the bare icon used to (Ports.vue places .port-item .icon), with room for its focus ring
.port-item .env-remove {
	position: absolute;
	right: -1.5rem;
	bottom: 0.6rem;
	padding: 0.125rem;
	border: 0;
	border-radius: 4px;
	background: none;
	color: inherit;
	line-height: 0;
	cursor: pointer;

	.icon {
		position: static;
	}

	&:focus-visible {
		outline: 2px solid var(--casa-accent);
	}
}

// the names in a fixed-width font, as in a .env file
.env-key :deep(input) {
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 0.8125rem;
}

.env-filter {
	max-width: 11rem;
}

// on a phone the name above the value, so a long value is not cut
@media (max-width: 768px) {
	.port-item :deep(.field.is-grouped) {
		flex-direction: column;
		gap: 0.25rem;

		> .control,
		> .field {
			margin-right: 0;
		}
	}
}
</style>
