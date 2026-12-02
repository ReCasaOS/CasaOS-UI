<template>
	<div class="modal-card home-layout-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Customize the dashboard') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('Choose where each card goes, in which order, and the ones you do not want. Nothing changes before you save.') }}
			</p>
			<b-message v-if="unread" class="mb-3" data-layout-unread size="is-small" type="is-warning">
				{{ $t('The dashboard\'s settings could not be read: the layout cannot be saved for now.') }}
			</b-message>

			<!-- one card per zone, the cards of the zone in their order; a card changes zone from its own row -->
			<section v-for="group in groups" :key="group.zone" :data-zone="group.zone" class="settings-card has-anatomy">
				<div class="_head">
					<span aria-hidden="true" class="_tile"><b-icon :icon="group.icon" /></span>
					<div class="_text">
						<p class="_name">{{ group.title }}</p>
						<p v-if="group.hint" class="_hint">{{ group.hint }}</p>
					</div>
					<span class="_chip">{{ group.cards.length }}</span>
				</div>
				<div class="_body">
					<p v-if="group.cards.length === 0" class="is-size-7 _has-text-gray" data-zone-empty>{{ $t('No card here') }}</p>
					<div v-else class="_rows">
						<div v-for="(card, index) in group.cards" :key="card.name" :data-card="card.name" class="_row">
							<b-icon :icon="card.icon" :pack="card.pack" class="layout-icon" size="is-small" />
							<span class="_grow layout-name">{{ card.title }}</span>
							<b-select :aria-label="$t('Where {name} goes', { name: card.title })" :model-value="card.zone" data-zone-select size="is-small"
								@update:model-value="place(card.name, $event)">
								<option v-for="zone in card.zones" :key="zone" :value="zone">{{ zoneTitles[zone] }}</option>
							</b-select>
							<b-button :aria-label="$t('Move {name} up', { name: card.title })" :disabled="index === 0" data-move="up" icon-left="chevron-up" rounded
								size="is-small" @click="move(card.name, -1)" />
							<b-button :aria-label="$t('Move {name} down', { name: card.title })" :disabled="index === group.cards.length - 1" data-move="down"
								icon-left="chevron-down" rounded size="is-small" @click="move(card.name, 1)" />
							<!-- what needs a person is never hidden: said, where the others have their button -->
							<span v-if="card.pinned" :aria-label="$t('This card cannot be hidden')" :title="$t('This card cannot be hidden')" class="layout-pinned" data-pinned role="img">
								<b-icon icon="lock-outline" size="is-small" />
							</span>
							<b-button v-else :aria-label="$t('Hide {name}', { name: card.title })" data-hide icon-left="eye-off-outline" rounded size="is-small"
								@click="show(card.name, false)" />
						</div>
					</div>
				</div>
			</section>

			<section v-if="hidden.length > 0" class="settings-card has-anatomy" data-zone="hidden">
				<div class="_head">
					<span aria-hidden="true" class="_tile"><b-icon icon="eye-off-outline" /></span>
					<div class="_text">
						<p class="_name">{{ $t('Hidden cards') }}</p>
					</div>
					<span class="_chip">{{ hidden.length }}</span>
				</div>
				<div class="_body">
					<div class="_rows">
						<div v-for="card in hidden" :key="card.name" :data-card="card.name" class="_row">
							<b-icon :icon="card.icon" :pack="card.pack" class="layout-icon" size="is-small" />
							<span class="_grow layout-name">{{ card.title }}</span>
							<b-button :aria-label="$t('Show {name}', { name: card.title })" data-show rounded size="is-small" @click="show(card.name, true)">
								{{ $t('Show') }}
							</b-button>
						</div>
					</div>
				</div>
			</section>

			<div class="settings-card is-flex is-align-items-center is-gap-1">
				<span class="is-flex-grow-1">{{ $t('Show Search Bar') }}</span>
				<b-switch v-model="search" :aria-label="$t('Show Search Bar')" data-search-bar />
			</div>
		</section>

		<footer class="modal-card-foot is-flex is-flex-wrap-wrap is-gap-1">
			<b-button :disabled="isDefault" :label="$t('Reset to the default layout')" data-reset rounded @click="reset" />
			<span class="is-flex-grow-1"></span>
			<b-button :label="$t('Cancel')" data-cancel rounded @click="$emit('close')" />
			<b-button :disabled="unread" :label="$t('Save')" data-save rounded type="is-primary" @click="save" />
		</footer>
	</div>
</template>

<script>
import isEqual from 'lodash/isEqual'
import { defaultLayout, moveInZone, moveToZone, setShown } from '@/components/dashboard/homeLayout'

const ICONS = { bar: 'dock-top', top: 'view-week-outline', side: 'dock-left', below: 'dock-bottom' }

/**
 * The layout of the new home, as a list: a card per zone, a row per card. The window changes its own copy and writes nothing:
 * it emits `save` with { layout: [{ name, show, zone }], searchBar } and then `close`; Cancel emits `close` alone.
 */
export default {
	name: 'HomeLayoutModal',
	props: {
		// the cards the account may read, in their order: { name, show, zone, title, icon, pack, zones, pinned }
		cards: { type: Array, required: true },
		searchBar: { type: Boolean, default: true },
		// the saved choice could not be read: nothing can be written over it
		unread: { type: Boolean, default: false },
	},
	emits: ['save', 'close'],
	data() {
		return {
			layout: this.cards.map(({ name, show, zone }) => ({ name, show, zone })),
			search: this.searchBar,
		}
	},
	computed: {
		// what the window knows of a card besides its place
		info() {
			return Object.fromEntries(this.cards.map(card => [card.name, card]))
		},
		zoneTitles() {
			return { bar: this.$t('Top bar'), top: this.$t('Top row'), side: this.$t('Left column'), below: this.$t('Under the apps') }
		},
		listed() {
			return this.layout.map(card => ({ ...this.info[card.name], ...card }))
		},
		groups() {
			const hints = {
				bar: this.$t('Chips beside the bell: API widgets only.'),
				top: this.$t('The measures of the box and of its backups.'),
				below: this.$t('As many columns as the width gives.'),
			}
			return Object.keys(ICONS).map(zone => ({ zone, icon: ICONS[zone], title: this.zoneTitles[zone], hint: hints[zone], cards: this.listed.filter(card => card.show && card.zone === zone) }))
		},
		hidden() {
			return this.listed.filter(card => !card.show)
		},
		isDefault() {
			return isEqual(this.layout, defaultLayout(this.layout.map(card => card.name)))
		},
	},
	methods: {
		// the focus follows the card that moved, on the button that moved it
		move(name, offset) {
			this.layout = moveInZone(this.layout, name, offset)
			this.$nextTick(() => {
				const row = [...this.$el.querySelectorAll('[data-card]')].find(el => el.dataset.card === name)
				const button = row?.querySelector(`[data-move="${offset < 0 ? 'up' : 'down'}"]`)
				;(button?.disabled ? row.querySelector('[data-move]:not([disabled])') : button)?.focus()
			})
		},
		place(name, zone) {
			this.layout = moveToZone(this.layout, name, zone)
		},
		show(name, shown) {
			this.layout = setShown(this.layout, name, shown)
		},
		reset() {
			this.layout = defaultLayout(this.layout.map(card => card.name))
		},
		save() {
			this.$emit('save', { layout: this.layout, searchBar: this.search })
			this.$emit('close')
		},
	},
}
</script>

<style lang="scss" scoped>
.layout-icon {
	flex: none;
}

// a long name of a module is cut short rather than pushing the buttons out of the row
.layout-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.layout-pinned {
	display: inline-flex;
	flex: none;
	justify-content: center;
	// the width of the button the other rows have there: the columns stay in line
	width: 2.25rem;
	opacity: 0.6;
}
</style>
