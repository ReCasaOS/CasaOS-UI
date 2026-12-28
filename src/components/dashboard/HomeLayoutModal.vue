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
							<b-select :aria-label="$t('Where {name} goes', { name: card.title })" :model-value="selected[card.name] ? `app:${selected[card.name]}` : card.zone" data-zone-select size="is-small"
								@update:model-value="place(card.name, $event)">
								<option v-for="zone in card.zones" :key="zone" :value="zone">{{ zoneTitles[zone] }}</option>
								<option v-if="selected[card.name] && !apps.some(app => app.name === selected[card.name])" :value="`app:${selected[card.name]}`" disabled>
									{{ selected[card.name] }} ({{ $t('Unavailable') }})
								</option>
								<optgroup v-if="apps.length && card.name.startsWith('custom:')" :label="$t('App tiles')">
									<option v-for="app in apps" :key="app.name" :value="`app:${app.name}`">{{ app.title }} ({{ app.name }})</option>
								</optgroup>
							</b-select>
							<b-button v-if="group.zone !== 'apps'" :aria-label="$t('Move {name} up', { name: card.title })" :disabled="index === 0" data-move="up" icon-left="chevron-up" rounded
								size="is-small" @click="move(card.name, -1)" />
							<b-button v-if="group.zone !== 'apps'" :aria-label="$t('Move {name} down', { name: card.title })" :disabled="index === group.cards.length - 1" data-move="down"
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

			<!-- the drives the box lists, for the home and the desktop alike; a drive that reports a fault is shown whatever is ticked here -->
			<section v-if="drives.length" class="settings-card has-anatomy" data-drives>
				<div class="_head">
					<span aria-hidden="true" class="_tile"><b-icon icon="harddisk" /></span>
					<div class="_text">
						<p class="_name">{{ $t('Drives shown') }}</p>
						<p class="_hint">{{ $t('A drive that reports a fault is shown even when hidden.') }}</p>
					</div>
				</div>
				<div class="_body">
					<div class="_rows">
						<div v-for="drive in drives" :key="drive.id" class="_row is-flex is-align-items-center is-gap-1">
							<input :id="`drive-${drive.id}`" :aria-label="driveName(drive)" :checked="!hide.includes(drive.id)" data-drive type="checkbox" :value="drive.id" @change="shownDrive(drive.id, $event.target.checked)">
							<input v-if="editing === drive.id" v-model="draft" :aria-label="$t('Name of this drive')" class="input is-small _grow" data-drive-name :maxlength="DRIVE_NAME_MAX" :placeholder="drive.automatic" type="text" @blur="nameDrive(drive)" @keydown.enter.prevent="nameDrive(drive)" @keydown.esc.stop.prevent="editing = ''">
							<label v-else :for="`drive-${drive.id}`" class="_grow layout-name">{{ driveName(drive) }}</label>
							<button v-if="editing !== drive.id && !drive.system" :aria-label="$t('Rename {name}', { name: driveName(drive) })" :title="$t('Rename')" class="button is-small is-ghost" data-drive-edit type="button" @click="editDrive(drive)">
								<b-icon icon="pencil-outline" size="is-small" />
							</button>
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
import { homeLayout, moveInZone, moveToZone, setShown } from '@/components/dashboard/homeLayout'
import { cleanDriveName, DRIVE_NAME_MAX } from '@/components/dashboard/shownDevices'

const ICONS = { bar: 'dock-top', top: 'view-week-outline', side: 'dock-left', below: 'dock-bottom' }

/**
 * The layout of the new home, as a list: a card per zone, a row per card. The window changes its own copy and writes nothing:
 * it emits `save` with { layout: [{ name, show, zone }], searchBar } and then `close`; Cancel emits `close` alone.
 */
// each drive's name under its id; the other ids it was named under are dropped
function namesByKey(names, drives) {
	const typed = { ...names }
	for (const drive of drives) {
		const ids = drive.ids || [drive.id]
		const name = ids.map(id => names[id]).find(Boolean)
		ids.forEach(id => delete typed[id])
		if (name)
			typed[drive.id] = name
	}
	return typed
}

export default {
	name: 'HomeLayoutModal',
	props: {
		// the cards the account may read, in their order: { name, show, zone, title, icon, pack, zones, pinned }
		cards: { type: Array, required: true },
		apps: { type: Array, default: () => [] },
		targets: { type: Object, default: () => ({}) },
		// their names in the order they have while nothing is chosen: what Reset goes back to
		order: { type: Array, required: true },
		searchBar: { type: Boolean, default: true },
		// the drives the box lists, { id, ids, label, automatic }, and the ids this account hides (CasaOS#354)
		drives: { type: Array, default: () => [] },
		hiddenDrives: { type: Array, default: () => [] },
		// what this account called its drives, by id (a name is display only: nothing is written on the disk)
		driveNames: { type: Object, default: () => ({}) },
		// the saved choice could not be read: nothing can be written over it
		unread: { type: Boolean, default: false },
	},
	emits: ['save', 'close'],
	data() {
		return {
			layout: this.cards.map(({ name, show, zone }) => ({ name, show, zone })),
			selected: { ...this.targets },
			search: this.searchBar,
			// an id of the form v0.5.348 wrote is read as the drive's id of today
			hide: [...new Set(this.hiddenDrives.map(id => this.drives.find(drive => (drive.ids || [drive.id]).includes(id))?.id ?? id))],
			// a name kept under an older id of the drive (before the box sent its serial) is read under the id of today
			typed: namesByKey(this.driveNames, this.drives),
			editing: '',
			draft: '',
			DRIVE_NAME_MAX,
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
			const groups = Object.keys(ICONS).map(zone => ({
				zone,
				icon: ICONS[zone],
				title: this.zoneTitles[zone],
				hint: hints[zone],
				cards: this.listed.filter(card => card.show && !this.selected[card.name] && card.zone === zone),
			}))
			const assigned = this.listed.filter(card => card.show && this.selected[card.name])
			if (assigned.length)
				groups.unshift({ zone: 'apps', icon: 'apps', title: this.$t('App tiles'), cards: assigned })
			return groups
		},
		hidden() {
			return this.listed.filter(card => !card.show)
		},
		untouched() {
			return homeLayout([], this.order)
		},
		isDefault() {
			return !Object.values(this.selected).some(Boolean) && isEqual(this.layout, this.untouched)
		},
	},
	methods: {
		// The focus follows the card: its row is drawn again in another place, or in another card of the window, and the control that
		// had the focus is gone with the old one. It goes to the first of `wanted` that the new row has and that is not off.
		follow(name, ...wanted) {
			this.$nextTick(() => {
				const row = [...this.$el.querySelectorAll('[data-card]')].find(el => el.dataset.card === name)
				wanted.map(selector => row?.querySelector(`${selector}:not([disabled])`)).find(Boolean)?.focus()
			})
		},
		move(name, offset) {
			this.layout = moveInZone(this.layout, name, offset, this.selected)
			this.follow(name, `[data-move="${offset < 0 ? 'up' : 'down'}"]`, '[data-move]')
		},
		place(name, zone) {
			if (name.startsWith('custom:')) {
				this.selected[name] = zone.startsWith('app:') ? zone.slice(4) : ''
				if (this.selected[name]) {
					this.follow(name, 'select')
					return
				}
			}
			this.layout = moveToZone(this.layout, name, zone)
			this.follow(name, 'select')
		},
		show(name, shown) {
			this.layout = setShown(this.layout, name, shown)
			this.follow(name, shown ? '[data-hide]' : '[data-show]')
		},
		// the button is off once it has done its work: the focus goes to what comes next
		reset() {
			this.selected = Object.fromEntries(Object.keys(this.selected).map(name => [name, '']))
			this.layout = this.untouched
			this.$nextTick(() => (this.$el.querySelector('[data-save]:not([disabled])') ?? this.$el.querySelector('[data-cancel]'))?.focus())
		},
		driveName(drive) {
			return this.typed[drive.id] || drive.automatic || drive.label
		},
		editDrive(drive) {
			this.draft = this.typed[drive.id] || ''
			this.editing = drive.id
			this.$nextTick(() => this.$el.querySelector('[data-drive-name]')?.focus())
		},
		// empty brings the automatic name back
		nameDrive(drive) {
			if (this.editing !== drive.id)
				return
			const name = cleanDriveName(this.draft)
			const typed = { ...this.typed }
			if (name)
				typed[drive.id] = name
			else
				delete typed[drive.id]
			this.typed = typed
			this.editing = ''
		},
		shownDrive(id, shown) {
			this.hide = shown ? this.hide.filter(one => one !== id) : [...this.hide, id]
		},
		save() {
			const change = { layout: this.layout, searchBar: this.search }
			if (!isEqual(this.hide, this.hiddenDrives))
				change.hiddenDrives = this.hide
			if (!isEqual(this.typed, this.driveNames))
				change.driveNames = this.typed
			if (Object.keys(this.selected).length)
				change.targets = this.selected
			this.$emit('save', change)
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
