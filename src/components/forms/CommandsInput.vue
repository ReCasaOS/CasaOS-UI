<template>
	<div class="mb-5">
		<div class="field is-flex is-align-items-center mb-2">
			<label class="label mb-0 is-flex-grow-1">{{ label }}</label>
			<b-button icon-left="plus-outline" icon-pack="casa" size="is-small" rounded @click="addItem">{{ $t('Add')
			}}</b-button>
		</div>
		<div v-if="items.length == 0" class="is-flex is-align-items-center mb-5 info ">
			<b-icon icon="warning-solid" size="is-small" pack="casa" class="mr-2 "></b-icon>
			<span>
				{{ message }}
			</span>
		</div>

		<div v-for="(item, index) in items" :key="`port${index}`" class="port-item  mr-4">
			<b-icon icon="close-outline" pack="casa" size="is-small" class="is-clickable"
				@click="removeItem(index)"></b-icon>
			<b-field expanded>
				<b-input v-model="items[index]" placeholder="Commands" expanded @update:model-value="handleInput"></b-input>
			</b-field>
		</div>

	</div>
</template>

<script>
export default {
	name: 'commands-input',
	components: {},
	props: {
		modelValue: Array,
		label: String,
		message: String,
	},
	emits: ['update:modelValue'],
	data() {
		return {
			isLoading: false,
			items: this.modelValue,
			min: 0,
		}
	},
	watch: {
		modelValue(val) {
			this.items = val
		},
	},

	methods: {
		addItem() {
			this.items.push('')
		},

		removeItem(index) {
			this.items.splice(index, 1)
			this.filterArray()
		},
		handleInput() {
			this.filterArray()
		},
		filterArray() {
			this.$emit('update:modelValue', this.items)
		},
	},
}
</script>
