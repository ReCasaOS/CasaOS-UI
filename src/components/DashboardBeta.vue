<template>
	<div class="dashboard-beta contextmenu-canvas">
		<!-- Beta bar: says which dashboard this is and how to leave it -->
		<div class="beta-bar is-flex is-align-items-center mb-4 ml-2">
			<b-tag rounded type="is-dark">{{ $t('Beta') }}</b-tag>
			<span class="beta-title has-text-grey-100">{{ $t('New dashboard') }}<NewYearHint :now="today" /></span>
			<!-- the owner's weather (CasaOS#188), on the new dashboard only: the classic one is to go -->
			<!-- the API widgets that were made small: the strip draws them here -->
			<div id="beta-chips" class="beta-chips-place"></div>
			<WeatherWidget v-if="$store.getters.isAdmin" class="beta-weather" />
			<button :aria-label="bellLabel" class="beta-bell" type="button" @click="$refs.strip.showAttention()">
				<b-icon icon="bell-outline" size="is-20" />
				<span v-if="attentionCount > 0" class="beta-bell-count">{{ attentionCount }}</span>
			</button>
			<!-- which cards, where and in which order: each account's own layout -->
			<button :aria-label="$t('Customize the dashboard')" :title="$t('Customize the dashboard')" class="beta-bell" data-customize type="button" @click="$refs.strip.openLayout()">
				<b-icon icon="tune-variant" size="is-20" />
			</button>
			<b-button :title="$t('Back to the classic dashboard')" class="beta-leave" icon-left="arrow-u-left-top" rounded size="is-small" type="is-dark" @click="$emit('leave')">
				<span class="beta-leave-text">{{ $t('Back to the classic dashboard') }}</span>
			</b-button>
		</div>

		<!-- The health strip and the side panels (what needs a person, storage, backups); the apps go in its main column -->
		<HealthStrip v-slot="{ appWidgets }" ref="strip" :compose-apps="composeApps" :compact-tiles="compactTiles" chips-to="#beta-chips" @attention="attentionCount = $event" @searchBarChange="$emit('searchBarChange', $event)">
			<section>
				<transition name="fade">
					<SearchBar v-if="searchbarShow" />
				</transition>
			</section>
			<section>
				<CoreService v-if="$store.getters.canWrite" />
			</section>
			<section>
				<AppSection :app-widgets="appWidgets" compact system-first @compose-apps="composeApps = $event" />
			</section>
			<FleetHomeSections v-if="fleetApps && $store.getters.canWrite" />
		</HealthStrip>

		<BetaTabBar />
	</div>
</template>

<script>
import AppSection from '@/components/Apps/AppSection.vue'
import CoreService from '@/components/CoreService.vue'
import BetaTabBar from '@/components/dashboard/BetaTabBar.vue'
import HealthStrip from '@/components/dashboard/HealthStrip.vue'
import FleetHomeSections from '@/components/Fleet/HomeSections.vue'
import SearchBar from '@/components/SearchBar.vue'
import WeatherWidget from '@/components/weather/WeatherWidget.vue'
import NewYearHint from '@/newYear/NewYearHint.vue'

export default {
	name: 'DashboardBeta',
	components: {
		SearchBar,
		CoreService,
		AppSection,
		FleetHomeSections,
		HealthStrip,
		BetaTabBar,
		WeatherWidget,
		NewYearHint,
	},
	props: {
		// the compact tiles of before rather than the cards
		compactTiles: { type: Boolean, default: false },
		// the apps of the fleet's other boxes under this box's own (CasaOS#425)
		fleetApps: { type: Boolean, default: false },
		// the page's date, for the New Year sparkle
		today: { type: Date, default: undefined },
	},
	emits: ['leave', 'searchBarChange'],
	data() {
		return { attentionCount: 0, composeApps: [] }
	},
	computed: {
		bellLabel() {
			return this.attentionCount > 0 ? this.$t('Needs attention ({count})', { count: this.attentionCount }) : this.$t('Needs attention')
		},
		searchbarShow() {
			return this.$store.state.searchEngineSwitch
		},
	},
}
</script>

<style lang="scss" scoped>
// the fixed tab bar of a phone must not cover the last cards
// a stacking context below the top bar (20), like .main-content of the classic one in Home.vue:
// the cards' badges (z-index 20 and 30) must stay under the top bar's open menus (#107)
.dashboard-beta {
	position: relative;
	z-index: 10;
	padding-bottom: 4.5rem;

	@include desktop {
		padding-bottom: 0;
	}
}

// a narrow screen puts the button under the title instead of squeezing the title into four lines
.beta-bar {
	flex-wrap: wrap;
	gap: 0.5rem;
}

.beta-title {
	flex: 1 1 8rem;
}

.beta-leave {
	flex-shrink: 0;
}

// a phone: the bar on one line. The "Beta" tag says which dashboard it is, the button keeps its icon;
// both texts stay for screen readers
@include mobile {
	.beta-title {
		flex-basis: 0;
		font-size: 0;
	}

	// the icon alone, centred: Buefy's gap after an icon is for a text that is no longer seen
	.beta-leave {
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;

		:deep(.icon) {
			margin: 0 !important;
		}
	}

	.beta-leave-text {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
}

.beta-chips-place {
	display: contents;

	// the strip's own margin is for a line of chips that has no bar
	:deep(.beta-chips) {
		margin-bottom: 0;
	}
}

.beta-weather {
	flex-shrink: 0;
	color: #f1f5f9;
}

// the bell of the proposal: the number of things that need a person, on the accent
.beta-bell {
	position: relative;
	flex-shrink: 0;
	width: 2.25rem;
	height: 2.25rem;
	border: 0;
	border-radius: 0.75rem;
	background: transparent;
	color: #f1f5f9;
	cursor: pointer;

	&:hover {
		background: rgba(255, 255, 255, 0.1);
	}

	&:focus-visible {
		outline: 2px solid #fff;
	}
}

.beta-bell-count {
	position: absolute;
	top: 0;
	right: 0;
	min-width: 1.125rem;
	height: 1.125rem;
	padding: 0 0.25rem;
	border-radius: 0.5625rem;
	background: #3b82f6;
	color: #fff;
	font-size: 0.6875rem;
	font-weight: 600;
	line-height: 1.125rem;
}
</style>
