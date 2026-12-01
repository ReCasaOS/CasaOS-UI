<template>
	<div class="widget has-text-white clock is-relative ">
		<div class="blur-background"></div>

		<div ref="wsettings" class="wsettings">
			<b-dropdown :mobile-modal="false" :position="position" animation="fade1" aria-role="list">
				<template #trigger>
					<div class="widget-content" @click="$messageBus('widget_widgetsetting')">
						<!-- Header Start -->
						<div class="widget-header is-flex is-clickable	">
							<div class="widget-title is-flex-grow-1">
								{{ $t('Widgets Settings') }}
							</div>
							<div class="widget-icon-button is-flex-shrink-0">
								<b-icon icon="right-outline" pack="casa" size="is-20"></b-icon>
							</div>
						</div>
						<!-- Header End -->
					</div>
				</template>
				<b-dropdown-item :focusable="false" aria-role="menu-item" class="has-text-white has-text-left" custom>
					<h2 class="title is-5 has-text-white">{{ $t('Widgets Settings') }}</h2>
					<draggable v-model="settingsData" :animation="200" ghost-class="ghost" handle=".drag-handle"
						item-key="name" tag="div" @end="handleInput">
						<template #item="{ element: item, index }">
							<div class="is-flex is-align-items-center item">
								<span :aria-label="$t('Move {name} up or down with the arrow keys', { name: label(item.name) })"
									:title="$t('Drag to reorder')" class="drag-handle mr-2" role="button" tabindex="0"
									@keydown.down.prevent="move(index, 1)" @keydown.up.prevent="move(index, -1)">
									<span class="dot"></span><span class="dot"></span>
									<span class="dot"></span><span class="dot"></span>
									<span class="dot"></span><span class="dot"></span>
								</span>
								<div class="is-flex is-align-items-center is-flex-grow-1">
									<b-icon :icon="getIcon(item.name)" class="mr-2" pack="casa"></b-icon>
									<b>{{ label(item.name) }}</b>
								</div>
								<!-- an API widget can be a chip in the top bar of the new home -->
								<button v-if="sizes && item.name.startsWith('custom:')"
									:aria-label="$t('Show {name} in the top bar', { name: label(item.name) })"
									:aria-pressed="item.size === 'compact' ? 'true' : 'false'" :class="{ 'is-on': item.size === 'compact' }"
									:title="$t('Show in the top bar')" class="size-toggle mr-2" type="button" @click="toggleSize(item)">
									<b-icon icon="dock-top" size="is-small"></b-icon>
								</button>
								<b-field>
									<b-switch v-model="item.show" class="is-flex-direction-row-reverse mr-0" size="is-small"
										type="is-dark" @update:model-value="handleInput"></b-switch>
								</b-field>
							</div>
						</template>
					</draggable>
					<!-- the new home lists the cards alone: they have no shipped order to go back to -->
					<div v-if="settingsData.some(widget => shippedNames.includes(widget.name))" class="item">
						<b-button :disabled="isDefaultOrder" class="reset-order" size="is-small" type="is-text"
							@click="resetOrder">{{ $t('Reset to the default order') }}</b-button>
					</div>
					<div class="is-flex is-align-items-center item">
						<div class="is-flex is-align-items-center is-flex-grow-1">
							<b-icon icon="show-search-outline" pack="casa" class="mr-2"></b-icon>
							<b>{{ $t('Show Search Bar') }}</b>
						</div>
						<b-field>
							<b-switch :model-value="searchBarShown" class="is-flex-direction-row-reverse mr-0" size="is-small"
								type="is-dark" @update:model-value="handleSearchBarInput"></b-switch>
						</b-field>
					</div>
				</b-dropdown-item>
			</b-dropdown>
		</div>

	</div>
</template>

<script>
import find from 'lodash/find'
import isEqual from 'lodash/isEqual'
import draggable from 'vuedraggable'
import shippedWidgets from './shippedWidgets'
import { moveWidget, resetWidgetOrder } from './widgetOrder'

export default {
	name: 'settings',
	components: {
		Draggable: draggable,
	},
	props: {
		modelValue: Array,
		// the cards of the modules that exist now: { 'module:<name>': { title, icon } }
		moduleInfo: { type: Object, default: () => ({}) },
		// whether an API widget can be made a chip: the new home's
		sizes: { type: Boolean, default: false },
	},
	// declared, or a parent's @change also hears the browser's own `change` of a switch, with an Event for a list
	emits: ['update:modelValue', 'change', 'searchBarChange'],
	data() {
		return {
			settingsData: [],
			position: 'is-top-left',
		}
	},
	computed: {
		shippedNames() {
			return shippedWidgets.map(widget => widget.name)
		},
		isDefaultOrder() {
			return resetWidgetOrder(this.settingsData, this.shippedNames).every((widget, i) => widget.name === this.settingsData[i].name)
		},
		searchBarShown() {
			return this.$store.state.searchEngineSwitch
		},
	},

	watch: {
		// the cards of the modules come after the widgets
		modelValue(value) {
			if (!isEqual(value, this.settingsData))
				this.settingsData = JSON.parse(JSON.stringify(value))
		},
		settingsData: {
			handler() {
				let offsetTop = 0
				if (this.$refs.wsettings) {
					offsetTop = this.$refs.wsettings.getBoundingClientRect().top
				} else {
					offsetTop = 251
				}
				this.position = offsetTop > 250 ? 'is-top-left' : 'is-bottom-left'
			},
			deep: true,
		},

	},
	created() {
		this.settingsData = JSON.parse(JSON.stringify(this.modelValue))
	},
	mounted() {
		window.addEventListener('resize', this.onRezise)
	},
	unmounted() {
		window.removeEventListener('resize', this.onRezise)
	},
	methods: {
		getIcon(value) {
			return this.moduleInfo[value]?.icon ?? find(shippedWidgets, o => o.name === value).icon
		},
		// the title of a module is the module's own text: shown as it is, and never looked up as a key
		label(value) {
			return this.moduleInfo[value]?.title ?? this.$t(find(shippedWidgets, o => o.name === value).title)
		},
		// The arrow keys on a handle do what dragging it does, for whoever does not
		// use a mouse. Focus follows the widget that moved.
		move(index, offset) {
			const moved = moveWidget(this.settingsData, index, offset)
			if (moved === this.settingsData)
				return
			this.settingsData = moved
			this.handleInput()
			this.$nextTick(() => {
				this.$el.querySelectorAll('.drag-handle')[index + offset]?.focus()
			})
		},
		// the key is there only when it is set, as it is saved
		toggleSize(item) {
			if (item.size === 'compact')
				delete item.size
			else
				item.size = 'compact'
			this.handleInput()
		},
		resetOrder() {
			this.settingsData = resetWidgetOrder(this.settingsData, this.shippedNames)
			this.handleInput()
		},
		handleInput() {
			this.$emit('update:modelValue', this.settingsData)
			this.$emit('change', this.settingsData)
		},
		handleSearchBarInput(value) {
			this.$emit('searchBarChange', value)
		},
		onRezise() {
		},
	},
}
</script>

<style lang="scss">
.wsettings {
	width: 100%;

	.item {
		margin: 1.25rem 0;
	}

	.drag-handle {
		display: inline-grid;
		flex: none;
		grid-template-columns: repeat(2, 3px);
		gap: 2px;
		padding: 2px;
		cursor: grab;
		opacity: 0.5;

		&:hover,
		&:focus-visible {
			opacity: 1;
		}

		&:focus-visible {
			outline: 2px solid #fff;
			outline-offset: 2px;
			border-radius: 2px;
		}

		&:active {
			cursor: grabbing;
		}

		.dot {
			width: 3px;
			height: 3px;
			border-radius: 50%;
			background: #fff;
		}
	}

	.ghost {
		opacity: 0.4;
	}

	.size-toggle {
		display: inline-flex;
		flex: none;
		padding: 0.125rem;
		border: 0;
		border-radius: 0.375rem;
		background: transparent;
		color: #fff;
		cursor: pointer;
		opacity: 0.4;

		&:hover,
		&.is-on {
			opacity: 1;
		}

		&.is-on {
			background: rgba(255, 255, 255, 0.2);
		}

		&:focus-visible {
			outline: 2px solid #fff;
		}
	}

	.reset-order {
		padding: 0;
		height: auto;
		color: #fff;
		text-decoration: underline;

		&[disabled] {
			opacity: 0.4;
		}
	}

	.circle-btn {
		background: rgba(123, 123, 123, 0.16);
		backdrop-filter: blur(24px);
		color: #fff;
		font-size: 1rem;
		height: 2.25rem;
		width: 2.25rem;
		padding-left: 0 !important;
		padding-right: 0 !important;

		&:hover,
		&:active {
			outline: none;
			color: #fff;
			opacity: 0.8;
		}

		&:focus {
			color: #fff;
			border-color: #fff;
		}

		&:focus:not(:active) {
			box-shadow: none;
		}
	}

	.dropdown {
		display: block !important;

		.dropdown-content {
			background: rgba(0, 0, 0, 0.8);
			backdrop-filter: blur(1rem);
			width: 16rem;
			border-radius: 0.5rem;

			.dropdown-item {
				padding: 1rem 1.5rem 0 1.5rem;
			}

			.switch input[type="checkbox"]+.check {
				background: transparent;
				border: #fff 1px solid;

				// The knob. Buefy paints it var(--bulma-background), which Bulma's
				// dark theme turns near-black; this dropdown is glass and keeps the
				// light value. Pinning --bulma-background-l here would not do: the
				// composed --bulma-background is resolved on :root and inherited.
				&::before {
					background: hsl(0, 0%, 96%);
				}
			}
		}
	}
}
</style>
