<template>
	<div class="modal-card fleet-page touch-targets">
		<header class="modal-card-head">
			<div class="is-flex is-align-items-center is-flex-grow-1">
				<h3 ref="title" class="title is-header mb-0 mr-2" tabindex="-1">{{ $t('Fleet') }}</h3>
			</div>
			<DocsButton class="ml-2" page="fleet/fleet" />
			<NewTabButton page="fleet" />
			<button :aria-label="$t('Close')" class="close-button ml-2" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<!-- one tab at a time is mounted: a hidden tab asks nothing of the boxes -->
			<b-tabs v-model="tab" :animated="false">
				<b-tab-item :label="$t('Overview')" value="overview">
					<overview-tab v-if="tab === 'overview'" />
				</b-tab-item>
				<b-tab-item :label="$t('Containers')" value="containers">
					<containers-tab v-if="tab === 'containers'" />
				</b-tab-item>
				<b-tab-item :label="$t('Virtual Machines')" value="vms">
					<vms-tab v-if="tab === 'vms'" />
				</b-tab-item>
				<b-tab-item :label="$t('Updates')" value="updates">
					<updates-tab v-if="tab === 'updates'" />
				</b-tab-item>
				<b-tab-item :label="$t('Backups')" value="backups">
					<backups-tab v-if="tab === 'backups'" />
				</b-tab-item>
				<b-tab-item :label="$t('Journal')" value="journal">
					<journal-tab v-if="tab === 'journal'" />
				</b-tab-item>
			</b-tabs>
		</section>
	</div>
</template>

<script>
import DocsButton from '@/components/basicComponents/DocsButton.vue'
import NewTabButton from '@/components/basicComponents/NewTabButton.vue'
import BackupsTab from './BackupsTab.vue'
import ContainersTab from './ContainersTab.vue'
import JournalTab from './JournalTab.vue'
import OverviewTab from './OverviewTab.vue'
import UpdatesTab from './UpdatesTab.vue'
import VmsTab from './VmsTab.vue'

export default {
	name: 'FleetPage',
	components: { DocsButton, NewTabButton, OverviewTab, ContainersTab, VmsTab, UpdatesTab, BackupsTab, JournalTab },
	emits: ['close'],
	data() {
		return {
			tab: 'overview',
		}
	},
	mounted() {
		this.$refs.title.focus()
	},
}
</script>

<style lang="scss" scoped>
.fleet-page {
	position: relative;

	.modal-card-body {
		position: relative;
		min-height: 16rem;
	}

	:deep(.b-table .table) {
		background: transparent;
	}

	// what every tab shares: its button bar, and the line it shows when the fleet cannot be read
	:deep(.fleet-toolbar) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		margin-bottom: 0.75rem;

		.fleet-toolbar-gap {
			flex-grow: 1;
		}
	}

	// the filter chips, the status dot and the row buttons of every tab
	:deep(.fleet-chip) {
		display: inline-flex;
		gap: 0.5rem;
		align-items: center;
		min-height: 2.25rem;
		padding: 0 0.875rem;
		border: 1px solid var(--casa-border);
		border-radius: 1.125rem;
		background: var(--casa-hover-tint);
		color: inherit;
		font: inherit;
		font-weight: 600;
		cursor: pointer;

		// a finger, not a pointer
		@media (max-width: 768px), (pointer: coarse) {
			min-height: 2.75rem;
		}

		&.is-selected {
			border-color: #3b82f6;
			background: #3b82f6;
			color: #fff;
		}

		&:focus-visible {
			outline: 2px solid var(--casa-text);
			outline-offset: 2px;
		}
	}

	:deep(.fleet-chip-count) {
		font-size: 0.75rem;
		opacity: 0.85;
	}

	:deep(.fleet-dot) {
		display: inline-block;
		flex: none;
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
		background: #f14668;

		&.is-online {
			background: #3dd26b;
		}
	}

	:deep(.fleet-icon-button) {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 2.75rem;
		height: 2.75rem;
		border: 1px solid var(--casa-border);
		border-radius: 0.75rem;
		background: var(--casa-hover-tint);
		color: inherit;
		cursor: pointer;

		&:hover {
			background: var(--casa-border-subtle);
		}

		&:focus-visible {
			outline: 2px solid var(--casa-text);
			outline-offset: 2px;
		}

		&:disabled {
			opacity: 0.4;
			cursor: default;
		}
	}

	// The card every tab draws: a head (the name, the state, the actions at the right), then a line of facts and
	// tiles. In a long list it folds to its head alone.
	:deep(.fleet-tcard) {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
		padding: 0.875rem 1rem;
		border: 1px solid var(--casa-border);
		border-radius: 0.875rem;
		background: var(--casa-hover-tint);

		&.is-offline {
			border-style: dashed;
		}

		&.is-checked {
			border-color: rgba(59, 130, 246, 0.7);
			background: rgba(59, 130, 246, 0.1);
		}

		&.is-alert {
			border-color: rgba(248, 113, 113, 0.6);
		}

		&.is-folded {
			padding-block: 0.375rem;
		}
	}

	:deep(.fleet-tcard-head) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem 0.75rem;
		align-items: center;
		min-height: 2.75rem;

		h4 {
			margin: 0;
			font-size: 1rem;
			font-weight: 600;
			line-height: 1.2;
			overflow-wrap: anywhere;
		}

		.fleet-row-actions {
			align-items: center;
		}
	}

	:deep(.fleet-fold) {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 2.75rem;
		height: 2.75rem;
		margin-left: -0.5rem;
		border: 0;
		border-radius: 0.75rem;
		background: none;
		color: inherit;
		cursor: pointer;

		&:focus-visible {
			outline: 2px solid var(--casa-text);
			outline-offset: -2px;
		}
	}

	// what a folded card says on its line: in columns from one card to the next
	:deep(.fleet-fig) {
		display: flex;
		flex: 0 0 8rem;
		gap: 0.375rem;
		align-items: baseline;
		font-size: 0.8125rem;
		white-space: nowrap;
	}

	:deep(.fleet-facts) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		align-items: center;
		padding: 0.5rem 0.75rem;
		border-radius: 0.625rem;
		background: var(--casa-hover-tint);
		font-size: 0.8125rem;

		> span {
			display: inline-flex;
			flex-wrap: wrap;
			gap: 0.25rem 0.5rem;
			align-items: center;
		}

		.fleet-toolbar-gap {
			flex-grow: 1;
		}
	}

	// four tiles in a row, two by two on a phone
	:deep(.fleet-tiles) {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.625rem;

		&.is-three {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		@media (max-width: 768px) {
			&,
			&.is-three {
				grid-template-columns: repeat(2, minmax(0, 1fr));
			}
		}
	}

	:deep(.fleet-tile) {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		min-height: 5.75rem;
		padding: 0.625rem 0.75rem;
		border-radius: 0.625rem;
		background: var(--casa-hover-tint);
		font-size: 0.8125rem;

		// a tile of words, without a curve or a bar under them
		&.is-low {
			min-height: 0;
		}

		&.is-alert {
			box-shadow: inset 0 0 0 1px rgba(248, 113, 113, 0.6);
		}
	}

	:deep(.fleet-tile-label),
	:deep(.fleet-tile-sub) {
		font-size: 0.75rem;
		opacity: 0.8;
	}

	:deep(.fleet-tile-value) {
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.25;
		overflow-wrap: anywhere;

		&.is-small {
			font-size: 0.9375rem;
		}

		&.is-warning {
			color: #fbbf24;
		}

		&.is-danger {
			color: #f87171;
		}
	}

	:deep(.fleet-tile-chips) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.375rem;
	}

	// the curve or the bar, at the foot of its tile whatever stands above
	:deep(.fleet-tile-foot) {
		margin-top: auto;
	}

	:deep(.fleet-bar) {
		height: 6px;
		border-radius: 3px;
		background: var(--casa-border-subtle);
		overflow: hidden;

		span {
			display: block;
			height: 100%;
			background: #3b82f6;

			&.is-warning {
				background: #fbbf24;
			}
		}
	}

	// the Containers and Virtual Machines tabs
	:deep(.fleet-filters) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		margin-bottom: 0.75rem;

		.fleet-toolbar-gap {
			flex-grow: 1;
		}

		.fleet-search {
			width: 12rem;
		}
	}

	:deep(.fleet-selectbar) {
		padding: 0.5rem 0.875rem;
		border: 1px solid var(--casa-border);
		border-radius: 0.875rem;
		background: var(--casa-hover-tint);
	}

	:deep(.fleet-list) {
		position: relative;
		min-height: 6rem;
		border: 1px solid var(--casa-border);
		border-radius: 0.875rem;
		background: var(--casa-hover-tint);
		overflow: hidden;
	}

	// the Containers tab: the box is a header, each of its apps a card under it
	:deep(.fleet-list.is-cards) {
		border: 0;
		background: none;
		overflow: visible;

		// its box lines up with the boxes of the cards under it
		.fleet-group-head {
			padding-left: calc(1rem + 1px);
			border-radius: 0.875rem;
		}

		.fleet-group + .fleet-group {
			margin-top: 0.75rem;
			border-top: 0;
		}
	}

	:deep(.fleet-cards) {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.5rem;

		// the cards of a tab, not of a box: room for the wheel while the first read is on its way
		&.is-list {
			min-height: 6rem;
			padding-top: 0;
		}
	}

	// a line that is a card by itself: a box of the cluster
	:deep(.fleet-row.is-card) {
		min-height: 3.25rem;
		padding: 0.25rem 1rem;
		border: 1px solid var(--casa-border);
		border-radius: 0.875rem;
		background: var(--casa-hover-tint);
	}

	// the line of a card: the row of a list, without the list's rule and margins
	:deep(.fleet-tcard > .fleet-row) {
		min-height: 2.75rem;
		padding: 0;
		border-top: 0;
	}

	:deep(.fleet-group-head) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		align-items: center;
		min-height: 3.25rem;
		padding: 0.25rem 1rem 0.25rem 0.75rem;
		background: var(--casa-hover-tint);

		h4 {
			margin: 0;
			font-size: 1rem;
			font-weight: 600;
		}
	}

	:deep(.fleet-group + .fleet-group) {
		border-top: 1px solid var(--casa-border-subtle);
	}

	:deep(.fleet-group-note) {
		padding: 0.75rem 1.25rem;
		font-size: 0.8125rem;
	}

	:deep(.fleet-row) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem 0.75rem;
		align-items: center;
		min-height: 4rem;
		padding: 0.25rem 1rem 0.25rem 0.75rem;
		border-top: 1px solid var(--casa-border-subtle);

		&.is-checked {
			background: rgba(59, 130, 246, 0.1);
		}

		&.is-readonly .fleet-row-title {
			opacity: 0.7;
		}
	}

	:deep(.fleet-letter) {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 0.625rem;
		color: #fff;
		font-weight: 700;
	}

	:deep(.fleet-row-title) {
		flex: 1 1 10rem;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	:deep(.fleet-row-tags) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		flex: 0 0 12rem;
	}

	:deep(.fleet-row-backup) {
		flex: 0 0 1.375rem;
		display: inline-flex;
		justify-content: center;
	}

	:deep(.fleet-row-result) {
		flex: 0 1 11rem;
		min-width: 0;
		font-size: 0.8125rem;
	}

	// under the tiles of a card the result is a line of its own: the base above would be its height
	:deep(.fleet-tcard > .fleet-row-result) {
		flex: none;
	}

	:deep(.fleet-row-actions) {
		display: flex;
		gap: 0.375rem;
		// a small button next to a square one keeps its own height
		align-items: center;
		margin-left: auto;
	}

	// pushes what follows it to the end of its line, wherever the line is
	:deep(.fleet-toolbar-gap) {
		flex-grow: 1;
	}

	:deep(.fleet-vm-grid) {
		position: relative;
		display: grid;
		// wide enough for the name, the state and the two buttons on one line
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
		gap: 1rem;
		align-items: start;
		min-height: 6rem;
	}

	:deep(.fleet-vm-empty) {
		grid-column: 1 / -1;
	}

	:deep(.fleet-tcard-title) {
		display: flex;
		flex: 1 1 8rem;
		flex-direction: column;
		gap: 0.125rem;
		min-width: 0;
	}

	:deep(.fleet-vm-notes) {
		margin: 0.75rem 0 0;
		padding: 0;
		list-style: none;
	}

	:deep(.fleet-error) {
		display: flex;
		align-items: center;
		padding: 1rem;
	}
}
</style>

<style lang="scss">
// The modal the page opens in: wider than Statistics, the overview has nine columns.
.fleet-modal {
	.animation-content {
		width: 80rem;
		max-width: calc(100vw - 2rem) !important;
	}

	.modal-card.fleet-page {
		width: 100%;
		max-height: calc(100vh - 5rem);

		.modal-card-body {
			overflow-y: auto;
		}
	}
}
</style>
