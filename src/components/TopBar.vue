<template>
	<div class="navbar top-bar is-flex is-align-items-center _fixed-height">
		<div class="navbar-brand ml-4 _fixed-height">
			<!-- SideBar Button Start -->
			<!-- the beta dashboard has no sidebar to open (CasaOS#277): the button goes with it, on Home's condition -->
			<div v-if="hasSidebar" id="sidebar-btn" class="is-flex is-align-items-center navbar-item">
				<b-tooltip :active="!$store.state.isMobile"
					:label="sidebarIconLabel"
					position="is-right"
					type="is-dark">
					<div role="button" @click="showSideBar">
						<b-icon :icon="sidebarIcon" class="picon" pack="casa" size="is-20" />
					</div>
				</b-tooltip>
			</div>
			<!-- SideBar Button Start -->

			<!-- Account Dropmenu Start -->
			<b-dropdown ref="accountDrop"
				animation="fade1"
				aria-role="list"
				class="navbar-item is-glass"
				:close-on-click="true"
				@active-change="getUserInfo">
				<template #trigger>
					<b-tooltip :active="!$store.state.isMobile"
						:label="$t('Account')"
						position="is-right"
						type="is-dark"
						@click="$messageBus('account_setting')">
						<p role="button">
							<b-icon class="picon" icon="account-outline" pack="casa" size="is-20" />
						</p>
					</b-tooltip>
				</template>

				<b-dropdown-item :focusable="false" aria-role="menu-item" class="p-0" custom>
					<AccountPanel @close="closeMenu($refs.accountDrop)" />
				</b-dropdown-item>
			</b-dropdown>
			<!-- Account Dropmenu End -->

			<!-- Settings Dropmenu Start -->
			<b-dropdown ref="settingsDrop"
				animation="fade1"
				aria-role="list"
				class="navbar-item settings-drop is-glass"
				@active-change="onOpen">
				<template #trigger>
					<b-tooltip :active="!$store.state.isMobile"
						:label="$t('Settings')"
						position="is-right"
						type="is-dark"
						@click="$messageBus('dashboardsetting')">
						<p role="button">
							<b-icon :class="{ 'update-icon-dot': updateInfo.need_update || moduleUpdates > 0 }"
								class="picon"
								icon="control-outline"
								pack="casa"
								size="is-20" />
						</p>
					</b-tooltip>
				</template>

				<b-dropdown-item :focusable="false" aria-role="menu-item" class="p-0 touch-targets" custom>
					<div class="_settings-head">
						<h2 class="_title mb-2 has-text-weight-bold">
							{{ $t("Settings") }}
						</h2>
						<!-- below 1024px the menu is a window over the page, and nothing else says how to leave it (CasaOS#420) -->
						<button :aria-label="$t('Close')" class="close-button _settings-close" type="button" @click="closeMenu($refs.settingsDrop)">
							<b-icon icon="close-outline" pack="casa" />
						</button>
						<!-- the search (CasaOS#269): the rows of every category whose label holds the words; "/" opens it -->
						<b-input v-if="settingsCategories.length > 1" ref="settingsSearch" v-model="settingsQuery"
							:aria-label="$t('Search settings')"
							:placeholder="$t('Search settings')"
							class="_settings-search"
							icon="magnify"
							rounded
							size="is-small"
							type="search" />
					</div>

					<!-- Rows: one line (_box) or a title line with lines under it. The
					icon, the label, then the value and the control on the right; the
					lines under the title start where the label does (pl-55 ml-1). -->
					<div :class="{ 'is-in': settingsIn, 'is-searching': settingsSearching, 'has-nav': settingsCategories.length > 1 }" class="_settings-panel">
						<!-- The categories (CasaOS#269): a list on the left on a PC; on a phone the list comes first and a
						category opens over it (settingsIn), with a way back. An account that may not write has one category: no list. -->
						<nav v-if="settingsCategories.length > 1" :aria-label="$t('Settings')" aria-orientation="vertical" class="_settings-nav" role="tablist">
							<button v-for="(category, index) in settingsCategories" :id="`settings-tab-${category.id}`" :key="category.id"
								:aria-controls="`settings-${category.id}`"
								:aria-selected="!settingsSearching && category.id === currentSettingsCategory"
								:class="{ 'is-active': !settingsSearching && category.id === currentSettingsCategory }"
								:data-settings-tab="category.id"
								:tabindex="category.id === currentSettingsCategory ? 0 : -1"
								class="_settings-tab"
								role="tab"
								type="button"
								@click="openSettingsCategory(category.id)"
								@keydown="onSettingsTabKey($event, index)">
								<span :class="{ 'update-icon-dot': category.id === 'updates' && (updateInfo.need_update || moduleUpdates > 0) }" class="_settings-tab-tile">
									<b-icon :icon="category.icon" custom-size="is-size-5" size="is-20" />
								</span>
								<span class="_settings-tab-text">
									<span class="_settings-tab-name">{{ $t(category.name) }}</span>
									<span class="_settings-tab-hint">{{ $t(category.hint) }}</span>
								</span>
								<span v-if="category.id === 'updates' && updateInfo.current_version" class="_settings-tab-chip">v{{ updateInfo.current_version }}</span>
								<b-icon class="_settings-tab-chevron" custom-size="mdi-18px" icon="chevron-right" />
							</button>
						</nav>
						<div class="_settings-content">
							<p aria-live="polite" class="_settings-empty" role="status">{{ settingsSearching && settingsEmptyFor === settingsQuery ? $t('No setting matches “{query}”.', { query: settingsQuery.trim() }) : '' }}</p>
							<section v-show="settingsSearching || currentSettingsCategory === 'display'" id="settings-display"
								aria-labelledby="settings-tab-display" class="_settings-category" data-settings-category="display" role="tabpanel">
								<button v-if="settingsCategories.length > 1" class="_settings-back" type="button" @click="settingsIn = false">
									<b-icon custom-size="mdi-18px" icon="chevron-left" />
									{{ $t("Settings") }}
								</button>
								<h3 class="_settings-category-title">
									{{ $t("Display") }}
								</h3>
								<p class="_settings-category-desc">
									{{ $t("Language, theme and what your dashboard shows.") }}
								</p>
								<div class="_settings-cards">
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Language and theme") }}
										</p>
										<div class="_settings-section">
											<!-- Language Start -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('language') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="language-outline" pack="casa" size="is-20" />
													{{ $t("Language") }}
												</div>
												<div>
													<b-field>
														<b-select v-model="barData.lang" class="set-select" size="is-small" @update:model-value="saveData">
															<option v-for="lang in languages" :key="lang.lang" :value="lang.lang">
																{{ lang.name }}
															</option>
														</b-select>
													</b-field>
												</div>
											</div>
											<!-- Language End -->

											<!-- Appearance Start -->
											<!-- Desktop mode's look, chosen in Start, decides instead (CasaOS#342) -->
											<div v-if="$store.state.dashboardStyle !== 'desktop'"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('appearance') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="theme-light-dark" size="is-20" />
													{{ $t("Appearance") }}
												</div>
												<div>
													<b-field>
														<b-select v-model="theme" class="set-select" size="is-small" @update:model-value="setThemePreference">
															<option v-for="item in themes" :key="item.value" :value="item.value">
																{{ $t(item.label) }}
															</option>
														</b-select>
													</b-field>
												</div>
											</div>
											<!-- Appearance End -->

											<!-- Background Start -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('wallpaper') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="wallpaper-outline" pack="casa" size="is-20" />
													{{ $t("Wallpaper") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showChangeWallpaperModal">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Background End -->
										</div>
									</div>
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Dashboard") }}
										</p>
										<div class="_settings-section">
											<!-- Search Engine Switch Start  -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('searchBar') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="show-search-outline" pack="casa" size="is-20" />
													{{ $t("Show Search Bar") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="barData.search_switch"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="saveData" />
													</b-field>
												</div>
											</div>
											<!-- Search Engine Switch End  -->

											<!-- Search Engine Start -->
											<div v-if="barData.search_switch"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('searchEngine') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="search-outline" pack="casa" size="is-20" />
													{{ $t("Search Engine") }}
												</div>
												<div>
													<b-field>
														<b-select v-model="barData.search_engine"
															class="set-select"
															size="is-small"
															@update:model-value="saveData">
															<option v-for="item in searchEngines" :key="item.name" :value="item.url">
																{{ item.name }}
															</option>
														</b-select>
													</b-field>
												</div>
											</div>
											<!-- Search Engine End -->

											<!--  Recommended modules Switch Start  -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('recommended') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2"
														icon="display-applications-outline"
														pack="casa"
														size="is-20" />
													{{ $t("Show Recommended Apps") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="barData.recommend_switch"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="saveData" />
													</b-field>
												</div>
											</div>
											<!-- Recommended modules Switch End  -->

											<!--  Show other Docker container app(s) Switch Start  -->
											<div class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('otherDocker') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="docker-outline" pack="casa" size="is-20" />
													{{ $t("Show other Docker container app(s)") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="barData.existing_apps_switch"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="saveData" />
													</b-field>
												</div>
											</div>
											<!--  Show other Docker container app(s) Switch End  -->

											<DashboardStyleRow :bar-data="barData" :reads-a-module="readsAModule" :out="settingsRowOut('dashboardStyle')" @save="saveData" />

											<!-- the compact tiles of before rather than the cards, on the beta dashboard -->
											<div v-if="readsAModule && barData.dashboard_beta"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('compactTiles') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="view-dashboard-variant-outline" size="is-20" />
													{{ $t("Compact tiles") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="barData.dashboard_compact_tiles"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="saveData" />
													</b-field>
												</div>
											</div>

											<!-- on a master, the other boxes' apps under its own (CasaOS#425); Desktop mode has no such page -->
											<div v-if="canWrite && fleetMaster && !isDesktopStyle"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('fleetApps') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="server-network" size="is-20" />
													{{ $t("Show the apps of every fleet box") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="barData.dashboard_fleet_apps"
															class="is-flex-direction-row-reverse mr-0 _small"
															data-fleet-apps
															type="is-dark"
															@update:model-value="saveData" />
													</b-field>
												</div>
											</div>
										</div>
									</div>
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Behavior") }}
										</p>
										<div class="_settings-section">
											<!-- App Launching Start -->
											<div class="_row" :class="{ 'is-out': settingsRowOut('appLaunch') }">
												<div class="is-flex is-align-items-center">
													<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
														<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="open-in-app" size="is-20" />
														{{ $t("App launching") }}
													</div>
													<div class="ml-2">
														<b-button rounded size="is-small" type="is-dark" @click.stop="showAppLaunchModal">
															{{ $t("Configure") }}
														</b-button>
													</div>
												</div>
												<div class="pl-55 ml-1 mt-1 is-size-7 _has-text-gray _is-wrap">
													{{ $t(!$store.state.appLaunchInIframe ? "Apps open in a new tab" : $store.state.appLaunchInstalledNewTab ? "Installed apps open in a new tab" : "Apps open inside CasaOS") }}
												</div>
											</div>
											<!-- App Launching End -->

											<!-- Terminal full screen Switch Start -->
											<div v-if="$store.getters.canWrite"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('terminal') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="terminal-outline" pack="casa" size="is-20" />
													{{ $t("Open the Terminal full screen") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="terminalFullScreen"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="setTerminalFullScreen" />
													</b-field>
												</div>
											</div>
											<!-- Terminal full screen Switch End -->
										</div>
									</div>
									<div v-if="$store.getters.canWrite" class="_settings-card">
										<p class="_settings-group">
											{{ $t("For the whole box") }}
										</p>
										<div class="_settings-section">
											<!-- Footer news Start -->
											<div v-if="feedsAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('footerNews') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="rss" size="is-20" />
													{{ $t("Footer news") }}
												</div>
												<div class="ml-2">
													<b-button data-feeds-configure rounded size="is-small" type="is-dark" @click="showFeeds">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Footer news End -->

											<!-- API widgets Start -->
											<div v-if="$store.getters.isAdmin"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('apiWidgets') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="api" size="is-20" />
													{{ $t("API widgets") }}
												</div>
												<div class="ml-2">
													<b-button data-api-widgets-configure rounded size="is-small" type="is-dark" @click="showApiWidgets">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- API widgets End -->

											<!-- Weather Start -->
											<div v-if="weatherAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('weather') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="weather-partly-cloudy" size="is-20" />
													{{ $t("Weather") }}
												</div>
												<div class="ml-2">
													<b-button data-weather-configure rounded size="is-small" type="is-dark" @click="showWeather">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Weather End -->
										</div>
									</div>
								</div>
							</section>
							<section v-if="$store.getters.canWrite" v-show="settingsSearching || currentSettingsCategory === 'system'" id="settings-system"
								aria-labelledby="settings-tab-system" class="_settings-category" data-settings-category="system" role="tabpanel">
								<button v-if="settingsCategories.length > 1" class="_settings-back" type="button" @click="settingsIn = false">
									<b-icon custom-size="mdi-18px" icon="chevron-left" />
									{{ $t("Settings") }}
								</button>
								<h3 class="_settings-category-title">
									{{ $t("System") }}
								</h3>
								<p class="_settings-category-desc">
									{{ $t("How the box is reached, its hardware, and what it sends.") }}
								</p>
								<div class="_settings-cards">
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Access") }}
										</p>
										<div class="_settings-section">
											<!-- WebUI Port Start -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('port') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="port-outline" pack="casa" size="is-20" />
													{{ $t("WebUI Port") }}
												</div>
												<div class="_has-text-gray">
													{{ port }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showPortPanel">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- WebUI Port End -->

											<!-- HTTPS certificate Start: your own, for the HTTPS port (CasaOS#176) -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('certificate') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="certificate-outline" size="is-20" />
													{{ $t("HTTPS certificate") }}
												</div>
												<div class="ml-2">
													<b-button data-certificate-configure rounded size="is-small" type="is-dark" @click="showHttpsCertificate">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- HTTPS certificate End -->

											<!-- Domains Start: a domain of the owner's for an app, over HTTPS (CasaOS#294) -->
											<div v-if="$store.getters.canWrite"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('domains') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="web" size="is-20" />
													{{ $t("Domains") }}
												</div>
												<div class="ml-2">
													<b-button data-domains-configure rounded size="is-small" type="is-dark" @click="showDomains">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Domains End -->

											<!-- IP address Start: a fixed IPv4 address for a network card, with a way back (CasaOS#387) -->
											<div v-if="$store.getters.canWrite"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('ipAddress') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="ip-network-outline" size="is-20" />
													{{ $t("IP address") }}
												</div>
												<div class="ml-2">
													<b-button data-ip-address-configure rounded size="is-small" type="is-dark" @click="showNetworkAddress">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- IP address End -->

											<!-- Beta login page Switch Start: for the whole box, not this user -->
											<div v-if="$store.getters.canWrite"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('loginBeta') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="login-variant" size="is-20" />
													{{ $t("New login page (beta)") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="loginBeta"
															:disabled="loginBetaSaving"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="setLoginBeta" />
													</b-field>
												</div>
											</div>
											<!-- Beta login page Switch End -->

											<!-- Session ends with the browser Switch Start: for the whole box, the admin's as the box refuses it to the others -->
											<div v-if="$store.getters.isAdmin"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('sessionEndsWithBrowser') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="logout-variant" size="is-20" />
													{{ $t("End the session when the browser closes") }}
												</div>
												<div>
													<b-field>
														<b-switch v-model="sessionEndsWithBrowser"
															:disabled="sessionEndsWithBrowserSaving"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="setSessionEndsWithBrowser" />
													</b-field>
												</div>
											</div>
											<!-- Session ends with the browser Switch End -->

											<!-- Owner of Files' new files Start: the owner's; a box without the setting shows no row -->
											<div v-if="$store.getters.isAdmin && filesOwnerAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('filesOwner') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="folder-account-outline" size="is-20" />
													{{ $t("Owner of files written by Files") }}
												</div>
												<div class="ml-2">
													<b-button data-files-owner-configure rounded size="is-small" type="is-dark" @click="showFilesOwner">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Owner of Files' new files End -->
										</div>
									</div>
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Hardware") }}
										</p>
										<div class="_settings-section">
											<!-- Operating system Start: the way to its window and upgrade while the top bar shows no badge -->
											<div v-if="osSupportBadge"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('operatingSystem') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="information-outline" size="is-20" />
													{{ $t("Operating system") }}
												</div>
												<div class="ml-2">
													<b-button data-os-support rounded size="is-small" type="is-dark" @click="showOsSupport">
														{{ $t("Details") }}
													</b-button>
												</div>
											</div>
											<!-- Operating system End -->

											<!-- Power saving Start: the owner's, as the box refuses it to the others -->
											<div v-if="$store.getters.canWrite"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('power') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="leaf" size="is-20" />
													{{ $t("Power saving") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showPowerTuning">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Power saving End -->

											<!-- Automount USB Drive Start  -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('usb') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="usb-outline" pack="casa" size="is-20" />
													{{ $t("Automount USB Drive") }}
													<b-tooltip v-if="isRaspberryPi"
														:label="
															$t(
																'Enabling this function may cause boot failures when the Raspberry Pi device is booted from USB',
															)
														"
														multilined
														type="is-dark">
														<b-icon class="ml-1" icon="question-outline" pack="casa" size="is-small" />
													</b-tooltip>
												</div>
												<div>
													<b-field>
														<b-switch v-model="autoUsbMount"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="usbAutoMount" />
													</b-field>
												</div>
											</div>
											<!-- Automount USB Drive End  -->
										</div>
									</div>
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Privacy") }}
										</p>
										<div class="_settings-section">
											<!-- Anonymous statistics Start -->
											<div v-if="telemetryEnabled !== null" class="_row" :class="{ 'is-out': settingsRowOut('telemetry') }">
												<div class="is-flex is-align-items-center">
													<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
														<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="chart-box-outline" size="is-20" />
														{{ $t("Anonymous usage statistics") }}
													</div>
													<div>
														<b-field>
															<b-switch :model-value="telemetryEnabled"
																:disabled="telemetrySaving"
																class="is-flex-direction-row-reverse mr-0 _small"
																type="is-dark"
																@update:model-value="setTelemetry" />
														</b-field>
													</div>
												</div>
												<div class="pl-55 ml-1 mt-1 is-size-7">
													<a href="#" @click.prevent="showTelemetryPreview">{{ $t("See what is sent") }}</a>
												</div>
											</div>
											<!-- Anonymous statistics End -->
										</div>
									</div>
								</div>
							</section>
							<section v-if="$store.getters.canWrite" v-show="settingsSearching || currentSettingsCategory === 'storage'" id="settings-storage"
								aria-labelledby="settings-tab-storage" class="_settings-category" data-settings-category="storage" role="tabpanel">
								<button v-if="settingsCategories.length > 1" class="_settings-back" type="button" @click="settingsIn = false">
									<b-icon custom-size="mdi-18px" icon="chevron-left" />
									{{ $t("Settings") }}
								</button>
								<h3 class="_settings-category-title">
									{{ $t("Storage and backups") }}
								</h3>
								<p class="_settings-category-desc">
									{{ $t("Where backups go and which folders stay in sync.") }}
								</p>
								<div class="_settings-cards">
									<div class="_settings-card">
										<div class="_settings-section">
											<!-- Backup destinations Start -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('backupDestinations') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="cloud-outline" pack="casa" size="is-20" />
													{{ $t("Backup destinations") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showBackupDestinations">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Backup destinations End -->

											<!-- Folder sync Start -->
											<div v-if="showFolderSync"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('folderSync') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="autorenew" size="is-20" />
													{{ $t("Folder sync") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showCloudSync">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Folder sync End -->
										</div>
									</div>
								</div>
							</section>
							<section v-if="$store.getters.canWrite" v-show="settingsSearching || currentSettingsCategory === 'docker'" id="settings-docker"
								aria-labelledby="settings-tab-docker" class="_settings-category" data-settings-category="docker" role="tabpanel">
								<button v-if="settingsCategories.length > 1" class="_settings-back" type="button" @click="settingsIn = false">
									<b-icon custom-size="mdi-18px" icon="chevron-left" />
									{{ $t("Settings") }}
								</button>
								<h3 class="_settings-category-title">
									{{ $t("Docker and apps") }}
								</h3>
								<p class="_settings-category-desc">
									{{ $t("Where Docker keeps its data, and how apps update and restart.") }}
								</p>
								<div class="_settings-cards">
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Docker") }}
										</p>
										<div class="_settings-section">
											<!-- Docker data Start -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('dockerData') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="database-outline" size="is-20" />
													{{ $t("Docker data") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showDockerLocation">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Docker data End -->

											<!-- Docker cleanup Start: it deletes, so it is the owner's -->
											<div v-if="$store.getters.isAdmin"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('dockerCleanup') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="broom" size="is-20" />
													{{ $t("Docker cleanup") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showDockerCleanup">
														{{ $t("Clean up…") }}
													</b-button>
												</div>
											</div>
											<!-- Docker cleanup End -->

											<!-- Container engines Start: the box answers the owner only -->
											<div v-if="$store.getters.isAdmin"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('containerEngines') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="engine-outline" size="is-20" />
													{{ $t("Container engines") }}
												</div>
												<div class="ml-2">
													<b-button data-container-engines rounded size="is-small" type="is-dark" @click="showContainerEngines">
														{{ $t("Details") }}
													</b-button>
												</div>
											</div>
											<!-- Container engines End -->

											<!-- Private registries Start -->
											<div v-if="$store.getters.isAdmin && registriesAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('registries') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="docker" size="is-20" />
													{{ $t("Private registries") }}
												</div>
												<div class="ml-2">
													<b-button data-registries-configure rounded size="is-small" type="is-dark" @click="showRegistries">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Private registries End -->

											<!-- Global variables Start -->
											<div v-if="$store.getters.isAdmin"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('globalVariables') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="variable" size="is-20" />
													{{ $t("Global variables") }}
												</div>
												<div class="ml-2">
													<b-button data-global-variables-configure rounded size="is-small" type="is-dark" @click="showGlobalVariables">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Global variables End -->
										</div>
									</div>
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("App updates and health") }}
										</p>
										<div class="_settings-section">
											<!-- Automatic app updates Start: it changes apps by itself, so it is the owner's -->
											<div v-if="$store.getters.isAdmin"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('appAutoUpdate') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="update" size="is-20" />
													{{ $t("Automatic app updates") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showAppAutoUpdate">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Automatic app updates End -->

											<!-- Restart an unhealthy app Start: it restarts apps by itself, so it is the owner's -->
											<div v-if="$store.getters.isAdmin && autoHeal !== null"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('autoHeal') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" icon="restart-alert" size="is-20" />
													{{ $t("Restart an unhealthy app automatically") }}
													<b-tooltip :label="$t('An app whose health check fails for 5 minutes is restarted, 3 times at most in 6 hours. You get an alert each time.')"
														multilined
														type="is-dark">
														<b-icon class="ml-1" icon="question-outline" pack="casa" size="is-small" />
													</b-tooltip>
												</div>
												<div>
													<b-field>
														<b-switch :model-value="autoHeal"
															:disabled="autoHealSaving"
															class="is-flex-direction-row-reverse mr-0 _small"
															type="is-dark"
															@update:model-value="setAutoHeal" />
													</b-field>
												</div>
											</div>
											<!-- Restart an unhealthy app End -->
										</div>
									</div>
								</div>
							</section>
							<section v-if="$store.getters.canWrite" v-show="settingsSearching || currentSettingsCategory === 'accounts'" id="settings-accounts"
								aria-labelledby="settings-tab-accounts" class="_settings-category" data-settings-category="accounts" role="tabpanel">
								<button v-if="settingsCategories.length > 1" class="_settings-back" type="button" @click="settingsIn = false">
									<b-icon custom-size="mdi-18px" icon="chevron-left" />
									{{ $t("Settings") }}
								</button>
								<h3 class="_settings-category-title">
									{{ $t("Accounts and access") }}
								</h3>
								<p class="_settings-category-desc">
									{{ $t("Who signs in to the box, and from where.") }}
								</p>
								<div class="_settings-cards">
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Accounts") }}
										</p>
										<div class="_settings-section">
											<!-- Accounts Start -->
											<div v-if="$store.getters.isAdmin"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('accounts') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="account-multiple-outline" size="is-20" />
													{{ $t("Accounts") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showAccounts">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Accounts End -->

											<!-- Share accounts Start -->
											<div
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('shareAccounts') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="account-multiple-outline" size="is-20" />
													{{ $t("Share accounts") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showShareAccounts">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Share accounts End -->
										</div>
									</div>
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Fleet and remote access") }}
										</p>
										<div class="_settings-section">
											<!-- Fleet Start -->
											<div v-if="fleetAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('fleet') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="server-network" size="is-20" />
													{{ $t("Fleet") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showFleet">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Fleet End -->

											<!-- Remote access Start -->
											<div v-if="fleetAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('remote') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="cellphone-link" size="is-20" />
													{{ $t("Remote access") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showRemoteAccess">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Remote access End -->
										</div>
									</div>
								</div>
							</section>
							<section v-if="$store.getters.canWrite" v-show="settingsSearching || currentSettingsCategory === 'monitoring'" id="settings-monitoring"
								aria-labelledby="settings-tab-monitoring" class="_settings-category" data-settings-category="monitoring" role="tabpanel">
								<button v-if="settingsCategories.length > 1" class="_settings-back" type="button" @click="settingsIn = false">
									<b-icon custom-size="mdi-18px" icon="chevron-left" />
									{{ $t("Settings") }}
								</button>
								<h3 class="_settings-category-title">
									{{ $t("Monitoring") }}
								</h3>
								<p class="_settings-category-desc">
									{{ $t("What the box watches and how it tells you.") }}
								</p>
								<div class="_settings-cards">
									<div class="_settings-card">
										<div class="_settings-section">
											<!-- Alerts Start -->
											<div v-if="alertsAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('alerts') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="bell-outline" size="is-20" />
													{{ $t("Alerts") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showAlerts">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Alerts End -->

											<!-- Logs Start -->
											<div v-if="logsAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('logs') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="text-box-outline" size="is-20" />
													{{ $t("Logs") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showLogsSettings">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Logs End -->

											<!-- Address monitoring Start -->
											<div v-if="$store.getters.isAdmin && monitorsAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('monitors') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="web-check" size="is-20" />
													{{ $t("Address monitoring") }}
												</div>
												<div class="ml-2">
													<b-button data-monitors-configure rounded size="is-small" type="is-dark" @click="showMonitors">
														{{ $t("Configure") }}
													</b-button>
												</div>
											</div>
											<!-- Address monitoring End -->
										</div>
									</div>
								</div>
							</section>
							<section v-if="$store.getters.canWrite" v-show="settingsSearching || currentSettingsCategory === 'updates'" id="settings-updates"
								aria-labelledby="settings-tab-updates" class="_settings-category" data-settings-category="updates" role="tabpanel">
								<button v-if="settingsCategories.length > 1" class="_settings-back" type="button" @click="settingsIn = false">
									<b-icon custom-size="mdi-18px" icon="chevron-left" />
									{{ $t("Settings") }}
								</button>
								<h3 class="_settings-category-title">
									{{ $t("Updates") }}
								</h3>
								<p class="_settings-category-desc">
									{{ $t("The version of the system, when it updates, and its modules.") }}
								</p>
								<div class="_settings-cards">
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Version") }}
										</p>
										<div class="_settings-section">
											<!-- Update Start -->
											<div class="_row" :class="{ 'is-out': settingsRowOut('version') }">
												<div class="is-flex is-align-items-center">
													<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
														<b-icon class="mr-1 ml-2" icon="update-outline" pack="casa" size="is-20" />
														<div :class="{ 'update-text-dot': updateInfo.need_update }">
															{{ $t("Current version") }}
														</div>
													</div>
													<div class="_has-text-gray">
														v{{ updateInfo.current_version }}
													</div>
													<!-- the box keeps its last look for 20 minutes: this asks again now -->
													<b-tooltip v-if="!updateInfo.image_managed" :label="$t('Check for updates')" position="is-left" type="is-dark">
														<button :aria-label="$t('Check for updates')" :disabled="checkingVersion" class="_check-updates ml-1" type="button" @click="checkVersion(true)">
															<b-icon :custom-class="checkingVersion ? 'mdi-spin' : ''" custom-size="mdi-18px" icon="refresh" />
														</button>
													</b-tooltip>
													<div v-if="updateInfo.need_update" class="ml-2">
														<b-button rounded size="is-small" type="is-dark" @click="showUpdateModal">
															{{ $t("Update") }}
														</b-button>
													</div>
												</div>

												<div v-if="updateInfo.image_managed" class="is-flex is-align-items-center pl-55 ml-1 mt-1 is-size-7 _has-text-gray">
													{{ $t("Updated with the system") }}
												</div>
												<div v-else-if="!updateInfo.need_update" class="is-flex is-align-items-center pl-55 ml-1 mt-1 is-size-7 _has-text-gray">
													{{ $t(latestText) }}
													<b-icon class="ml-1" custom-size="mdi-18px" icon="check" type="is-success" />
												</div>
												<div v-else class="pl-55 ml-1 mt-1 is-size-7 _has-text-gray _is-wrap">
													{{ $t(updateText) }}
													<!-- offered on the pre-release channel: proven by the release checks, not yet a release -->
													<span v-if="updateInfo.version && updateInfo.version.prerelease" class="tag is-warning is-light ml-1" data-update-prerelease>
														{{ $t('Pre-release') }} {{ updateInfo.version.version }}
													</span>
												</div>
											</div>
											<!-- Update End -->

											<!-- Update channel Start: what the Update button offers; the night's automatic update installs releases only -->
											<div v-if="!updateInfo.image_managed && updateInfo.channel" class="_row" data-update-channel :class="{ 'is-out': settingsRowOut('channel') }">
												<div class="is-flex is-align-items-center">
													<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
														<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="source-branch" size="is-20" />
														{{ $t("Update channel") }}
													</div>
													<b-select :model-value="updateInfo.channel" :disabled="channelSaving" size="is-small" data-update-channel-select
														@update:model-value="setUpdateChannel">
														<option value="release">{{ $t("Releases") }}</option>
														<option value="prerelease">{{ $t("Pre-releases too") }}</option>
													</b-select>
												</div>
												<div v-if="updateInfo.channel === 'prerelease'" class="pl-55 ml-1 mt-1 is-size-7 _has-text-gray _is-wrap">
													{{ $t("The Update button also offers a pre-release newer than the last release. The night's automatic update still installs releases only.") }}
												</div>
											</div>
											<!-- Update channel End -->

											<!-- Automatic update Start -->
											<div v-if="autoUpdate" class="_row" :class="{ 'is-out': settingsRowOut('autoUpdate') }">
												<div class="is-flex is-align-items-center">
													<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
														<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="autorenew" size="is-20" />
														{{ $t("Update automatically") }}
													</div>
													<div>
														<b-field>
															<b-switch :model-value="autoUpdate.enabled"
																:disabled="autoUpdateSaving"
																class="is-flex-direction-row-reverse mr-0 _small"
																type="is-dark"
																@update:model-value="setAutoUpdate({ enabled: $event })" />
														</b-field>
													</div>
												</div>
												<template v-if="autoUpdate.enabled">
													<div class="is-flex is-align-items-center pl-55 ml-1 mt-1 is-size-7">
														{{ $t("Between") }}
														<b-select :model-value="autoUpdate.window.start"
															:disabled="autoUpdateSaving"
															class="set-select mx-1"
															size="is-small"
															@update:model-value="setAutoUpdate({ window_start: $event })">
															<option v-for="hour in hours" :key="hour" :disabled="hour === autoUpdate.window.end" :value="hour">
																{{ hour }}
															</option>
														</b-select>
														{{ $t("and") }}
														<b-select :model-value="autoUpdate.window.end"
															:disabled="autoUpdateSaving"
															class="set-select mx-1"
															size="is-small"
															@update:model-value="setAutoUpdate({ window_end: $event })">
															<option v-for="hour in hours" :key="hour" :disabled="hour === autoUpdate.window.start" :value="hour">
																{{ hour }}
															</option>
														</b-select>
													</div>
													<div class="pl-55 ml-1 mt-1 is-size-7 _has-text-gray _is-wrap">
														{{ $t("New releases install at night, one day after they come out, never during a backup or an app operation.") }}
													</div>
													<div :class="{ '_has-text-gray': autoUpdate.state !== 'paused' }" class="pl-55 ml-1 mt-1 is-size-7 _is-wrap">
														{{ autoUpdateStateText }}
													</div>
													<div v-if="autoUpdate.state === 'paused'" class="is-flex is-align-items-center pl-55 ml-1 mt-1 is-size-7">
														<a href="#" @click.prevent="showUpgradeLog">{{ $t("See the log") }}</a>
														<b-button :disabled="autoUpdateSaving"
															class="ml-2"
															rounded
															size="is-small"
															type="is-dark"
															@click="setAutoUpdate({ resume: true })">
															{{ $t("Try again") }}
														</b-button>
													</div>
												</template>
											</div>
											<!-- Automatic update End -->
										</div>
									</div>
									<div class="_settings-card">
										<p class="_settings-group">
											{{ $t("Packages and modules") }}
										</p>
										<div class="_settings-section">
											<!-- System Package Update Start -->
											<div v-if="!updateInfo.image_managed"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('packages') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="package-variant-closed" size="is-20" />
													{{ $t("System packages") }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click.stop="showSystemPackageUpdateModal">
														{{ $t("Check") }}
													</b-button>
												</div>
											</div>
											<!-- System Package Update End -->

											<!-- Modules Start: only against a core that has the feature -->
											<div v-if="modulesAvailable"
												class="is-flex is-align-items-center _row _box" :class="{ 'is-out': settingsRowOut('modules') }">
												<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
													<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="puzzle-outline" size="is-20" />
													<div :class="{ 'update-text-dot': moduleUpdates > 0 }">
														{{ $t("Modules") }}
													</div>
												</div>
												<div v-if="moduleUpdates > 0" class="_has-text-gray _modules-updates">
													{{ moduleUpdates === 1 ? $t("1 update") : $t("{n} updates", { n: moduleUpdates }) }}
												</div>
												<div class="ml-2">
													<b-button rounded size="is-small" type="is-dark" @click="showModules">
														{{ $t("Manage") }}
													</b-button>
												</div>
											</div>
											<!-- Modules End -->
										</div>
									</div>
								</div>
							</section>
						</div>
					</div>

					<!-- Restart or Shutdown Start -->
					<!-- the public demo has no machine to restart -->
					<div v-if="$store.getters.canWrite && !$demo"
						class="is-flex is-align-content-center is-justify-content-center _footer mt-4 pl-3 pr-3 pt-2 pb-2">
						<div class="mr-1 column is-half is-flex is-align-items-center is-justify-content-center hover-effect is-clickable _is-radius _is-normal"
							@click="power('Restart')">
							<b-icon class="mr-1" icon="restart-outline" pack="casa" />
							{{ $t(restart) }}
						</div>
						<div class="ml-1 column is-half is-flex is-align-items-center is-justify-content-center is-clickable hover-effect-attention _has-text-attention _is-radius _is-normal"
							@click="power('Shutdown')">
							<b-icon class="mr-1"
								custom-class="_has-text-attention"
								icon="shutdown-outline"
								pack="casa" />
							{{ $t(shutdown) }}
						</div>
					</div>
					<!-- Restart or Shutdown End -->
				</b-dropdown-item>
			</b-dropdown>
			<!-- Settings Dropmenu End -->

			<!-- Terminal  Start -->
			<div v-if="$store.getters.canWrite && !$demo" class="is-flex is-align-items-center ml-3 _fixed-height" @click="showTerminalPanel">
				<b-tooltip :active="!$store.state.isMobile"
					:label="$t('Terminal & Logs')"
					position="is-right"
					style="height: 1.25rem"
					type="is-dark">
					<b-icon class="picon" icon="terminal-outline" pack="casa" size="is-20" />
				</b-tooltip>
			</div>
			<!-- Terminal  End -->

			<!-- System support badge Start: the end of the system's support, and the way to its upgrade -->
			<button v-if="osSupportBadge && !osSupportBadge.far"
				:class="`is-${osSupportBadge.tone}`"
				aria-haspopup="dialog"
				class="os-support-badge ml-3"
				type="button"
				@click="showOsSupport">
				<b-icon :icon="osSupportBadge.icon" size="is-small" />
				<span>{{ $t(osSupportBadge.label, { date: osSupportBadge.date }) }}</span>
			</button>
			<!-- System support badge End -->
		</div>

		<div class="navbar-menu">
			<div class="navbar-end mr-3">
				<!-- <b-icon pack="far" icon="comment-alt"></b-icon> -->
			</div>
		</div>

		<b-modal v-model="showPower" :can-cancel="false" class="_modal" scroll="clip" width="20rem">
			<b-message @close="resetPower">
				<template #header>
					{{ $t(showPowerTitle) }}
					<img v-if="showPowerTitle === 'Now shutting down'"
						:src="$asset('/img/loading/waiting.svg')"
						alt="pending"
						class="ml-1 is-24x24">
				</template>
				<div :class="showPowerTitle === 'Now shutting down' ? 'mb-4' : ''"
					class="is-flex is-align-items-center is-justify-content-start _is-normal">
					{{ $t(showPowerMessage) }}
				</div>
			</b-message>
			<footer v-if="showPowerTitle !== 'Now shutting down'"
				class="is-flex is-flex-direction-row-reverse">
				<button
					class="ml-2 mr-5 mt-3 mb-3 pr-4 pl-4 _is-normal _has-background-blue is-flex is-align-items-center is-justify-content-center">
					{{ $t("Connecting") }}
					<img :src="$asset('/img/power/waiting-white.svg')" alt="loading" class="ml-1">
				</button>
			</footer>
		</b-modal>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { defineAsyncComponent } from 'vue'
import messages from '@/assets/lang'
import { dashboardStyle } from '@/components/dashboard/dashboardChoice'
import { currentToken, keepUser, signedInAs } from '@/desktop/signedIn'
import events from '@/events/events'
import { readThemePreference, setThemePreference } from '@/mixins/app/themePreference'
import { mixin } from '@/mixins/mixin'
import { knownLanguage } from '@/plugins/language'
import { listMonitors } from '@/service/monitors'
import { listRegistries } from '@/service/registries'
import { readsAModule } from '@/store/confirmRole'
import AccountPanel from './account/AccountPanel.vue'
import ApiWidgetEditor from './apiWidgets/ApiWidgetEditor.vue'
import { exportWidget, readImport } from './apiWidgets/share'
import DashboardStyleRow from './dashboard/DashboardStyleRow.vue'
import { opensFullScreen, setOpensFullScreen } from './logsAndTerminal/terminalLogin'
import TerminalPanel from './logsAndTerminal/TerminalPanel.vue'
import AlertsModal from './settings/AlertsModal.vue'
import ApiWidgetsModal from './settings/ApiWidgetsModal.vue'
import AppLaunchModal from './settings/AppLaunchModal.vue'
import BackupDestinations from './settings/BackupDestinations.vue'
import { pickSettingsCategory, SETTINGS_CATEGORY_KEY, settingsCategoriesFor } from './settings/categories'
import CloudSync from './settings/CloudSync.vue'
import { syncAvailable } from './settings/cloudSyncText.js'
import DomainsModal from './settings/DomainsModal.vue'
import FeedsModal from './settings/FeedsModal.vue'
import GlobalVariablesModal from './settings/GlobalVariablesModal.vue'
import HttpsCertificateModal from './settings/HttpsCertificateModal.vue'
import ModulesModal from './settings/ModulesModal.vue'
import MonitorsModal from './settings/MonitorsModal.vue'
import NetworkAddressModal from './settings/NetworkAddressModal.vue'
import { listView } from './settings/osModules'
import { osBadge } from './settings/osSupport'
import OsSupportModal from './settings/OsSupportModal.vue'
import { powerRefusal } from './settings/osUpgrade'
import PortPanel from './settings/PortPanel.vue'
import RegistriesModal from './settings/RegistriesModal.vue'
import { focusSettingsReturn, leaveSettings, openFromSettings } from './settings/reopen'
import { opensSettingsSearch, settingsRowsMatching } from './settings/search'
import SystemPackageUpdateModal from './settings/SystemPackageUpdateModal.vue'
import TelemetryPreviewModal from './settings/TelemetryPreviewModal.vue'
import UpdateModal from './settings/UpdateModal.vue'
import WeatherModal from './settings/WeatherModal.vue'

const systemConfigName = 'system'

export default {
	name: 'TopBar',
	components: {
		AccountPanel,
		DashboardStyleRow,
	},
	mixins: [mixin],
	props: {
		initBarData: {
			type: Object,
		},
	},
	data() {
		return {
			timer: 0,
			// User
			userInfo: this.$store.state.user,
			userRetried: false,
			// System
			barData: {
				lang: this.getInitLang(),
				search_engine: 'https://duckduckgo.com/?q=',
				search_switch: true,
				recommend_switch: true,
				shortcuts_switch: false, // Not used
				widgets_switch: false, // Not used
				existing_apps_switch: true,
				dashboard_beta: false,
				dashboard_compact_tiles: false,
				dashboard_fleet_apps: false,
			},
			checkingVersion: false,
			updateInfo: {
				current_version: '0',
				need_update: false,
				// true from a core whose system image owns updates and packages
				image_managed: false,
				version: Object,
			},
			isUpdating: false,
			channelSaving: false,
			latestText: 'Currently at the latest version',
			updateText: 'A new version is available!',

			port: '',
			autoUsbMount: false,
			// null until the box has answered: an older box answers 404 and the row stays hidden
			autoHeal: null,
			autoHealSaving: false,
			// null until the core answers GET /v1/sys/telemetry: a core without the
			// route shows no switch that could not work
			telemetryEnabled: null,
			// While a PUT is in flight: two answers could come back in the wrong order.
			telemetrySaving: false,
			// The view of GET /v1/sys/autoupdate: { enabled, window: { start, end },
			// state, next, last }. null until the core answers: a core older than the
			// feature shows no row.
			autoUpdate: null,
			autoUpdateSaving: false,
			// true once the core answers GET /v1/sys/alerts: a core older than the
			// feature shows no row.
			alertsAvailable: false,
			// an app management older than the private registries has no such route: no row
			registriesAvailable: false,
			// a core older than the watched addresses has no such route: no row
			monitorsAvailable: false,
			feedsAvailable: false,
			weatherAvailable: false,
			// false until the box answers; an older one has no sync call and 404s
			showFolderSync: false,
			logsAvailable: false,
			// the core answers /v1/file/owner: an older one has no such setting
			filesOwnerAvailable: false,
			// true once the core answers GET /v1/fleet: a core older than the
			// feature shows no row.
			fleetAvailable: false,
			// this box is the master of a fleet, as the core last said
			fleetMaster: false,
			// true once the core answers GET /v1/sys/modules: a core older than the
			// feature shows no row.
			modulesAvailable: false,
			// how many installed modules have a later version waiting
			moduleUpdates: 0,
			// The view of GET /v1/sys/os. null until the core answers: a core older than
			// the feature, or a call that failed, shows no badge.
			os: null,
			// The window's two selects: whole hours, 00:00 to 23:00.
			hours: Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`),
			deviceModel: '',
			// Language Sets
			languages: Object.entries(messages).map(([key, value]) => ({
				lang: key,
				name: value.lang_name,
			})),
			// The new login page: the box keeps it (the login page has no session
			// to read barData with); the router read it from the status already
			loginBeta: this.$store.state.loginStyle === 'beta',
			loginBetaSaving: false,
			// the box's: GET /v1/users/status said it before this page opened
			sessionEndsWithBrowser: this.$store.state.sessionEndsWithBrowser === true,
			sessionEndsWithBrowserSaving: false,
			// Appearance: kept in localStorage, never in barData - the login page
			// needs it before any user exists, and the server copy would overwrite it.
			theme: readThemePreference(),
			themes: [
				{ value: 'light', label: 'Light' },
				{ value: 'dark', label: 'Dark' },
				{ value: 'system', label: 'Follow the system' },
			],
			// Search Engine Sets
			searchEngines: [
				{ url: 'https://duckduckgo.com/?q=', name: 'DuckDuckGo' },
				{ url: 'https://www.google.com/search?q=', name: 'Google' },
				{ url: 'https://www.bing.com/search?q=', name: 'Bing' },
				{ url: 'https://www.startpage.com/do/search?cat=web&pl=chrome&query=', name: 'StartPage' },
				{ url: 'https://search.brave.com/search?source=web&q=', name: 'Brave' },
			],
			restart: 'Restart',
			shutdown: 'Shutdown',
			terminalFullScreen: opensFullScreen(),
			showPower: false,
			showPowerTitle: '',
			showPowerMessage: '',
			// the category last opened, kept for the next time the menu opens (CasaOS#269)
			settingsCategory: localStorage.getItem(SETTINGS_CATEGORY_KEY),
			// where a window of the menu left it, to open it there again when the window closes (settings/reopen.js)
			settingsReturn: null,
			// on a phone, a category is open over the list of categories
			settingsIn: false,
			// the search of the menu, and the last query no row shown holds
			settingsQuery: '',
			settingsEmptyFor: null,
		}
	},
	computed: {
		settingsCategories() {
			return settingsCategoriesFor(this.$store.getters.canWrite)
		},
		currentSettingsCategory() {
			return pickSettingsCategory(this.settingsCategories, this.settingsCategory)
		},
		settingsSearching() {
			return this.settingsQuery.trim() !== ''
		},
		settingsMatches() {
			return settingsRowsMatching(this.settingsQuery, key => this.$t(key))
		},
		isDesktopStyle() {
			return dashboardStyle(this.barData) === 'desktop'
		},
		canWrite() {
			return this.$store.getters.canWrite
		},
		// the classic dashboard's sidebar exists; the beta one has none (CasaOS#277)
		hasSidebar() {
			// nor does Desktop mode, whose bar shows on a phone only
			return this.$store.state.dashboardStyle !== 'desktop' && !(this.readsAModule && this.barData.dashboard_beta)
		},
		readsAModule() {
			return readsAModule(this.$store.getters)
		},
		sidebarIcon() {
			return this.$store.state.sidebarOpen ? 'close-outline' : 'menu-outline'
		},
		sidebarIconLabel() {
			return this.$store.state.sidebarOpen ? 'Hide Sidebar' : 'Show SideBar'
		},
		isRaspberryPi() {
			return this.deviceModel.toLowerCase().includes('raspberry')
		},
		// The badge for the system's end of support, or null. Its date is in the language of
		// the window it opens, which falls back to English like the window does.
		osSupportBadge() {
			return osBadge(this.os, this.$te('Operating system', this.$i18n.locale) ? this.$i18n.locale : 'en_us')
		},
		// The automatic update's state line. Paused is always the last attempt's
		// version: its second failure is what paused it.
		autoUpdateStateText() {
			const { state, next, last } = this.autoUpdate
			switch (state) {
				case 'up_to_date':
					return this.$t('Up to date')
				// without a date for the release, the core never installs it by itself
				case 'waiting':
					return next
						? this.$t('{version} will be installed after {date}', { version: next.version, date: new Date(next.not_before).toLocaleString() })
						: this.$t('A newer release is out: install it by hand')
				case 'updating':
					return this.$t('Updating…')
				case 'paused':
					return this.$t('Paused: {version} failed twice', { version: last?.version })
				default:
					return ''
			}
		},
	},
	watch: {
		// an open sidebar the button can no longer close would keep the classic content hidden (.main-content.open)
		hasSidebar(val) {
			if (!val && this.$store.state.sidebarOpen) {
				this.$store.commit('SET_SIDEBAR_CLOSE')
			}
		},
		// rows hidden by their own condition (a feature the box lacks) are not in the page: count those shown
		settingsQuery(query) {
			this.$nextTick(() => {
				this.settingsEmptyFor = this.$el.querySelector('._settings-section > :not(.is-out)') ? null : query
			})
		},
		// the role confirmed after the first render (nothing stored): the box's state is asked then
		canWrite(can) {
			if (can) {
				this.loadBox()
			}
		},
		'barData.lang': {
			handler(val, oldValue) {
				if (val === oldValue) {
					return
				}
				const lang = knownLanguage(val)
				this.$messageBus('dashboardsetting_language', lang)
				this.setLang(lang)
			},
			deep: true,
		},
		'barData.search_engine': {
			handler(val, oldValue) {
				if (val === oldValue) {
					return
				}
				this.$messageBus('dashboardsetting_searchengine', val.toString())
				this.$store.commit('SET_SEARCH_ENGINE', val)
			},
			deep: true,
		},
		'barData.search_switch': {
			handler(val, oldValue) {
				if (val === oldValue) {
					return
				}
				this.$messageBus('dashboardsetting_showsearchbar', val.toString())
				this.$store.commit('SET_SEARCH_ENGINE_SWITCH', val)
			},
			deep: true,
		},

		'barData.recommend_switch': {
			handler(val) {
				this.$store.commit('SET_RECOMMEND_SWITCH', val)
			},
			deep: true,
		},
		'barData.existing_apps_switch': function (val) {
			// an account saved before this setting has no value: shown
			this.$store.commit('SET_EXISTING_APPS_SWITCH', val !== false)
		},
		initBarData(val) {
			this.barData = val
		},
	},
	created() {
		this.barData = this.initBarData
		// this.getConfig();
	},
	mounted() {
		this.getUserInfo()
		// what a `user` session never asks: the box's own settings and state
		this.getLogs()
		if (this.canWrite) {
			this.loadBox()
		}
		// the notice's Turn off (CoreService) moves the switch too
		this.$EventBus.$on(events.TELEMETRY_CHANGED, this.onTelemetryChanged)
		// this box became, or stopped being, a master
		this.$EventBus.$on(events.FLEET_CHANGED, this.getFleet)
		// the tab bar of the beta dashboard on a phone
		this.$EventBus.$on('casaUI:openSettings', this.toggleSettings)
		// Desktop mode, which covers this bar: its Backups tool and its notices
		this.$EventBus.$on('casaUI:openBackups', this.showBackupDestinations)
		this.$EventBus.$on('casaUI:openUpdate', this.openUpdate)
	},
	beforeUnmount() {
		this.$EventBus.$off(events.TELEMETRY_CHANGED, this.onTelemetryChanged)
		this.$EventBus.$off(events.FLEET_CHANGED, this.getFleet)
		this.$EventBus.$off('casaUI:openSettings', this.toggleSettings)
		this.$EventBus.$off('casaUI:openBackups', this.showBackupDestinations)
		this.$EventBus.$off('casaUI:openUpdate', this.openUpdate)
		document.removeEventListener('keydown', this.onSettingsSlash)
	},

	methods: {
		// by its Close button: the button goes with the menu, so the focus goes back to what opened it
		closeMenu(menu) {
			menu.toggle()
			menu.$refs.trigger.focus()
		},
		// the box's settings, versions and probes: the owner's, once
		loadBox() {
			if (this.boxLoaded) {
				return
			}
			this.boxLoaded = true
			this.getPort()
			this.checkVersion()
			this.getUsbStatus()
			this.getTelemetry()
			this.getFilesOwner()
			this.getAutoUpdate()
			this.getAlerts()
			this.getMonitors()
			this.getRegistries()
			this.getFeeds()
			this.getWeather()
			this.getSync()
			this.getFleet()
			this.getModules()
			this.getOs()
			this.getHardwareInfo()
		},
		/*************************************************
		 * PART 0  Common
		 **************************************************/
		/**
		 * @description: Save CasaOs Configs
		 * @param {*}
		 * @return {*}
		 */
		// The box's login page; a box that refuses keeps the switch where it was.
		async setLoginBeta(value) {
			const style = value ? 'beta' : 'classic'
			this.loginBetaSaving = true
			try {
				await this.$api.users.setLoginStyle(style)
				this.$store.commit('SET_LOGIN_STYLE', style)
			} catch {
				this.loginBeta = !value
				this.$buefy.toast.open({
					message: this.$t('The login page could not be changed'),
					type: 'is-danger',
				})
			} finally {
				this.loginBetaSaving = false
			}
		},
		// Whether the box ends every session it opens with the browser (CasaOS#394); a box that
		// refuses keeps the switch where it was. The sessions already open go on as they were.
		async setSessionEndsWithBrowser(value) {
			this.sessionEndsWithBrowserSaving = true
			try {
				await this.$api.users.setSessionEndsWithBrowser(value)
				this.$store.commit('SET_SESSION_ENDS_WITH_BROWSER', value)
			} catch {
				this.sessionEndsWithBrowser = !value
				this.$buefy.toast.open({
					message: this.$t('The setting could not be changed'),
					type: 'is-danger',
				})
			} finally {
				this.sessionEndsWithBrowserSaving = false
			}
		},
		async saveData() {
			// written for the account the browser is signed in as: a page left open after a sign-in as
			// someone else in another tab would make its settings (Desktop mode included) that account's
			if (!signedInAs(this.$store.state.user?.username))
				return
			const saveRes = await this.$api.users.setCustomStorage(systemConfigName, this.barData)
			if (saveRes.data.success === 200) {
				// into the object the home shares, so that a later switch still reaches the dashboard
				Object.assign(this.barData, saveRes.data.data)
			}
		},

		/**
		 * @description: Handle Dropmenu state
		 * @param {boolean} isOpen
		 * @return {*}
		 */
		setTerminalFullScreen(on) {
			setOpensFullScreen(on)
		},

		settingsRowOut(id) {
			return this.settingsSearching && !this.settingsMatches.has(id)
		},

		onSettingsSlash(event) {
			if (!this.$refs.settingsSearch || !opensSettingsSearch(event))
				return
			event.preventDefault()
			this.$refs.settingsSearch.focus()
		},

		openSettingsCategory(id) {
			this.settingsQuery = ''
			this.settingsCategory = id
			this.settingsIn = true
			localStorage.setItem(SETTINGS_CATEGORY_KEY, id)
		},

		// the categories as a vertical tab list: the arrows, Home and End move to another one and open it
		onSettingsTabKey(event, index) {
			const last = this.settingsCategories.length - 1
			const to = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: last }[event.key]
			if (to === undefined)
				return
			event.preventDefault()
			const id = this.settingsCategories[(to + last + 1) % (last + 1)].id
			this.openSettingsCategory(id)
			this.$nextTick(() => this.$el.querySelector(`[data-settings-tab="${id}"]`)?.focus())
		},

		onOpen(isOpen) {
			if (isOpen) {
				// a phone opens on the list of categories, unless a window of the menu just closed: then where it was
				const back = this.settingsReturn
				this.settingsReturn = null
				this.settingsIn = Boolean(back?.inside)
				this.settingsQuery = back?.query ?? ''
				// the focus back on the control that opened the window, once the menu is drawn
				if (back)
					setTimeout(focusSettingsReturn, 200, back, this.$refs.settingsDrop)
				document.addEventListener('keydown', this.onSettingsSlash)
				this.$store.commit('SET_SIDEBAR_CLOSE')
				if (this.canWrite) {
					this.checkVersion()
					// the night may have moved it: waiting, updating, up to date
					this.getAutoUpdate()
					if (this.$store.getters.isAdmin)
						this.getAutoHeal()
				}
			} else {
				document.removeEventListener('keydown', this.onSettingsSlash)
				// Reset the text when the Settings layer closes
				// this.resetPower(true)
				this.restart = 'Restart'
				this.shutdown = 'Shutdown'
			}
		},

		/**
		 * @description: Show SideBar
		 * @param {*}
		 * @return {*}
		 */
		showSideBar() {
			this.$store.commit('TOOGLE_SIDEBAR_STATE')
		},

		/*************************************************
		 * PART 1-2  Dashboard Setting - Language
		 **************************************************/

		/**
		 * @description: Get Initnal Language
		 * @param {*}
		 * @return {string} lang
		 */
		getInitLang() {
			return knownLanguage(localStorage.getItem('lang') || this.getLangFromBrowser())
		},

		/*************************************************
		 * PART 1-2b  Dashboard Setting - Appearance
		 **************************************************/
		setThemePreference(value) {
			setThemePreference(value)
		},

		/*************************************************
		 * PART 1-3  Dashboard Setting - Web UI Port
		 **************************************************/

		/**
		 * @description: Get CasaOs WebUI port
		 * @return {*}
		 */
		getPort() {
			this.$api.sys.getServerPort().then((res) => {
				if (res.data.success == 200) {
					this.port = res.data.data
				}
			})
		},

		toggleSettings() {
			this.$refs.settingsDrop.toggle()
		},

		// The apps that update by themselves at night.
		showAppAutoUpdate() {
			openFromSettings(this, {
				component: defineAsyncComponent(() => import('./settings/AppAutoUpdateModal.vue')),
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// What apps left behind on the disk, and deleting it.
		showDockerCleanup() {
			openFromSettings(this, {
				component: defineAsyncComponent(() => import('./settings/DockerCleanupModal.vue')),
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// Docker, and Podman when it is there: versions and limits.
		showContainerEngines() {
			openFromSettings(this, {
				component: defineAsyncComponent(() => import('./settings/ContainerEnginesModal.vue')),
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// Where Docker keeps images, containers and volumes, and moving them.
		showDockerLocation() {
			openFromSettings(this, {
				// loaded when first opened: it brings the folder picker along
				component: defineAsyncComponent(() => import('./settings/DockerLocationModal.vue')),
				hasModalCard: true,
				trapFocus: true,
				// a move under way cannot be walked away from by accident
				canCancel: [],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// The accounts network shares open with, and the folders each opens.
		showShareAccounts() {
			openFromSettings(this, {
				component: defineAsyncComponent(() => import('./filebrowser/shared/SambaUsersModal.vue')),
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		showBackupDestinations() {
			openFromSettings(this, {
				component: BackupDestinations,
				hasModalCard: true,
				customClass: 'backup-modal',
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		showCloudSync() {
			openFromSettings(this, {
				component: CloudSync,
				hasModalCard: true,
				customClass: 'backup-modal',
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// Asked once, with the box's other probes: only a 404 hides the entry.
		getSync() {
			this.$api.sync.getTasks().then(() => {
				this.showFolderSync = true
			}).catch((error) => {
				this.showFolderSync = syncAvailable(error)
			})
		},

		// Asked once, from mounted(): the dialog reads the channels itself.
		getAlerts() {
			this.$api.sys.getAlerts().then(() => {
				this.alertsAvailable = true
			}).catch(() => {})
		},

		// a core older than the footer's feeds (CasaOS#180) answers 404: no row
		getFeeds() {
			this.$api.sys.getFeeds().then(() => {
				this.feedsAvailable = true
			}).catch(() => {})
		},

		// a core older than the weather (CasaOS#188) answers 404: no row
		getWeather() {
			this.$api.sys.getWeather().then(() => {
				this.weatherAvailable = true
			}).catch(() => {})
		},

		showWeather() {
			openFromSettings(this, {
				component: WeatherModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				// the top bar reads the weather again at once, not ten minutes later
				events: { close: () => this.$EventBus.$emit('casaUI:weatherChanged') },
			})
		},

		showFeeds() {
			openFromSettings(this, {
				component: FeedsModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				// the footer reads the feeds again at once, not ten minutes later
				events: { close: () => this.$EventBus.$emit('casaUI:feedsChanged') },
			})
		},

		// the owner's: another account is refused by the Gateway, and is not asked
		getMonitors() {
			if (this.$store.getters.isAdmin !== true)
				return
			listMonitors().then(() => {
				this.monitorsAvailable = true
			}).catch(() => {})
		},

		showMonitors() {
			openFromSettings(this, {
				component: MonitorsModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// the owner's: another account is refused by the box, and is not asked
		getRegistries() {
			if (this.$store.getters.isAdmin !== true)
				return
			listRegistries().then(() => {
				this.registriesAvailable = true
			}).catch(() => {})
		},

		showRegistries() {
			openFromSettings(this, {
				component: RegistriesModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		showGlobalVariables() {
			openFromSettings(this, {
				component: GlobalVariablesModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// The window says itself, on the bus, when a widget changes: nothing to do at its close. It opens the editor over itself: Escape
		// closes it only while it is the one on top.
		showApiWidgets() {
			openFromSettings(this, {
				component: ApiWidgetsModal,
				hasModalCard: true,
				trapFocus: true,
				scroll: 'keep',
				animation: 'zoom-in',
				events: {
					edit: widget => this.editApiWidget(widget),
					// an import always makes a new widget, and asks nothing of the box before its editor is open
					import: (text) => {
						const recipe = readImport(this, text)
						if (recipe)
							this.editApiWidget(null, recipe)
					},
					export: widget => exportWidget(this, widget),
				},
			}, { escape: true })
		},

		// The editor opens over the window of the widgets, and says itself on the bus what it saved. Escape does not close it: what was
		// typed, secrets among it, would be lost on a key pressed by habit.
		editApiWidget(widget, recipe = null) {
			this.$buefy.modal.open({
				component: ApiWidgetEditor,
				props: { widget, recipe },
				hasModalCard: true,
				trapFocus: true,
				canCancel: false,
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		showAlerts() {
			openFromSettings(this, {
				component: AlertsModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// Asked once, from mounted(): an AppManagement older than the feature shows no row. Loaded here, not at the
		// top, like the fleet's client below.
		getLogs() {
			return import('@/components/Logs/entry').then(({ hasLogs }) => hasLogs()).then((available) => {
				this.logsAvailable = available
			})
		},

		// Asked once, from loadBox(): the row shows once the core answers the setting
		getFilesOwner() {
			this.$api.file.getOwner().then(() => {
				this.filesOwnerAvailable = true
			}).catch(() => {})
		},

		showFilesOwner() {
			// shut the menu at the click, not once the window has loaded
			const left = leaveSettings(this)
			return import('./settings/FilesOwnerModal.vue').then(({ default: FilesOwnerModal }) => {
				openFromSettings(this, {
					component: FilesOwnerModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				}, { left })
			})
		},

		showPowerTuning() {
			// shut the menu at the click, not once the window has loaded
			const left = leaveSettings(this)
			return import('./settings/PowerTuningModal.vue').then(({ default: PowerTuningModal }) => {
				openFromSettings(this, {
					component: PowerTuningModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				}, { left })
			})
		},

		showLogsSettings() {
			// shut the menu at the click, not once the window has loaded
			const left = leaveSettings(this)
			return import('./settings/LogsSettingsModal.vue').then(({ default: LogsSettingsModal }) => {
				openFromSettings(this, {
					component: LogsSettingsModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				}, { left })
			})
		},

		// Asked once, from mounted(): the dialog reads the roles itself. The client is
		// loaded here, not at the top: the bar must not pull the store in through it.
		getFleet() {
			return import('@/service/fleet').then(({ fleetApi }) => fleetApi.status()).then((res) => {
				this.fleetAvailable = true
				this.fleetMaster = res?.data?.data?.role === 'master'
			}).catch(() => {})
		},

		showAccounts() {
			// shut the menu at the click, not once the window has loaded
			const left = leaveSettings(this)
			return import('./settings/AccountsModal.vue').then(({ default: AccountsModal }) => {
				openFromSettings(this, {
					component: AccountsModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				}, { left })
			})
		},

		// The dialog is loaded when opened, for the same reason.
		showFleet() {
			// shut the menu at the click, not once the window has loaded
			const left = leaveSettings(this)
			return import('./settings/FleetModal.vue').then(({ default: FleetModal }) => {
				openFromSettings(this, {
					component: FleetModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				}, { left })
			})
		},

		showRemoteAccess() {
			// shut the menu at the click, not once the window has loaded
			const left = leaveSettings(this)
			return import('./settings/RemoteAccessModal.vue').then(({ default: RemoteAccessModal }) => {
				openFromSettings(this, {
					component: RemoteAccessModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				}, { left })
			})
		},

		// Asked from mounted(), and again when the Modules window closes: the window reads the
		// list itself. The row shows only when something is offered, or when something is
		// installed (to be managed); it counts the updates the window would offer.
		getModules() {
			this.$api.sys.getModules().then((res) => {
				const d = res?.data?.data
				const list = Array.isArray(d?.modules) ? d.modules : []
				this.modulesAvailable = (d?.catalogue?.ok === true && list.length > 0) || list.some(m => m.installed)
				this.moduleUpdates = (listView(d)?.modules ?? []).filter(m => m.canUpdate).length
			}).catch(() => {})
		},

		// Buefy's own autoFocus is off: it would move the focus to the window's frame,
		// and the window puts it on its heading.
		showModules() {
			openFromSettings(this, {
				component: ModulesModal,
				hasModalCard: true,
				trapFocus: true,
				autoFocus: false,
				ariaRole: 'dialog',
				ariaModal: true,
				ariaLabel: this.$t('Modules'),
				canCancel: ['escape', 'outside'],
				scroll: 'keep',
				animation: 'zoom-in',
				// an update made in the window takes the dot away
				onCancel: () => this.getModules(),
				events: { close: () => this.getModules() },
			})
		},

		// Asked once, from mounted(). Nothing is shown unless the core answers with a
		// state that calls for a badge: an older core (404) and a failed call are silent.
		getOs() {
			this.$api.sys.getOs().then((res) => {
				this.os = res.data.data
			}).catch(() => {})
		},

		// Buefy's own autoFocus is off: it would move the focus to the window's frame,
		// and the window puts it on its heading. The badge gets the focus back when the
		// window closes, by Escape, a click outside or its Close button.
		showOsSupport(event) {
			const opener = event?.currentTarget
			const back = () => opener?.focus?.()
			// from its row of the Settings menu, the menu shuts and opens again when the window closes
			const fromBadge = !opener?.hasAttribute?.('data-os-support')
			openFromSettings(this, {
				component: OsSupportModal,
				hasModalCard: true,
				trapFocus: true,
				autoFocus: false,
				ariaRole: 'dialog',
				ariaModal: true,
				ariaLabel: this.$t('Operating system'),
				canCancel: ['escape', 'outside'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: {
					os: this.os,
				},
				onCancel: back,
				events: { close: back },
			}, fromBadge ? { left: { fromMenu: false } } : undefined)
		},

		/**
		 * @description: Show Port panel
		 * @return {*}
		 */
		showPortPanel() {
			openFromSettings(this, {
				component: PortPanel,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: {
					initPort: this.port,
				},
			})
		},
		showHttpsCertificate() {
			openFromSettings(this, {
				component: HttpsCertificateModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},
		showNetworkAddress() {
			openFromSettings(this, {
				component: NetworkAddressModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},
		showDomains() {
			// Escape closes the topmost window only: the confirm of a removal, not the dialog under it
			openFromSettings(this, {
				component: DomainsModal,
				hasModalCard: true,
				trapFocus: true,
				scroll: 'keep',
				animation: 'zoom-in',
			}, { escape: true })
		},
		showChangeWallpaperModal() {
			this.$EventBus.$emit(events.SHOW_CHANGE_WALLPAPER_MODAL)
			this.$refs.settingsDrop.toggle()
		},

		/*************************************************
		 * PART 1-4  Dashboard Setting - Auto USB Mount Switch
		 **************************************************/
		/**
		 * @description: Get Auto USB Mount State
		 * @return {*}
		 */
		getUsbStatus() {
			this.$api.sys.getUsbStatus().then((res) => {
				if (res.data.success == 200) {
					this.autoUsbMount = res.data.data === 'True'
				}
			})
		},

		/**
		 * @description: Enable or Disable USB Auto Mount
		 * @param {*}
		 * @return {*}
		 */
		usbAutoMount() {
			if (this.autoUsbMount) {
				this.$messageBus('dashboardsetting_automountusb', true.toString())
				this.$api.sys.toggleUsbAutoMount({ state: 'on' })
				// Show
				if (this.isRaspberryPi) {
					this.$buefy.snackbar.open({
						message: this.$t(
							'Enabling this function may cause boot failures when the Raspberry Pi device is booted from USB',
						),
						type: 'is-warning',
						position: 'is-top',
					})
				}
			} else {
				this.$messageBus('dashboardsetting_automountusb', false.toString())
				this.$api.sys.toggleUsbAutoMount({ state: 'off' })
			}
		},

		/*************************************************
		 * PART 1-4b  Dashboard Setting - Anonymous statistics
		 **************************************************/
		// Asked once, from mounted(). The row stays hidden until the core answers,
		// so the switch cannot be flipped while this is in flight.
		getTelemetry() {
			this.$api.sys.getTelemetry().then((res) => {
				this.telemetryEnabled = res.data.data.enabled
			}).catch(() => {})
		},

		// The core's `enabled` after the notice's PUT (CoreService).
		onTelemetryChanged(enabled) {
			this.telemetryEnabled = enabled
		},

		// Using the switch shows the owner knows, so it also marks the notice seen:
		// an owner who opts in here is not told about it at the next login.
		// The switch ends where the core says it is: a refused PUT puts it back.
		async setTelemetry(enabled) {
			this.telemetryEnabled = enabled
			this.telemetrySaving = true
			try {
				const res = await this.$api.sys.setTelemetry({ enabled, notice_seen: true })
				this.telemetryEnabled = res.data.data.enabled
			} catch {
				this.telemetryEnabled = !enabled
				this.$buefy.toast.open({
					message: this.$t('The setting could not be saved.'),
					type: 'is-danger',
				})
			} finally {
				this.telemetrySaving = false
			}
		},

		showTelemetryPreview() {
			openFromSettings(this, {
				component: TelemetryPreviewModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape', 'outside'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},
		/**
		 * @description: Get Hardware Info etc. Board Info
		 * @param {*}
		 * @return {*}
		 */
		getHardwareInfo() {
			this.$api.sys.hardwareInfo().then((res) => {
				if (res.data.success == 200) {
					this.deviceModel = res.data.data.drive_model
					localStorage.setItem('arch', res.data.data.arch || '')
				}
			})
		},

		/*************************************************
		 * PART 1-5  Dashboard Setting - Update
		 **************************************************/

		/**
		 * @description: Get Version info
		 * @return {*} void
		 */
		checkVersion(refresh = false) {
			this.checkingVersion = refresh
			return this.$api.sys.getVersion(refresh).then((res) => {
				if (res.data.success === 200) {
					this.updateInfo = res.data.data
					if (res.data.data.need_update) {
						this.$messageBus('dashboardsetting_versionavailable_show', true.toString())
					}
					return res.data.data
				}
			}).catch(() => {}).finally(() => {
				this.checkingVersion = false
			})
		},

		// The channel the Update button follows; the version is asked again at once, past the box's cache.
		setUpdateChannel(channel) {
			this.channelSaving = true
			return this.$api.sys.setUpdateChannel(channel).then(() => {
				this.updateInfo = { ...this.updateInfo, channel }
				this.checkVersion(true)
			}).catch(() => {
				this.$buefy.toast.open({ message: this.$t('The update channel could not be saved.'), type: 'is-danger' })
			}).finally(() => {
				this.channelSaving = false
			})
		},

		// the update window from outside the menu, on a fresh answer: a notice may be older than the box
		openUpdate() {
			return this.checkVersion().then((found) => {
				if (found?.need_update)
					this.showUpdateModal()
			})
		},

		/**
		 * @description: Open Update Modal
		 * @return {*} void
		 */
		showUpdateModal() {
			this.$messageBus('dashboardsetting_versionupdate', true.toString())
			openFromSettings(this, {
				component: UpdateModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: {
					changeLog: this.updateInfo.version.change_log,
					currentVersion: String(this.updateInfo.current_version || ''),
					newVersion: String(this.updateInfo.version.version || ''),
				},
			})
		},

		/*************************************************
		 * PART 1-5b  Dashboard Setting - Automatic update
		 **************************************************/
		getAutoHeal() {
			return this.$api.updates.autoHeal().then((res) => {
				this.autoHeal = res.data.data.enabled
			}).catch(() => {})
		},

		// The switch shows the new value at once and ends where the box says it is; it waits
		// for its write, so that two answers cannot arrive out of order.
		async setAutoHeal(enabled) {
			if (this.autoHealSaving)
				return
			const before = this.autoHeal
			this.autoHeal = enabled
			this.autoHealSaving = true
			try {
				this.autoHeal = (await this.$api.updates.setAutoHeal(enabled)).data.data.enabled
			} catch {
				this.autoHeal = before
				this.$buefy.toast.open({ message: this.$t('Unable to update at the moment!'), type: 'is-danger' })
			} finally {
				this.autoHealSaving = false
			}
		},

		// Kept as it was when the core cannot be asked: an older core never shows
		// the row, and a blip once it is shown does not take it away.
		getAutoUpdate() {
			this.$api.sys.getAutoUpdate().then((res) => {
				this.autoUpdate = res.data.data
			}).catch(() => {})
		},

		// change: any of { enabled, window_start, window_end, resume }. The row moves
		// at once and ends where the core says it is: a refused PUT puts it back.
		async setAutoUpdate(change) {
			const before = this.autoUpdate
			this.autoUpdate = {
				...before,
				enabled: change.enabled ?? before.enabled,
				window: {
					start: change.window_start ?? before.window.start,
					end: change.window_end ?? before.window.end,
				},
			}
			this.autoUpdateSaving = true
			try {
				const res = await this.$api.sys.setAutoUpdate(change)
				this.autoUpdate = res.data.data
			} catch {
				this.autoUpdate = before
				this.$buefy.toast.open({
					message: this.$t('The setting could not be saved.'),
					type: 'is-danger',
				})
			} finally {
				this.autoUpdateSaving = false
			}
		},

		// The upgrade log the night's attempts wrote, in the update dialog's own view.
		showUpgradeLog() {
			openFromSettings(this, {
				component: UpdateModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: {
					logOnly: true,
				},
			})
		},

		/**
		 * @description: Open the operating system package update modal
		 * @return {*} void
		 */
		showSystemPackageUpdateModal() {
			this.$messageBus('dashboardsetting_systempackages')
			openFromSettings(this, {
				component: SystemPackageUpdateModal,
				hasModalCard: true,
				customClass: 'network-storage-modal',
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		/**
		 * @description: Open the app launching settings modal
		 * @return {*} void
		 */
		showAppLaunchModal() {
			openFromSettings(this, {
				component: AppLaunchModal,
				hasModalCard: true,
				customClass: 'network-storage-modal',
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		/*************************************************
		 * PART 2  Userinfo
		 **************************************************/
		/**
		 * @description: Get user info
		 * @return {*} void
		 */
		async getUserInfo() {
			this.userInfo = this.$store.state.user
			this.$store.commit('SET_SIDEBAR_CLOSE')
			// always asked: the stored role gets the first render right, the server has the last word
			try {
				const askedWith = currentToken()
				const userRes = await this.$api.users.getUserInfo()
				this.userInfo = userRes.data.data
				this.$store.commit('SET_USER', this.userInfo)
				keepUser(this.userInfo, askedWith)
			} catch (error) {
				console.error(error)
				// once more shortly after: a role that never arrives would leave the account's own controls guessing
				if (!this.userRetried) {
					this.userRetried = true
					setTimeout(() => this.getUserInfo(), 3000)
				} else {
					this.$store.commit('SET_ROLE_UNCONFIRMED')
				}
			}
		},
		/*************************************************
		 * PART 3  Terminal
		 **************************************************/

		/**
		 * @description: Show Terminal panel
		 * @return {*} void
		 */
		showTerminalPanel() {
			this.$messageBus('terminallogs')
			this.$store.commit('SET_SIDEBAR_CLOSE')
			this.$buefy.modal.open({
				component: TerminalPanel,
				hasModalCard: true,
				customClass: 'terminal-modal',
				trapFocus: true,
				canCancel: [],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		power(key) {
			if (this[key.toLowerCase()] !== 'Are you sure?') {
				this[key.toLowerCase()] = 'Are you sure?'
				return
			}
			this.$refs.settingsDrop.toggle()
			this.showPower = true
			switch (key) {
				case 'Restart':
					this.$messageBus('dashboardsetting_reboot')
					this[key.toLowerCase()] = key
					this.showPowerTitle = 'Restarting now'
					this.showPowerMessage = 'Please wait for about 90 seconds.'
					break
				case 'Shutdown':
					this.$messageBus('dashboardsetting_shutdown')
					this[key.toLowerCase()] = key
					this.showPowerTitle = 'Now shutting down'
					this.showPowerMessage = 'Please wait for about 30 seconds before cutting off the power.'
					break
			}
			let timer
			const path = key === 'Shutdown' ? 'off' : 'restart'
			this.$api.sys.power(path).then((res) => {
				if (res.data.success !== 200) {
					throw new Error(res.data.message || 'Failed to perform power operation.')
				}

				this.showPowerMessage = res.data.data
				if (path === 'off') {
					return
				}
				timer = setInterval(() => {
					this.$api.users.getUserStatus().then((res) => {
						if (res.data.data.initialized) {
							clearInterval(timer)
							location.reload()
						}
					})
				}, 30000)
			}).catch((error) => {
				clearInterval(timer)
				this.resetPower()
				// a sentence of the language files, whatever failed, and never the core's own words, which a toast would show as HTML: an upgrade of
				// the operating system that works on the machine, or a restart that would not come back, has its own
				const refusal = powerRefusal(error)
				this.$buefy.toast.open({
					message: escape(refusal ? this.$t(refusal.key, refusal.params) : this.$t('Failed to perform power operation.')),
					type: 'is-danger',
				})
			})
		},
		resetPower() {
			this.showPower = false
			this.restart = 'Restart'
			this.shutdown = 'Shutdown'
		},
	},
}
</script>

<style lang="scss">
// A group of settings on one raised card, its rows parted by hairlines: the
// panel reads as a few blocks rather than a column of thirty lines.
._settings-section {
	background: var(--casa-surface-card);
	border: 1px solid var(--casa-divider-soft);
	border-radius: 12px;
	overflow: hidden;
}

._row {
	padding: 0.625rem 0.5rem 0.625rem 0;

	& + ._row {
		border-top: 1px solid var(--casa-divider-soft);
	}

	// the icon on a small tinted tile; the lines under a label still start where the label does
	._is-normal > .icon:first-child {
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 8px;
		background: var(--casa-hover-tint);
	}

	.pl-55 {
		padding-left: 2.25rem;
	}
}

// the rows of the settings menu only: this style is not scoped, and the account panel and the cards of the dialogs have rows of their own that are not
// clickable (CasaOS#218)
._settings-section ._row:hover {
	background: var(--casa-hover-tint);
}

._box {
	height: 2.5rem;
}

// The panel (CasaOS#269): the categories on the left, the open one on the right, its groups of rows
// as cards side by side. Below 1024px Buefy shows the menu as a modal: the list of categories comes
// first and a category opens over it, with a way back.
._settings-panel {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
}

._settings-nav {
	padding: 0.5rem;
}

._settings-tab {
	display: flex;
	align-items: center;
	gap: 0.625rem;
	width: 100%;
	margin-bottom: 2px;
	padding: 0.5rem 0.625rem;
	border: 0;
	border-radius: 8px;
	background: none;
	color: inherit;
	font: inherit;
	text-align: left;
	cursor: pointer;

	&:hover {
		background: var(--casa-hover-tint);
	}

	&.is-active {
		background: var(--casa-selected);

		._settings-tab-name {
			font-weight: 600;
		}
	}

	&:focus-visible {
		outline: 2px solid var(--casa-accent);
		outline-offset: -2px;
	}
}

._settings-tab-tile {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: center;
	width: 1.75rem;
	height: 1.75rem;
	border-radius: 8px;
	background: var(--casa-hover-tint);
}

._settings-tab-text {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-width: 0;
}

._settings-tab-name {
	// the menu's entries do not wrap (_dropdown.scss): a long name ("Almacenamiento y copias de
	// seguridad") goes on two lines rather than past the column
	white-space: normal;
	font-size: 0.875rem;
	line-height: 1.25rem;
}

._settings-tab-hint {
	overflow: hidden;
	color: var(--casa-text-muted);
	font-size: 0.75rem;
	line-height: 1rem;
	white-space: nowrap;
	text-overflow: ellipsis;
}

._settings-tab-chip {
	flex-shrink: 0;
	padding: 0 0.5rem;
	border-radius: 0.625rem;
	background: var(--casa-hover-tint);
	font-size: 0.6875rem;
	font-weight: 600;
	line-height: 1.25rem;
}

._settings-content {
	padding: 0.25rem 1rem 0.5rem;
}

._settings-category-title {
	margin: 0.5rem 0.5rem 0;
	color: var(--casa-text-strong);
	font-size: 1.0625rem;
	font-weight: 600;
}

._settings-category-desc {
	margin: 0.125rem 0.5rem 0;
	color: var(--casa-text-secondary);
	font-size: 0.8125rem;
	white-space: normal;
}

._settings-cards {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
	gap: 0 1rem;
	align-items: start;
}

// A grid row is as tall as its tallest card, which left a gap under a short one (CasaOS#269): floats stack each column on its own and keep
// every card in its column. Not while searching, where a hidden card would still count for :nth-child, nor without the list of categories.
// shortcut: a float cannot start above the one before it. Fine while Dashboard has at least as many rows as "Language and theme", which
// it does for the accounts that get two columns; two column wrappers in the template if a card ever breaks that.
._settings-panel.has-nav:not(.is-searching) ._settings-cards {
	display: flow-root;
	container-type: inline-size;
}

// 45rem: two of the grid's 22rem columns and their gap
@container (min-width: 45rem) {
	._settings-panel.has-nav:not(.is-searching) ._settings-card {
		float: left;
		clear: left;
		width: calc(50% - 0.5rem);

		&:nth-child(even) {
			float: right;
			clear: right;
		}
	}
}

._settings-back {
	display: flex;
	align-items: center;
	gap: 0.125rem;
	margin: 0.25rem 0 0.25rem 0.25rem;
	padding: 0.25rem;
	border: 0;
	background: none;
	color: var(--casa-accent);
	font: inherit;
	font-size: 0.875rem;
	cursor: pointer;
}

// a label wraps in its card rather than widening the panel
._settings-card ._is-normal.is-flex-grow-1 {
	min-width: 0;
	white-space: normal;
}

._settings-card ._box {
	height: auto;
	min-height: 2.5rem;
}

._settings-close.close-button {
	display: none;
}

// the title and the search on one line, under one rule
._settings-head {
	display: flex;
	align-items: center;
	gap: 1rem;
	border-bottom: 1px solid var(--casa-divider);

	._title {
		flex: 0 0 auto;
		border-bottom: 0;
	}
}

._settings-search {
	flex: 0 1 22rem;
	margin: 0.75rem 1.25rem 0.5rem auto;
}

// On a phone or a touch screen .touch-targets grows the field to 44 px; the small icon and text grow
// with it, or the magnifier sits tiny in a corner (CasaOS#269). 16 px text also keeps iOS from zooming in.
@media (max-width: 768px), (pointer: coarse) {
	._settings-search {
		&.control.has-icons-left .input {
			padding-left: 2.75rem;
			font-size: 1rem;
		}

		&.control.has-icons-left .input ~ .icon.is-left {
			width: 2.75rem;
			height: 2.75rem;
			font-size: 1.25rem;
		}
	}
}

// The search: every category with a row holding the words, under its title; a row, a card or a
// category with none is out. A row hidden by its own condition is not in the page, so :has() skips it.
._settings-panel.is-searching {
	.is-out,
	._settings-back,
	._settings-category-desc {
		display: none !important;
	}

	// apart, so a browser without :has() still hides the rows, only not their empty cards
	._settings-card:not(:has(> ._settings-section > :not(.is-out))),
	._settings-category:not(:has(._settings-section > :not(.is-out))) {
		display: none !important;
	}
}

._settings-empty {
	margin: 1.5rem 0.5rem;
	color: var(--casa-text-secondary);
	font-size: 0.875rem;
	white-space: normal;

	&:empty {
		display: none;
	}
}

@media screen and (min-width: 1024px) {
	// one height for every category, so the panel does not jump from one to another
	._settings-panel.has-nav {
		grid-template-columns: 15rem minmax(0, 1fr);
		height: min(36rem, calc(100vh - 13rem));

		._settings-nav {
			// overflow-y alone makes the other axis scroll too, and the vertical bar takes its width from the
			// rows: the list never scrolls sideways (CasaOS#342)
			overflow-x: hidden;
			overflow-y: auto;
			border-right: 1px solid var(--casa-divider);
		}

		._settings-content {
			overflow-y: auto;
		}
	}

	._settings-back,
	._settings-tab-chevron {
		display: none !important;
	}
}

@media screen and (max-width: 1023px) {
	// a search shows its results in place of the list, and the list again once it is cleared
	._settings-panel.has-nav:not(.is-in):not(.is-searching) ._settings-content,
	._settings-panel.is-in ._settings-nav,
	._settings-panel.is-searching ._settings-nav {
		display: none;
	}

	._settings-tab-chip {
		display: none;
	}

	._settings-head {
		flex-wrap: wrap;
	}

	._settings-head ._settings-close {
		display: flex;
		margin-left: auto;
		margin-right: 0.5rem;
	}

	// in the corner, where Settings has its own: the head wraps on a phone and would carry it along
	.account-panel .modal-card-head {
		position: relative;
		padding-right: 4rem;

		> ._settings-close.close-button {
			display: flex;
			position: absolute;
			top: 0.75rem;
			right: 0.75rem;
			width: 2.75rem;
			height: 2.75rem;
		}
	}

	// a long choice (ru_RU) squeezed the row's label under its select: the control goes to its own line (CasaOS#420)
	._settings-card ._box {
		flex-wrap: wrap;

		> ._is-normal {
			flex-basis: 8rem;
		}

		> :last-child {
			margin-left: auto;
		}
	}

	._settings-search {
		flex: 1 1 100%;
		margin: 0 1rem 0.75rem;
	}

	._settings-tab-chevron {
		color: var(--casa-text-muted);
	}
}

._footer {
	height: 3.5rem;
	border-top: 1px solid var(--casa-divider);
}

._title {
	font-family: var(--casa-font);
	font-size: 1rem;
	font-weight: 500;
	line-height: 1.5rem;
	letter-spacing: 0em;
	text-align: left;
	padding: 1.25rem 1.25rem 0.5rem 1.5rem;
	border-bottom: 1px solid var(--casa-divider);
}

._is-normal {
	font-family: var(--casa-font);
	font-size: 0.875rem;
	font-weight: 400;
	line-height: 1.25rem;
	letter-spacing: 0em;
	text-align: left;
}

._has-text-attention {
	color: var(--casa-text-attention);
}

// A line under a row's title that may be long: it wraps at the panel's width
// instead of setting it, the panel being as wide as its widest line.
._is-wrap {
	white-space: normal;
	contain: inline-size;
}

// the heading of a group of rows, in line with the rows' icons
._settings-group {
	margin: 1rem 0.5rem 0.375rem;
	font-size: 0.75rem;
	font-weight: 600;
	line-height: 1rem;
	color: var(--casa-text-hint);
}

._fixed-height {
	height: 2.75rem;
	min-height: 2.75rem;
}

.top-bar {
	position: relative;
	z-index: 20;
	height: 2.75rem;
	background: var(--casa-surface);

	.navbar-brand {
		margin-left: 1.25rem;

		.picon {
			cursor: pointer;
		}

		.navbar-item {
			height: 2.75rem;
			padding: 0.75rem 0.75rem 0.5rem;

			.icon {
				&:only-child {
					margin-left: 0;
					margin-right: 0;
				}
			}
		}

		.dropdown + .dropdown {
			margin-left: 0;
		}

		.dropdown-trigger,
		.tooltip-trigger {
			height: 1.5rem;
		}

		.dropdown-menu {
			margin-top: 0.5rem;
			// on a phone, the width Buefy leaves the panel, with its margins
			min-width: min(22.5rem, calc(100vw - 2rem));

			.dropdown-content {
				background: var(--casa-surface);
				border-radius: 10px;
				// Taller than the window, the settings scroll down to Shutdown. On a
				// desktop only: below 1024px Buefy's mobile modal scrolls the menu
				// itself, and a second cap here scrolled inside it.
				@media screen and (min-width: 1024px) {
					max-height: calc(100vh - 4rem);
				}

				.dropdown-item {
					padding: 0.875rem 1.25rem;
					text-align: left;

					.item {
						height: 2rem;
					}
				}
			}
		}

		// only the settings panel is wide on a PC; the Account menu keeps its own width (#106)
		.settings-drop .dropdown-menu {
			@media screen and (min-width: 1024px) {
				width: min(72rem, calc(100vw - 5.5rem));
			}
		}
	}

	.set-select {
		.select {
			&::after {
				border-color: var(--casa-control-border) !important;
			}
		}

		select {
			background-color: transparent !important;
			border-color: var(--casa-control-border) !important;

			// Chromium paints the native list on the select's own background, which
			// is transparent here: white, under dark's light text. Give the options
			// a surface of their own.
			option {
				background-color: var(--casa-surface);
				color: var(--casa-text);
			}
		}
	}

	// the selects of the rows, one width: Language and Appearance line up
	._box .set-select select {
		min-width: 9.5rem;
	}

	// a label keeps its distance from its control: the widest row sets the
	// panel's width, and would otherwise run into its switch
	.dropdown-item ._is-normal.is-flex-grow-1 {
		padding-right: 1rem;
	}

	// In Buefy's mobile modal the panel has the phone's width, not its widest
	// row's: a long label wraps and its row grows, instead of pushing its
	// control off the panel.
	@media screen and (max-width: 1023px) {
		.dropdown-item ._is-normal.is-flex-grow-1 {
			min-width: 0;
			white-space: normal;
		}

		._box {
			height: auto;
			min-height: 2.5rem;
		}
	}

	.field {
		line-height: 1rem;
	}

	.switch {
		&.is-flex-direction-row-reverse {
			.control-label {
				padding-left: 0;
				padding-right: calc(0.75em - 1px);
			}
		}

		// TODO: remove this when the switch to be component.
		&._small input[type="checkbox"] {
			& + .check {
				width: 2.286em;
				height: 1.429em;
				padding: 0;

				&::before {
					width: 1.143em;
					height: 1.143em;
					margin-left: 2px;
					margin-right: 2px;
				}
			}

			&:checked + .check {
				&::before {
					transform: translate3d(80%, 0, 0);
				}
			}
		}
	}

	.button {
		&.is-small {
			height: 2em;
		}

		// a tint with a hairline rather than a dark pill lost on the dark panel
		&.is-dark {
			background: var(--casa-hover-tint);
			border: 1px solid var(--casa-divider);
			color: var(--casa-text);

			&:hover {
				background: var(--casa-active);
			}
		}
	}

	.icon {
		color: var(--casa-text-secondary);
	}
}

// The badge of a system whose security updates have ended or end soon: the text in
// the ordinary text colour on a tint, so it reads at AA in both themes; the border
// and the icon carry the colour (amber, then the app's red-orange for ended).
.top-bar .os-support-badge {
	--os-badge-signal: var(--casa-text-warning);

	display: inline-flex;
	align-items: center;
	// the brand row stretches its children to the bar's height: a pill, not a block
	align-self: center;
	flex-shrink: 1;
	gap: 0.25rem;
	// The icons before it take up to 12rem on a phone: the text wraps to a second line
	// rather than leave the screen (it is longer in French).
	max-width: calc(100vw - 12.5rem);
	min-width: 0;
	min-height: 2rem;
	padding: 0.125rem 0.625rem 0.125rem 0.375rem;
	border: 1px solid var(--os-badge-signal);
	border-radius: 9999px;
	background: var(--casa-warning-tint);
	color: var(--casa-text);
	font-size: 0.75rem;
	line-height: 1.1;
	text-align: left;
	white-space: normal;
	cursor: pointer;

	&.is-danger {
		--os-badge-signal: var(--casa-text-attention);

		background: var(--casa-danger-tint);
	}

	&.is-neutral {
		--os-badge-signal: var(--casa-text-muted);

		border-color: var(--casa-border-strong);
		background: var(--casa-surface-raised);
	}

	&:focus-visible {
		outline: 2px solid var(--os-badge-signal);
		outline-offset: 2px;
	}

	.icon {
		flex-shrink: 0;
		color: var(--os-badge-signal);
	}

	// a phone, support far off: the icon alone, the words for screen readers and in the dialog it opens.
	// An end that is near (warning, danger) keeps its words
	&.is-neutral {
		@include mobile {
			flex-shrink: 0;
			padding: 0.375rem;

			> span:not(.icon) {
				position: absolute;
				width: 1px;
				height: 1px;
				overflow: hidden;
				clip: rect(0 0 0 0);
				white-space: nowrap;
			}
		}
	}
}

// the "check for updates" icon next to the version: a bare button, as quiet as the text around it
._check-updates {
	display: flex;
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	opacity: 0.6;
	cursor: pointer;

	&:hover:not(:disabled),
	&:focus-visible {
		opacity: 1;
	}
}

.update-text-dot {
	position: relative;

	&::after {
		content: "";
		position: absolute;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background-color: $danger;
		right: -0.5rem;
		top: 0rem;
	}
}

.update-icon-dot {
	position: relative;

	&::after {
		content: "";
		position: absolute;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background-color: $danger;
		right: 0;
		top: 0;
	}
}

#sidebar-btn {
	display: none !important;
}

@media screen and (max-width: 480px) {
	#sidebar-btn {
		display: flex !important;
	}
}

// TODO
._is-normal {
	/* Text 400Regular/Text03 */
	font-family: var(--casa-font);
	font-style: normal;
	font-weight: 400;
	font-size: 0.875rem;
	line-height: 1.25rem;
	/* or 143% */
	font-feature-settings: "pnum" on, "lnum" on;
}

._has-background-blue {
	background: hsla(208, 100%, 75%, 1);
}

._modal {
	.modal-content {
		border-radius: 0.625rem;

		.message {
			margin-bottom: 0rem;
			border-radius: 0rem;

			.message-header {
				background: var(--casa-surface);
				border-bottom: 1px solid var(--casa-border-faint);
				//margin-top: 1.25rem;
				//margin-left: 1.5rem;
				padding: 1.25rem 1.5rem 0.75rem 1.5rem;

				> div {
					display: flex;
					//align-items: center;
					justify-content: center;
					vertical-align: middle;

					color: var(--casa-text);

					font-family: var(--casa-font);
					font-size: 1rem;
					font-weight: 500;
					line-height: 1.5rem;
					letter-spacing: 0em;
					text-align: left;
					font-feature-settings: "pnum" on, "lnum" on;

					.is-24x24 {
						width: 1.5rem;
						height: 1.5rem;
					}
				}

				> button {
					width: 1.5rem;
					height: 1.5rem;
					max-height: 1.5rem;
					max-width: 1.5rem;
					min-height: 1.5rem;
					min-width: 1.5rem;
					display: none;
				}
			}

			.message-body {
				background: var(--casa-surface);
				padding-top: 1rem;
				padding-bottom: 1rem;
			}
		}

		footer {
			background: var(--casa-surface);
			border: 1px solid var(--casa-border-faint);

			button {
				border-radius: 0.875rem;
				border: none;
				color: hsla(0, 0%, 100%, 1);
				height: 2rem;

				img {
					width: 1.25rem;
					height: 1.25rem;
				}
			}
		}
	}
}
</style>
