<template>
	<section class="compose-config">
		<!-- one service: its tab would only repeat the app's name, so the row is hidden (CasaOS#275) -->
		<b-tabs :class="{ 'is-single': Object.keys(configData.services || {}).length < 2 }" class="has-text-full-03" style="height: 100%" :model-value="tabInView" @update:model-value="shown = $event">
			<b-tab-item v-for="(service, key) in configData.services" :key="key" :label="key" :value="key" @click="current_service = key">
				<VeeForm :ref="`${key}valida`" v-slot="{ errors: refused }" as="span">
					<!-- the sections in a list on the left, one shown at a time (CasaOS#275), or all of them under "Show all"
						(CasaOS#298); hidden ones stay in the page (v-show): their fields are saved and checked as those in view -->
					<div class="_form">
						<nav :aria-label="$t('Sections')" aria-orientation="vertical" class="cc-nav" role="tablist">
							<button v-for="(id, index) in TAB_IDS" :id="`cc-tab-${key}-${id}`" :key="id"
								:aria-controls="`cc-${key}-${id}`"
								:aria-selected="String(tabIn(key) === id)"
								:class="{ 'is-active': tabIn(key) === id }"
								:data-section="id"
								:tabindex="tabIn(key) === id ? 0 : -1"
								class="cc-tab"
								role="tab"
								type="button"
								@click="pick(key, id)"
								@keydown="onSectionKey($event, key, index)">
								<template v-for="made in [card(key, id, service, refused)]" :key="made.icon">
									<span :class="made.tone" aria-hidden="true" class="cc-tab-tile"><b-icon :icon="made.icon" custom-size="mdi-18px" /></span>
									<span class="cc-tab-text">
										<span class="cc-tab-name">{{ made.name }}</span>
										<span v-if="made.summary" class="cc-tab-hint">{{ made.summary }}</span>
									</span>
									<span v-if="made.chip" :class="made.chip.tone" class="cc-tab-chip">{{ made.chip.text }}</span>
								</template>
							</button>
						</nav>
						<div :id="`cc-${key}-all`" :class="{ 'is-all': showAll }" class="cc-content" v-bind="panelOf(key, 'all')">
							<section v-show="visible(key, 'image')" :id="`cc-${key}-image`" class="cc-section" v-bind="panelOf(key, 'image')">
								<h3 class="cc-title">{{ cardName('image') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.image) }}</p>
								<!-- A service with a build section runs the image built on this box from its
						Dockerfile. It may name no image at all, and CasaOS never builds, so there
						is no image or tag to pick here, and none to require: required, it blocked
						every save of such an app before a request was even sent. -->
								<b-field v-if="service.build" :label="$t('Docker Image')" class="mb-3">
									<p class="has-text-full-03">
										{{ service.image ? `${service.image} · ` : '' }}{{ $t('Built on this box from its Dockerfile.') }}
									</p>
								</b-field>
								<b-field v-else class="mb-0" group-multiline grouped>
									<VeeField v-slot="{ errors, meta }" :model-value="getFirstField(service.image)" name="Image0" rules="required">
										<b-field :label="`${$t('Docker Image')} *`" :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }" class="mb-3 is-flex-grow-1 mr-3">
											<b-input :key="service.image" :readonly="state === 'update' || serviceStableVersion !== ''" :model-value="getFirstField(service.image)" :placeholder="$t('e.g.,hello-world:latest')" @update:model-value="(V) => changeIcon(V)" @blur="
												(E) => {
													return (service.image = service.image.split(':')[1]
														? `${E.target.value}:${service.image.split(':')[1]}`
														: E.target.value);
												}
											" />
										</b-field>
									</VeeField>

									<b-dropdown aria-role="menu" trap-focus>
										<template #trigger>
											<VeeField v-slot="{ errors, meta }" :model-value="getLateField(service.image)" name="Image1" rules="required">
												<b-field :label="$t('Tag')"
													:message="errors"
													:type="{ 'is-danger': errors[0], 'is-success': meta.valid }">
													<b-input icon-pack="casa"
														icon-right="down-outline"
														class="is-flex-grow-1"
														:model-value="getLateField(service.image)"
														@update:model-value="
															(V) => {
																service.image = `${service.image.split(':')[0]}:${V}`;
															}
														" />
												</b-field>
											</VeeField>
										</template>
										<b-dropdown-item key="latest"
											@click="
												() => {
													service.image = `${service.image.split(':')[0]}:latest`;
												}
											">
											latest
										</b-dropdown-item>
										<b-dropdown-item v-show="serviceStableVersion !== '' && firstAppName === key"
											key="stable"
											@click="
												() => {
													service.image = `${service.image.split(':')[0]}:${serviceStableVersion}`;
												}
											">
											stable({{ serviceStableVersion }})
										</b-dropdown-item>
										<!-- what the box found in the registry: chosen here, never applied by itself -->
										<b-dropdown-item v-for="version in newerVersions(key)" :key="`newer-${version.tag}`" :data-newer="version.tag"
											@click="service.image = `${repoOf(service.image)}:${version.tag}`">
											{{ version.tag }} ({{ $t(version.label) }})
										</b-dropdown-item>
									</b-dropdown>
								</b-field>
								<p v-if="newerVersions(key).length" class="is-size-7 _has-text-gray mb-3" data-newer-hint>
									{{ $t('Newer versions of this image: {list}. Choose one in the Tag list; a major version can change how the app works.', { list: newerVersions(key).map(version => `${version.tag} (${$t(version.label)})`).join(', ') }) }}
								</p>

							</section>
							<section v-show="visible(key, 'general')" :id="`cc-${key}-general`" class="cc-section" v-bind="panelOf(key, 'general')">
								<h3 class="cc-title">{{ cardName('general') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.general) }}</p>
								<VeeField v-slot="{ errors, meta }" :model-value="ice_i18n(configData['x-casaos'].title)" name="composeAppName" rules="required">
									<b-field :label="`${$t('App Name')} *`" :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }">
										<b-input :placeholder="$t('e.g.,Your App Name')" :model-value="ice_i18n(configData['x-casaos'].title)" @blur="(E) => setTitle(E.target.value)" />
									</b-field>
								</VeeField>

								<b-field v-if="key === firstAppName" :label="$t('Icon URL')">
									<p class="control">
										<span class="button is-static container-icon">
											<b-image :key="appIcon" :src="appIcon" :src-fallback="$asset('/img/app/default.svg')" class="is-32x32" ratio="1by1" />
										</span>
									</p>
									<b-input v-model="configData['x-casaos'].icon" :placeholder="$t('Your custom icon URL')" expanded />
								</b-field>

								<b-field v-if="key === firstAppName" class="cc-webui" label="Web UI">
									<b-select v-model="configData['x-casaos'].scheme">
										<option value="http">
											http://
										</option>
										<option value="https">
											https://
										</option>
									</b-select>
									<b-input v-model="configData['x-casaos'].hostname" :placeholder="baseUrl" expanded />
									<b-autocomplete v-model="configData['x-casaos'].port_map" :data="bridgePorts(configData.services)" :open-on-focus="true" :placeholder="$t('Port')" class="has-colon" field="hostname" @select="(option) => (portSelected = option)" />
									<b-input v-model="configData['x-casaos'].index" :placeholder="`/index.html ${$t('[Optional]')}`" expanded />
								</b-field>

							</section>
							<section v-show="visible(key, 'network')" :id="`cc-${key}-network`" class="cc-section" v-bind="panelOf(key, 'network')">
								<h3 class="cc-title">{{ cardName('network') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.network) }}</p>
								<b-field :label="$t('Network')">
									<b-select :model-value="networkOf(service)" expanded placeholder="Select" @update:model-value="(v) => patchNetworkValue(v, service, key)">
										<!-- the network the file of the app names ("default", one of its own): the box lists its networks under
										their Docker names, and the field stayed empty. It stays in the list once another one is picked,
										so the way back is there. -->
										<option v-if="ownNetworks[key]?.name && !listsNetwork(ownNetworks[key].name)" :value="ownNetworks[key].name">
											{{ ownNetworks[key].name }}
										</option>
										<optgroup v-for="net in appendNetworks" :key="net.driver" :label="net.driver">
											<option v-for="(option, index) in net.networks" :key="option.name + index" :value="option.name">
												{{ option.name }}
											</option>
										</optgroup>
									</b-select>
								</b-field>

								<Ports v-if="showPorts(service)" v-model="service.ports" :ports_in_use="ports_in_use" :show-host-post="showHostPort(service)" />

							</section>
							<section v-show="visible(key, 'volumes')" :id="`cc-${key}-volumes`" class="cc-section" v-bind="panelOf(key, 'volumes')">
								<h3 class="cc-title">{{ cardName('volumes') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.volumes) }}</p>
								<VolumesInputGroup v-model="service.volumes" :label="$t('Volumes')" :message="$t('No volumes now, click “+” to add one.')" type="volume" />
							</section>
							<section v-show="visible(key, 'environment')" :id="`cc-${key}-environment`" class="cc-section" v-bind="panelOf(key, 'environment')">
								<h3 class="cc-title">{{ cardName('environment') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.environment) }}</p>
								<EnvInputGroup v-model="service.environment" filterable :label="$t('Environment Variables')" :message="$t('No environment variables now, click “+” to add one.')" />
								<template v-if="labelsSupported && service.labels">
									<EnvInputGroup v-model="service.labels" :label="$t('Labels')" :message="$t('No labels now, click “+” to add one.')" />
									<p v-for="(problem, index) in labelProblemsOf(key, service)" :key="index" class="help is-danger mb-2">
										{{ $t(problem.text, problem.params || {}) }}
									</p>
								</template>
							</section>
							<section v-show="visible(key, 'devices')" :id="`cc-${key}-devices`" class="cc-section" v-bind="panelOf(key, 'devices')">
								<h3 class="cc-title">{{ cardName('devices') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.devices) }}</p>
								<!-- null when the box cannot say (an older box, not the owner): then no button. Above the rows,
								so a tick does not move the list under the finger -->
								<HostDevicePicker v-if="hostDevices" :devices="hostDevices" :service="service" />
								<InputGroup :devices="service.devices" :label="$t('Devices')" :message="$t('No devices now, click “+” to add one.')" type="device" />
								<CommandsInput v-model="service.command" :label="$t('Container Command')" :message="$t('No commands now, click “+” to add one.')" />

							</section>
							<section v-show="visible(key, 'resources')" :id="`cc-${key}-resources`" class="cc-section" v-bind="panelOf(key, 'resources')">
								<h3 class="cc-title">{{ cardName('resources') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.resources) }}</p>
								<!-- the name inside the switch, as for the GPU: one line, and a click on the word toggles it -->
								<div class="mb-4">
									<b-switch v-model="service.privileged" data-privileged-switch>
										<span class="has-text-weight-semibold">{{ $t('Privileged') }}</span>
									</b-switch>
									<!-- outside the switch: a click inside its label would toggle it -->
									<p class="help" data-privileged-help>{{ $t('Full access to the host. Use with care.') }}</p>
								</div>

								<!-- gpuInfo is null when the box cannot say (older box, not the owner): then no switch.
								No card on the box: no switch either, unless this service has it on, so it can be turned off -->
								<div v-if="gpuInfo && (gpuInfo.reason !== 'no_card' || service.gpu || fileGpuPath(service))" class="mb-4">
									<!-- the name and the status are the label's own text: the input is named by the first and described by the second, one pair per service -->
									<b-switch v-model="service.gpu" data-gpu-switch>
										<span class="has-text-weight-semibold">{{ $t('Use the GPU') }}</span>
										<span :id="`gpu-status-${key}`" class="help is-block" data-gpu-status>{{ gpuStatus(key) }}</span>
									</b-switch>
									<p class="help" data-gpu-help>{{ $t('Exposes the GPU to the container.') }}</p>
									<!-- one card alone needs a box that can give it; a card already chosen stays visible so it can be changed -->
									<div v-if="service.gpu && Array.isArray(gpuInfo.nvidia?.cards) && (service.nvidiaCard || (!service.asksNvidiaItself && gpuInfo.nvidia.choosable && gpuInfo.nvidia.cards.length > 1))" data-gpu-card>
										<b-field :label="$t('NVIDIA card')">
											<b-select v-model="service.nvidiaCard" :aria-label="$t('NVIDIA card')" expanded>
												<option value="">{{ $t('All NVIDIA cards') }}</option>
												<option v-for="c in gpuInfo.nvidia.cards" :key="c.uuid" :value="c.uuid">{{ nvidiaCardLabel(c) }}</option>
												<option v-if="service.nvidiaCard && !gpuInfo.nvidia.cards.some(c => c.uuid === service.nvidiaCard)" :value="service.nvidiaCard">
													{{ $t('{card} — not on this box', { card: service.nvidiaCard }) }}
												</option>
											</b-select>
										</b-field>
									</div>
									<!-- outside the switch: a click inside its label would toggle it -->
									<p v-if="nvidiaLack" class="help" data-gpu-nvidia>
										{{ nvidiaLack }}
										<a href="https://github.com/ReCasaOS/CasaOS-Install/blob/main/docs/gpu.md" target="_blank" rel="noopener noreferrer">{{ $t('Help') }}</a>
										<!-- only when the core has the job (nvidiaInstall) and the toolkit is what is missing -->
										<b-button v-if="nvidiaCanInstall" class="ml-2" data-nvidia-install rounded size="is-small" @click="$emit('install-nvidia-toolkit')">
											{{ $t('Install') }}
										</b-button>
									</p>
								</div>

								<b-field class="mb-5 cc-memory">
									<template #label>
										{{ $t('Memory Limit') }}
										<span class="cc-readout" data-memory-readout>{{ memoryText(service) || $t('No limit') }}</span>
									</template>
									<b-slider :custom-formatter="(v) => markData[v]" :max="markData.length - 1" :min="0" :step="1" :model-value="memoryIndex(service)" class="mx-2" @update:model-value="(v) => (service.deploy.resources.limits.memory = markData[v])">
										<b-slider-tick v-for="(mark, index) in markData" :key="mark" :value="index">
											{{ mark }}
										</b-slider-tick>
									</b-slider>
								</b-field>

								<b-field :label="$t('CPU Limit')" :message="$t('Cores this app may use at most. Empty means no limit.')">
									<b-input v-model="service.deploy.resources.limits.cpus" :placeholder="$t('No limit')" min="0" step="0.5" type="number" />
								</b-field>

								<b-field :label="$t('CPU Shares')" :message="$t('Relative weight when the CPU is busy, not a cap.')">
									<b-select v-model="service.cpu_shares" :placeholder="$t('Select')" expanded>
										<option :value="10">
											{{ $t("Low") }}
										</option>
										<option :value="50">
											{{ $t("Medium") }}
										</option>
										<option :value="90">
											{{ $t("High") }}
										</option>
									</b-select>
								</b-field>

							</section>
							<section v-show="visible(key, 'container')" :id="`cc-${key}-container`" class="cc-section" v-bind="panelOf(key, 'container')">
								<h3 class="cc-title">{{ cardName('container') }}</h3>
								<p class="cc-desc">{{ $t(SECTION_DESCRIPTIONS.container) }}</p>
								<b-field :label="$t('Restart Policy')">
									<b-select v-model="service.restart" :placeholder="$t('Select')" expanded>
										<option value="no">
											no
										</option>
										<option value="on-failure">
											on-failure
										</option>
										<option value="always">
											always
										</option>
										<option value="unless-stopped">
											unless-stopped
										</option>
									</b-select>
								</b-field>

								<b-field :label="$t('Container Capabilities (cap-add)')">
									<b-taginput ref="taginput" v-model="service.cap_add" :allow-new="false" :data="capArray" :open-on-focus="false" autocomplete @typing="getFilteredTags">
										<template #default="props">
											{{ props.option }}
										</template>
										<template #empty>
											There are no items
										</template>
										<template #portSelected="props">
											<b-tag v-for="(tag, index) in props.tags" :key="index" :tabstop="false" closable @close="$refs.taginput.removeTag(index, $event)">
												{{ tag }}
											</b-tag>
										</template>
									</b-taginput>
								</b-field>

								<VeeField v-slot="{ errors, meta }" :model-value="service.container_name" name="Name" rules="ContainerName">
									<b-field :label="$t('Container Name')" :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid && service.container_name }">
										<b-input v-model="service.container_name" :placeholder="$t('Name of app container')" />
									</b-field>
								</VeeField>
							</section>
						</div>
					</div>
				</VeeForm>
			</b-tab-item>
		</b-tabs>
	</section>
</template>

<script>
import axios from 'axios'
import cloneDeep from 'lodash/cloneDeep'
import debounce from 'lodash/debounce'
import find from 'lodash/find'
import isArray from 'lodash/isArray'
import isNil from 'lodash/isNil'
import isObject from 'lodash/isObject'
import isPlainObject from 'lodash/isPlainObject'
import { isNumber, isString } from 'lodash/lang'
import lowerFirst from 'lodash/lowerFirst'
import merge from 'lodash/merge'
import { nanoid } from 'nanoid'
import { Field as VeeField, Form as VeeForm } from 'vee-validate'
import YAML from 'yaml'
import VolumesInputGroup from '@/components/forms/VolumesInputGroup.vue'
import { DEMO } from '@/demo.js'
import { hostForUrl } from '@/mixins/app/hostForUrl'
import { ice_i18n } from '@/mixins/base/common-i18n'
import appInfo from '@/service/appInfo'
import CommandsInput from '../forms/CommandsInput.vue'
import EnvInputGroup from '../forms/EnvInputGroup.vue'
import InputGroup from '../forms/InputGroup.vue'
import Ports from '../forms/Ports.vue'
import { guessedIcon, iconFallback, iconNameFromImage } from './appIcon'
import { joinLabels, labelProblems, splitLabels } from './composeLabels'
import { normalizeVolume, resolveAppID } from './composeVolumes'
import HostDevicePicker from './HostDevicePicker.vue'
import { newerVersionsOf, repoOf } from './newerTags'

// Compose lets an environment entry be 'KEY=value', a bare 'KEY', a number, or a [key, value]
// pair out of the map form whose value may be a number, boolean, null or object. The form
// wants two strings, so everything that is not one is stringified (null is empty, never 'null').
function scalarToString(value) {
	if (isNil(value))
		return ''
	return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function parseEnvItem(item) {
	let key
	let value
	if (Array.isArray(item)) {
		[key, value] = item
	} else if (typeof item === 'string') {
		const at = item.indexOf('=')
		key = at === -1 ? item : item.slice(0, at)
		value = at === -1 ? '' : item.slice(at + 1)
	} else {
		key = item
	}
	return {
		host: scalarToString(value).replace(/"/g, ''),
		container: scalarToString(key),
	}
}

// A device is 'host', 'host:container' or 'host:container:permissions', or (in tooling that
// writes the long syntax) an object naming source/target or path_on_host/path_in_container.
function parseDeviceItem(item) {
	if (isObject(item)) {
		const host = scalarToString(item.source ?? item.path_on_host)
		const permissions = scalarToString(item.permissions)
		const device = { host, container: scalarToString(item.target ?? item.path_in_container) || host }
		return permissions ? { ...device, permissions } : device
	}
	const [host, container, permissions] = scalarToString(item).split(':')
	return permissions
		? { host, container, permissions }
		: { host, container: container || host }
}

// whether the file asks for the NVIDIA card itself, by AppManagement's rule (asksNVIDIAItself)
function asksNvidiaItself(service) {
	return [].concat(service.gpus ?? []).length > 0
		|| service.runtime === 'nvidia'
		|| [].concat(service.devices ?? []).some(d => scalarToString(d?.source ?? d).startsWith('nvidia.com/gpu='))
		|| [].concat(service.deploy?.resources?.reservations?.devices ?? []).some(d => d?.driver === 'nvidia' || [].concat(d?.capabilities ?? []).includes('gpu'))
}

const data = [
	'AUDIT_CONTROL',
	'AUDIT_READ',
	'BLOCK_SUSPEND',
	'BPF',
	'CHECKPOINT_RESTORE',
	'DAC_READ_SEARCH',
	'IPC_LOCK',
	'IPC_OWNER',
	'LEASE',
	'LINUX_IMMUTABLE',
	'MAC_ADMIN',
	'MAC_OVERRIDE',
	'NET_ADMIN',
	'NET_BROADCAST',
	'PERFMON',
	'SYS_ADMIN',
	'SYS_BOOT',
	'SYS_MODULE',
	'SYS_NICE',
	'SYS_PACCT',
	'SYS_PTRACE',
	'SYS_RAWIO',
	'SYS_RESOURCE',
	'SYS_TIME',
	'SYS_TTY_CONFIG',
	'SYSLOG',
	'WAKE_ALARM',
]

// The sections of the form, in their order. `fields`: the names of the checked fields a card holds.
const CARDS = {
	image: { icon: 'cube-outline', fields: ['Image0', 'Image1'] },
	general: { icon: 'card-text-outline', fields: ['composeAppName'] },
	network: { icon: 'lan' },
	volumes: { icon: 'database-outline' },
	environment: { icon: 'code-braces' },
	devices: { icon: 'chip' },
	resources: { icon: 'gauge' },
	container: { icon: 'package-variant-closed', fields: ['Name'] },
}
const SHARES = { 10: 'Low', 50: 'Medium', 90: 'High' }
const SECTION_IDS = Object.keys(CARDS)
// the first entry of the list: every section on the page (CasaOS#298)
const ALL = 'all'
const TAB_IDS = [ALL, ...SECTION_IDS]
// kept per browser, as the order of the apps is (appSort.js)
const SHOW_ALL_KEY = 'casaos-settings-show-all'
function savedShowAll() {
	try {
		return localStorage.getItem(SHOW_ALL_KEY) === 'true'
	} catch {
		return false
	}
}
function saveShowAll(all) {
	try {
		localStorage.setItem(SHOW_ALL_KEY, String(all))
	} catch {
		// a private window: the choice lasts until the page is left
	}
}
// the line under the title of a section
const SECTION_DESCRIPTIONS = {
	image: 'Docker image and tag used to create the container.',
	general: 'Name, icon and address shown on the dashboard.',
	network: 'Docker network and the ports published on the box.',
	volumes: 'Folders of the box mounted inside the container.',
	environment: 'Variables and labels passed to the container when it starts.',
	devices: 'Devices given to the container, and the command it starts with.',
	resources: 'Special permissions, GPU, and memory and CPU limits.',
	container: 'Restart policy, capabilities and name.',
}
// The card that holds a checked field, by the name the field has in its form; the ports name theirs by their row.
function cardOf(field) {
	if (/^(?:host|container)-\d+$/.test(field))
		return 'network'
	return Object.keys(CARDS).find(id => (CARDS[id].fields || []).includes(field))
}

export default {
	name: 'ComposeConfig',
	components: {
		VeeField,
		VeeForm,
		Ports,
		InputGroup,
		VolumesInputGroup,
		EnvInputGroup,
		CommandsInput,
		HostDevicePicker,
	},
	props: {
		state: String,
		// what the box says of its graphics cards (GET /gpu), null when it cannot say
		gpuInfo: {
			type: Object,
			default: null,
		},
		// the box's devices a service can be given (GET /host/devices), null when it cannot say
		hostDevices: {
			type: Array,
			default: null,
		},
		// the core can install the toolkit (its job answered), so the NVIDIA line may offer it
		nvidiaInstall: {
			type: Boolean,
			default: false,
		},
		totalMemory: {
			type: Number,
			required: true,
		},
		networks: {
			type: Array,
			required: true,
		},
		capArray: {
			type: Array,
			required: true,
		},
		dockerComposeCommands: {
			type: String,
		},
		errInfo: {
			type: Object,
			default() {
				return {
					ports_in_use: { udp: [], tcp: [] },
				}
			},
		},
		// the newer versions the box found for the app's pinned images (`newer_tags`)
		newerTags: {
			type: Array,
			default: () => [],
		},
	},
	emits: ['updateDockerComposeServiceName', 'updateDockerComposeCommands', 'updateMainName', 'install-nvidia-toolkit', 'dirty'],
	data() {
		return {
			TAB_IDS,
			SECTION_DESCRIPTIONS,
			current_service: '',
			// the service whose tab was chosen, by the person or by a check that found a refused field there
			shown: '',
			// service -> the section in view, once one was picked (by the person or by a check that found a refused field)
			sections: {},
			// every section on the page, whatever `sections` says (CasaOS#298)
			showAll: savedShowAll(),
			// the file as the form wrote it right after reading it: what "unsaved changes" is measured against
			baseline: null,
			// whether this AppManagement checks labels (GET /info); without it the form has no
			// Labels field and leaves the labels of the file alone
			labelsSupported: false,
			// key -> value of the labels each service had when the form was opened, for the checks
			knownLabels: {},
			// service -> the network it was on when its file was read: { name, asMode, networks }
			ownNetworks: {},
			baseUrl: '',
			portSelected: null,
			serviceStableVersion: '',
			configData: {
				'services': {
					main_app: {
						image: '',
						mem_reservation: '0',
						network_mode: 'bridge',
						cpu_shares: 10,
						restart: 'unless-stopped',
						volumes: [],
						depends_on: [],
						ports: [],
						environment: [],
						devices: [],
						command: [],
						container_name: '',
						deploy: {
							resources: {
								limits: {
									memory: '256',
								},
							},
						},
					},
				},
				'x-casaos': {
					hostname: '',
					scheme: 'http',
					index: '/',
					port_map: '',

					author: 'self',
					category: 'self',
					icon: '',
					title: {
						custom: '',
					},
				},
			},
			// error info
			ports_in_use: { udp: [], tcp: [] },

		}
	},
	computed: {
		// what an NVIDIA card lacks; nothing without the field (no card, older backend), when ready
		nvidiaLack() {
			const texts = {
				no_driver: 'NVIDIA — its driver does not answer.',
				no_toolkit: 'NVIDIA — the container toolkit is missing.',
				not_configured: 'NVIDIA — Docker is not set up for it yet.',
			}
			const text = texts[this.gpuInfo?.nvidia?.state]
			return text ? this.$t(text) : ''
		},

		nvidiaCanInstall() {
			return this.nvidiaInstall && ['no_toolkit', 'not_configured'].includes(this.gpuInfo?.nvidia?.state)
		},

		firstAppName() {
			return Object.keys(this.configData.services)[0]
		},
		appIcon() {
			return this.configData['x-casaos'].icon
		},
		appendNetworks() {
			return this.networks.map((item) => {
				if (item.driver === 'bridge') {
					if (find(item.networks, ['name', this.firstAppName])) {
						return item
					} else {
						return {
							driver: 'bridge',
							networks: [
								{
									driver: 'bridge',
									id: nanoid(),
									name: this.firstAppName,
								},
								...item.networks,
							],
						}
					}
				} else {
					return item
				}
			})
		},
		// the tab in view: the one chosen while its service exists, else the first
		tabInView() {
			return Object.hasOwn(this.configData.services || {}, this.shown) ? this.shown : this.firstAppName
		},
		markData() {
			const data = []
			let markData = 256
			let i = 0
			while (markData < this.totalMemory) {
				markData = 256 * 2 ** i
				if (markData < this.totalMemory) {
					data.push(markData)
				} else {
					data.push(this.totalMemory)
				}
				i++
			}
			return data
		},
	},
	watch: {
		'current_service': {
			handler(val) {
				this.$emit('updateDockerComposeServiceName', val)
				if (this.configData.name) {
					this.$openAPI.appManagement.appStore
						.composeAppServiceStableTag(this.configData.name, this.current_service)
						.then((res) => {
							this.serviceStableVersion = res.data.data.tag
						})
						.catch(() => {
							this.serviceStableVersion = ''
						})
				} else {
					this.serviceStableVersion = ''
				}
			},
			immediate: true,
		},
		// Watch if configData changes
		'configData': {
			handler(val, _newVal) {
				if (this.state === 'install') {
					localStorage.setItem('app_data', JSON.stringify(val))
				}
				this.outputConfigDataCommands(val)
			},
			deep: true,
		},
		// The parent component passes in data
		'dockerComposeCommands': {
			handler(val) {
				if (val != null) {
					this.parseComposeYaml(val)
				}
			},
			immediate: true,
		},
		'configData.name': {
			handler(name = '') {
				this.$emit('updateMainName', name)
			},
			immediate: true,
		},
		'errInfo.ports_in_use': {
			handler(val) {
				this.ports_in_use = val
				// the box refused ports: show the Network section, where they are, on every service
				if (['tcp', 'udp', 'TCP', 'UDP'].some(protocol => val?.[protocol]?.length)) {
					this.sections = Object.fromEntries(Object.keys(this.configData.services || {}).map(key => [key, 'network']))
					// and the tab of a service that publishes a refused port, unless the one in view does
					const publishes = key => (this.configData.services?.[key]?.ports || []).some(port => ['tcp', 'udp'].some(protocol =>
						[protocol, 'both'].includes(port.protocol || 'tcp') && (val[protocol] || val[protocol.toUpperCase()])?.includes(String(port.published))))
					const holders = Object.keys(this.configData.services || {}).filter(publishes)
					const inView = holders.includes(this.tabInView) ? this.tabInView : holders[0] ?? this.tabInView
					if (inView !== this.tabInView)
						this.showService(inView)
					if (this.showAll)
						this.scrollToSection(inView, 'network')
				}
			},
			immediate: true,
		},
	},

	created() {
		// Set Front-end base url
		this.baseUrl = this.$baseIp
		// update Service Name.
		this.$emit('updateDockerComposeServiceName', this.firstAppName)
		// Ask whether this AppManagement checks labels. The form was parsed without them by
		// then, so it is read again, from the text it holds now, once the answer is yes.
		appInfo.supports('labels').then((supported) => {
			if (supported && !this.labelsSupported) {
				this.labelsSupported = true
				// from the form's defaults, as Discard: read onto the form, an edit made meanwhile would become the
				// file "as read", and the save bar would call it no change
				this.discard()
			}
		})
	},

	methods: {
		// What a section shows in the list: its name, its icon, a line that says what it holds. A section that holds
		// a refused field is red, and checkStep shows it. Privileged shows on the list, whatever section is in view.
		card(key, id, service, refused) {
			// not a section: no line of its own, and nothing to correct in it
			if (id === ALL)
				return { name: this.$t('Show all'), icon: 'view-agenda-outline', summary: '', tone: '', chip: null }
			const def = CARDS[id]
			const wrong = Object.keys(refused).filter(field => cardOf(field) === id).length
				+ (id === 'environment' && this.labelsSupported && service.labels ? this.labelProblemsOf(key, service).length : 0)
			const newer = id === 'image' ? this.newerVersions(key).length : 0
			// beside the name: what is wrong in the card, or else what the box found for its image
			let chip = null
			if (wrong)
				chip = { text: this.$t(wrong === 1 ? '{count} field to correct' : '{count} fields to correct', { count: wrong }), tone: 'is-bad' }
			else if (newer)
				chip = { text: this.$t(newer === 1 ? '{count} newer version' : '{count} newer versions', { count: newer }), tone: 'is-info' }
			return {
				name: this.cardName(id),
				icon: def.icon,
				summary: this.cardSummary(id, key, service),
				tone: wrong ? 'is-bad' : (id === 'resources' && service.privileged ? 'is-warn' : ''),
				chip,
			}
		},
		// the name as typed; a blur that changed nothing leaves the file as it is (a store app names itself in en_us only)
		setTitle(value) {
			if (value !== ice_i18n(this.configData['x-casaos'].title))
				this.configData['x-casaos'].title.custom = value
		},
		sectionIn(key) {
			// own keys only: a service named "constructor" would read the object's own function
			return Object.hasOwn(this.sections, key) ? this.sections[key] : SECTION_IDS[0]
		},
		// a tab the form picks itself: the window follows it as it does a click (Terminal & Logs, the stable tag)
		showService(key) {
			this.shown = key
			this.current_service = key
		},
		// the entry of the list in use
		tabIn(key) {
			return this.showAll ? ALL : this.sectionIn(key)
		},
		visible(key, id) {
			return this.showAll || this.sectionIn(key) === id
		},
		// what the list shows is a tab panel: one section, or all of them together, never both
		panelOf(key, id) {
			return (id === ALL) === Boolean(this.showAll) ? { 'role': 'tabpanel', 'aria-labelledby': `cc-tab-${key}-${id}` } : {}
		},
		pick(key, id) {
			const all = id === ALL
			if (all !== Boolean(this.showAll)) {
				this.showAll = all
				saveShowAll(all)
				// the other view is read from its top
				this.$nextTick(() => {
					const scroller = document.getElementById(`cc-${key}-all`)?.closest('.tab-content')
					if (scroller)
						scroller.scrollTop = 0
				})
			}
			if (!all)
				this.sections = { ...this.sections, [key]: id }
		},
		// only the form's own scroller moves: scrollIntoView would move what is around the form too
		scrollToSection(key, id) {
			this.$nextTick(() => {
				const section = document.getElementById(`cc-${key}-${id}`)
				const scroller = section?.closest('.tab-content')
				if (scroller)
					scroller.scrollTop += section.getBoundingClientRect().top - scroller.getBoundingClientRect().top
			})
		},
		// the sections as a tab list: the arrows (up/down on a PC, left/right on the row of a phone), Home and End
		// move to another one and show it
		onSectionKey(event, key, index) {
			const last = TAB_IDS.length - 1
			const to = { ArrowDown: index + 1, ArrowRight: index + 1, ArrowUp: index - 1, ArrowLeft: index - 1, Home: 0, End: last }[event.key]
			if (to === undefined)
				return
			event.preventDefault()
			const id = TAB_IDS[(to + last + 1) % (last + 1)]
			this.pick(key, id)
			this.$nextTick(() => document.getElementById(`cc-tab-${key}-${id}`)?.focus())
		},
		// "2 GB", "512 MB"; empty when the limit is the whole memory of the box, which is what an app has when nothing was set
		memoryText(service) {
			const megabytes = Math.round(Number(String(service.deploy?.resources?.limits?.memory || '').replace(/m$/i, ''))) || 0
			if (!megabytes || megabytes >= this.totalMemory)
				return ''
			return megabytes % 1024 === 0 ? `${megabytes / 1024} GB` : `${megabytes} MB`
		},
		// back to the file as it was read: the form starts again from its defaults, as when it opened
		discard() {
			if (this.dockerComposeCommands == null)
				return
			const service = this.current_service
			this.configData = this.$options.data.call(this).configData
			this.parseComposeYaml(this.dockerComposeCommands)
			// reading the file picks its first service: stay on the one the person was on
			if (Object.hasOwn(this.configData.services, service))
				this.current_service = service
		},
		cardName(id) {
			switch (id) {
				case 'image': return this.$t('Image')
				case 'general': return this.$t('General')
				case 'network': return this.$t('Network')
				case 'volumes': return this.$t('Volumes')
				case 'environment': return this.$t('Environment')
				case 'devices': return this.$t('Devices and command')
				case 'resources': return this.$t('Resources')
				default: return this.$t('Container')
			}
		},
		// "2 volumes", "1 volume", "no volume": the sentence for how many rows a list has.
		counted(items, one, many, none) {
			const count = [].concat(items || []).length
			return count === 0 ? this.$t(none) : this.$t(count === 1 ? one : many, { count })
		},
		// The lists say how many rows they have, never what the rows hold: a variable or a command may be a password.
		cardSummary(id, key, service) {
			const casaos = this.configData['x-casaos'] || {}
			const limits = service.deploy?.resources?.limits || {}
			let parts = []
			switch (id) {
				case 'image':
					parts = [service.image || (service.build ? this.$t('Built on this box from its Dockerfile.') : '')]
					break
				case 'general':
					parts = [
						ice_i18n(casaos.title),
						key === this.firstAppName && casaos.port_map ? `${casaos.scheme || 'http'}://${hostForUrl(casaos.hostname || this.baseUrl)}:${casaos.port_map}${casaos.index || ''}` : '',
					]
					break
				case 'network':
					parts = [
						service.network_mode || service.networks?.[0],
						this.showPorts(service) ? this.counted(service.ports, '{count} port', '{count} ports', 'no port') : '',
					]
					break
				case 'volumes':
					parts = [this.counted(service.volumes, '{count} volume', '{count} volumes', 'no volume')]
					break
				case 'environment':
					parts = [
						this.counted(service.environment, '{count} variable', '{count} variables', 'no variable'),
						this.labelsSupported && service.labels ? this.counted(service.labels, '{count} label', '{count} labels', 'no label') : '',
					]
					break
				case 'devices':
					parts = [
						this.counted(service.devices, '{count} device (container)', '{count} devices (container)', 'no device (container)'),
						// the rows of the command are its words: one command, however many rows
						[].concat(service.command || []).length > 0 ? this.$t('{count} command', { count: 1 }) : this.$t('no command'),
					]
					break
				case 'resources':
					parts = [
						service.privileged ? this.$t('Privileged') : '',
						this.gpuInfo && service.gpu ? 'GPU' : this.fileGpuPath(service) ? this.$t('GPU (file)') : '',
						// the whole memory of the box is what an app has when nothing was set
						this.$t('Memory {value}', { value: this.memoryText(service) || this.$t('no limit') }),
						this.$t('CPU {value}', { value: limits.cpus || this.$t('no limit') }),
						SHARES[service.cpu_shares] ? this.$t('shares: {value}', { value: this.$t(SHARES[service.cpu_shares]) }) : '',
					]
					break
				default:
					parts = [
						service.restart ? this.$t('Restart: {value}', { value: service.restart }) : '',
						this.counted(service.cap_add, '{count} capability', '{count} capabilities', 'no capability'),
						service.container_name,
					]
			}
			return parts.filter(Boolean).join(' · ') || '-'
		},
		ice_i18n,
		// ****** migration !!! start !!!
		/**
		 * @description: Get remote synchronization information
		 * @param {*} function
		 * @return {*} void
		 */
		getAsyncData: debounce(function (name) {
			// the public demo calls no outside service
			if (!name.length || DEMO) {
				this.data = []
				return
			}
			this.isFetching = true
			axios
				.get(
					`https://hub.docker.com/api/content/v1/products/search?source=community&q=${name}&page=1&page_size=4`,
				)
				.then(({ data }) => {
					this.data = []
					data.summaries.forEach(item => this.data.push(item.name))
				})
				.catch((error) => {
					this.data = []
					throw error
				})
				.finally(() => {
					this.isFetching = false
				})
		}, 500),

		/**
		 * @description: Change App icon when image changed
		 * @param {string} image
		 * @return {*} void
		 */
		changeIcon(image) {
			const icon = guessedIcon(iconNameFromImage(image))
			this.configData['x-casaos'].icon = icon
			iconFallback(icon).then((other) => {
				// only if nothing changed the icon meanwhile (a later keystroke, the person's own URL)
				if (other && this.configData['x-casaos'].icon === icon)
					this.configData['x-casaos'].icon = other
			})
		},

		/**
		 * @description:
		 * @param {*} text
		 * @return {*}
		 */
		getFilteredTags(text) {
			return data.filter((option) => {
				return option.toString().includes(text.toUpperCase())
			})
		},

		/**
		 * @description: Validate form async
		 * @return {boolean}
		 */
		async checkStep() {
			const promises = []
			for (const servicesKey in this.configData.services) {
				promises.push(this.$refs[`${servicesKey}valida`][0].validate())
			}
			// Same defensive shape, per entry: the callers in AppPanel test
			// `valid.every(v => v === true)`, which no vee-validate 4 object satisfies.
			const answers = await Promise.all(promises)
			// the section that holds a refused field is shown, on the tab of every service, unless the one in view holds one too
			const shown = {}
			const first = new Map()
			const refusedIn = []
			Object.keys(this.configData.services).forEach((key, index) => {
				const refused = Object.keys(answers[index]?.errors || {})
				const cards = refused.map(cardOf)
				if (this.labelsSupported && this.labelProblemsOf(key, this.configData.services[key]).length > 0)
					cards.push('environment')
				const flagged = SECTION_IDS.filter(id => cards.includes(id))
				first.set(key, flagged[0])
				if (flagged.length > 0 && !flagged.includes(this.sectionIn(key)))
					shown[key] = flagged[0]
				// a refused field no card is known for still counts: its tab is where to look
				if (refused.length > 0 || cards.length > 0)
					refusedIn.push(key)
			})
			// nothing to correct on the tab in view: go to the first service that has something
			if (refusedIn.length > 0 && !refusedIn.includes(this.tabInView))
				this.showService(refusedIn[0])
			if (Object.keys(shown).length > 0)
				this.sections = { ...this.sections, ...shown }
			// all the sections are on the page: the first refused one of the tab now in view is scrolled to
			const inView = refusedIn.includes(this.tabInView) ? this.tabInView : refusedIn[0]
			if (this.showAll && first.get(inView))
				this.scrollToSection(inView, first.get(inView))
			const results = answers.map(result => result?.valid ?? result)
			if (this.labelsSupported)
				results.push(Object.keys(this.configData.services).every(key => this.labelProblemsOf(key, this.configData.services[key]).length === 0))
			return results
		},

		// the line under the GPU switch: what the box has and what this service does with it
		// the node under /dev/dri the file maps by hand, for a service whose switch is off ('' when none)
		fileGpuPath(service) {
			if (service.gpu)
				return ''
			return (service.devices || []).map(d => d.host).find(host => host === '/dev/dri' || host?.startsWith('/dev/dri/')) || ''
		},

		nvidiaCardLabel(card) {
			return this.$t('GPU {index} · {name}', card)
		},

		gpuStatus(key) {
			const info = this.gpuInfo
			const service = this.configData.services[key]
			// before the box's reasons: a card it cannot use for the switch is no matter for a node the file gives
			const given = this.fileGpuPath(service)
			if (given)
				return this.$t('Given by the file ({path})', { path: given })
			let name = (info.cards || []).map(card => card.name).join(', ') || 'GPU'
			// no list (older box, silent driver) says nothing about the chosen card
			if (service.gpu && service.nvidiaCard && !service.asksNvidiaItself && Array.isArray(info.nvidia?.cards)) {
				const chosen = info.nvidia.cards.find(card => card.uuid === service.nvidiaCard)
				if (!chosen)
					return this.$t('The chosen NVIDIA card is not on this box. The app runs without it.')
				if (chosen.alone === false && info.nvidia.state === 'ready')
					return this.$t('{name} — Docker on this box cannot give this card alone. The app runs without it.', { name: this.nvidiaCardLabel(chosen) })
				// otherwise the box's names stay: the NVIDIA line explains
				if (chosen.alone === true)
					name = this.nvidiaCardLabel(chosen)
			}
			// a card picked but not saved yet: the box's state is about the other one
			const state = (service.nvidiaCard || '') === (service.fileNvidiaCard || '') ? info.services?.[key]?.state : undefined
			// a service that has the card uses it, whatever the box lacks for others
			if (state === 'active')
				return this.$t('{name} — in use', { name })
			switch (info.reason) {
				case 'no_card': return this.$t('No GPU on this box')
				case 'no_render_node': return this.$t('{name} — its driver is not loaded. The app runs without the GPU.', { name })
				case 'nvidia_not_supported': return this.$t('NVIDIA — not supported yet')
				// the NVIDIA line explains these
				case 'nvidia_no_driver':
				case 'nvidia_no_toolkit':
				case 'nvidia_not_configured': return name
			}
			switch (state) {
				case 'pending': return this.$t('{name} — restart the app to use it', { name })
				default: return name
			}
		},

		// what is wrong with the labels of a service as the form holds them
		labelProblemsOf(key, service) {
			return labelProblems(service.labels || [], this.knownLabels[key])
		},

		/**
		 * @description: Parse Import Docker Compose Commands
		 * @return {boolean}
		 */
		async parseComposeYaml(val) {
			try {
				// the next file the form writes is the one read here
				this.baseline = null
				this.knownLabels = {}
				this.ownNetworks = {}
				// merge keys too: a stack that shares its settings through an anchor (`<<: *php`)
				// otherwise reached the form with no image, environment or volumes
				const yaml = YAML.parse(val, { merge: true })
				if (!yaml) {
					return
				}
				// 其他配置

				// set main app name
				this.configData.name = yaml?.name || ''
				this.configData.services = {}
				// 删除掉原默认主应用。
				delete this.configData.services.main_app
				// this.current_service = yaml["x-casaos"].main;
				this.current_service = Object.keys(yaml.services)[0]
				// 解析 services，并将其赋值到 configData.services中。

				// set top level x-casaos data
				this.configData['x-casaos'] = merge(this.configData['x-casaos'], yaml['x-casaos'])

				// A stack somebody wrote by hand carries no `x-casaos` at all, so App Name
				// arrived here blank -- and it is a required field, which is why the settings
				// of such an app could not be saved until a name was invented for it, and why
				// renaming one was a field that started empty rather than one holding the
				// current name. The app already HAS a name everywhere else: the grid shows the
				// compose project name for these apps, and so does the backend when it builds
				// store info out of a YAML that declares none. Start from the same name.
				if (!ice_i18n(this.configData['x-casaos'].title))
					this.configData['x-casaos'].title.custom = this.configData.name || this.current_service

				for (const serviceKey in yaml.services) {
					const parsed = this.parseComposeItem(yaml.services[serviceKey])
					this.configData.services[serviceKey] = parsed
					this.ownNetworks[serviceKey] = {
						name: parsed.network_mode || parsed.networks?.[0],
						asMode: Boolean(parsed.network_mode),
						networks: parsed.networks ? [...parsed.networks] : undefined,
					}
					if (this.labelsSupported)
						this.knownLabels[serviceKey] = Object.fromEntries(this.configData.services[serviceKey].labels.map(row => [row.container, row.host]))
				}
			} catch (error) {
				console.error(error)
			}
		},

		/*
     * formate for render
     * */
		parseComposeItem(composeServicesItemInput) {
			const composeServicesItem = {}
			// Image
			composeServicesItem.image = composeServicesItemInput.image
			// what tells the form the image is built here rather than pulled; only when there is
			// one, since an undefined key comes out of the save as `build: null`
			if (composeServicesItemInput.build)
				composeServicesItem.build = composeServicesItemInput.build
			// the GPU intent the store (or the form) wrote; a flat flag for the form
			composeServicesItem.gpu = composeServicesItemInput['x-casaos']?.gpu === true
			const nvidiaCard = composeServicesItemInput['x-casaos']?.nvidia_card
			composeServicesItem.nvidiaCard = typeof nvidiaCard === 'string' ? nvidiaCard : ''
			// the card the box's state is about, until Save applies another
			composeServicesItem.fileNvidiaCard = composeServicesItem.nvidiaCard
			// AppManagement ignores nvidia_card for such a file (its asksNVIDIAItself)
			composeServicesItem.asksNvidiaItself = asksNvidiaItself(composeServicesItemInput)
			// Envs
			if (composeServicesItemInput.environment) {
				const envArray = Array.isArray(composeServicesItemInput.environment)
					? composeServicesItemInput.environment
					: Object.entries(composeServicesItemInput.environment)
				composeServicesItem.environment = envArray.map(parseEnvItem)
			} else {
				composeServicesItem.environment = []
			}

			// Labels: only when this AppManagement checks them; otherwise the file's own stay
			// untouched (the merge in outputConfigDataCommands keeps them)
			if (this.labelsSupported) {
				const { rows, hidden } = splitLabels(composeServicesItemInput.labels)
				composeServicesItem.labels = rows
				composeServicesItem.hiddenLabels = hidden
			}

			// Ports
			/*
      - "3000"
      - "3000-3005"
      - "8000:8000"
      - "9090-9091:8080-8081"
      - "49100:22"
      - "127.0.0.1:8001:8001"
      - "127.0.0.1:5000-5010:5000-5010"
      - "127.0.0.1:5000-5010:5000-5010/udp"
      - "6060:6060/udp"
      test_data : ["3000-3005", "8000:8000", "9090-9091:8080-8081", "49100:22", "127.0.0.1:8001:8001", "127.0.0.1:5000-5010:5000-5010","6060:6060/udp"]
      */
			composeServicesItem.ports = this.makeArray(composeServicesItemInput.ports).map((item) => {
				if (isString(item)) {
					const regex
					// eslint-disable-next-line regexp/no-misleading-capturing-group
						= /(^(?<host>(\d{1,3}\.){1,3}\d{1,3}):?)?(?<published>(\d{1,5})(-(\d{1,5}))?)(:(?<target>(\d{1,5})(-(\d{1,5}))?))?(\/(?<protocol>.*)$)?/
					const match = item.match(regex).groups
					const host_ip = match.host
					const target = Number(match.target?.split('-')?.[0])
					const published = match.published
					const protocol = match.protocol || 'tcp'

					return {
						host_ip,
						target,
						published,
						protocol,
					}
				} else if (isObject(item)) {
					item.published = item.published.toString()
					return item
				} else {
					return {
						host_ip: '',
						target: `${item}`,
						published: `${item}`,
						protocol: 'tcp',
					}
				}
			})
			isNil(composeServicesItem.ports) && (composeServicesItem.ports = [])

			// Volume
			// https://docs.docker.com/reference/compose-file/services/#volumes
			//
			// Both shapes used to be run through a substitution against the compose
			// file's top-level `volumes:` block. That block maps a volume NAME to its
			// DEFINITION, not a variable to a value, so `source.replace(name, definition)`
			// handed String.replace an object and wrote `[object Object]` into the field --
			// and a volume declared with nothing under it replaced the name with an empty
			// string, losing it without a word.
			const appName = lowerFirst(this.configData['x-casaos'].title.en_us)
			composeServicesItem.volumes = this.makeArray(composeServicesItemInput.volumes)
				.map(item => normalizeVolume(item, (containerPath, hostPath) => this.volumeAutoCheck(containerPath, hostPath, appName)))
			isNil(composeServicesItem.volumes) && (composeServicesItem.volumes = [])

			// Devices
			composeServicesItem.devices = this.makeArray(composeServicesItemInput.devices).map(parseDeviceItem)
			isNil(composeServicesItem.devices) && (composeServicesItem.devices = [])
			// the form adds the group of a device it gives; the file's own groups stay as they are
			if (composeServicesItemInput.group_add != null)
				composeServicesItem.group_add = [].concat(composeServicesItemInput.group_add)

			// The settings of an installed app show the folders it really uses rather than
			// `/DATA/AppData/$AppID/...`. The runtime sets AppID to the compose project name,
			// which is configData.name and cannot be changed here, so saving the written-out
			// path keeps the same folder.
			if (this.state === 'update' && this.configData.name) {
				composeServicesItem.volumes.filter(volume => volume?.type === 'bind')
					.forEach(volume => (volume.source = resolveAppID(volume.source, this.configData.name)))
				composeServicesItem.devices.forEach(device => (device.host = resolveAppID(device.host, this.configData.name)))
			}

			// Network_mode
			const network_mode = composeServicesItemInput?.network_mode
			const networks = composeServicesItemInput?.networks
			if (networks) {
				composeServicesItem.networks = isArray(networks) ? networks : Object.keys(networks)
			} else if (network_mode === 'bridge' || network_mode === undefined) {
				composeServicesItem.network_mode = 'bridge'
			} else if (network_mode === 'host') {
				composeServicesItem.network_mode = 'host'
			} else if (network_mode === 'physical') {
				composeServicesItem.network_mode = 'macvlan'
			} else {
				composeServicesItem.network_mode = network_mode
			}

			// hostname
			// configData.host_name = parsedInput.hostname != undefined ? parsedInput.hostname : ""

			// privileged
			// relation issue: https://github.com/IceWhaleTech/CasaOS/issues/1264
			// if privileged is undefined or false, set it to false.
			composeServicesItem.privileged = composeServicesItemInput.privileged === true

			// cap-add
			if (composeServicesItemInput.cap_add !== undefined) {
				composeServicesItem.cap_add = composeServicesItemInput.cap_add
			} else {
				composeServicesItem.cap_add = []
			}
			// Restart
			if (composeServicesItemInput.restart !== undefined) {
				composeServicesItem.restart = composeServicesItemInput.restart
			}
			// "no" is a policy of its own (a one-shot service), not a missing one; only a service
			// with nothing set gets the default. YAML 1.1 reads an unquoted `no` as false.
			if (composeServicesItem.restart === false) {
				composeServicesItem.restart = 'no'
			}
			composeServicesItem.restart = composeServicesItem.restart || 'unless-stopped'

			// command
			composeServicesItem.command = this.makeArray(composeServicesItemInput.command)

			// container_name
			composeServicesItem.container_name = composeServicesItemInput?.container_name || ''

			if (
				composeServicesItemInput.cpu_shares === 0
				|| composeServicesItemInput.cpu_shares > 99
				|| isNil(composeServicesItemInput.cpu_shares)
			) {
				composeServicesItem.cpu_shares = 90
			} else {
				composeServicesItem.cpu_shares = composeServicesItemInput.cpu_shares
			}

			// 判断是否存在
			const memory = composeServicesItemInput?.deploy?.resources?.limits?.memory
			let newMemory = 0
			if (memory) {
				// 存在的情况下，检测是否有单位
				// 检测没有单位的情况
				if (isNumber(memory - 0) && memory > 0) {
					newMemory = memory / 1024 / 1024
				} else if (/M$/i.test(memory)) {
					newMemory = memory.replace(/M/i, '')
				} else if (/G$/i.test(memory)) {
					newMemory = memory.replace(/G/i, '') * 1024
				}
			}
			const ob = merge(composeServicesItemInput?.deploy, {
				resources: { limits: { memory: newMemory || this.totalMemory } },
			})
			composeServicesItem.deploy = ob

			return composeServicesItem
		},

		volumeAutoCheck(containerPath, hostPath, appName) {
			let finalHostPath = hostPath
			const rootDir = '/DATA'
			const checkArray = [
				{
					keywords: ['config'],
					value: `/AppData/${appName}${containerPath}`,
				},
				{
					keywords: ['tvshows', 'TV', 'tv'],
					value: `/Media/TV Shows`,
				},
				{
					keywords: ['movies', 'Movie', 'movie'],
					value: `/Media/Movies`,
				},
				{
					keywords: ['Music', 'music'],
					value: `/Media/Music`,
				},
				{
					keywords: ['download'],
					value: `/Downloads`,
				},
				{
					keywords: ['pictures', 'photo'],
					value: `/Gallery`,
				},
				{
					keywords: ['media'],
					value: `/Media`,
				},
			]

			checkArray.forEach((item) => {
				if (
					item.keywords.some((keywordsItem) => {
						return containerPath.includes(keywordsItem)
					})
				) {
					finalHostPath = rootDir + item.value
				}
			})

			return finalHostPath
		},

		makeArray(foo) {
			const newArray = typeof foo == 'string' ? [foo] : foo
			return newArray === undefined ? [] : newArray
		},

		// ****** migration !!! end !!!

		/*
     * follow this.configData
     * var : this.configData
     * */
		outputConfigDataCommands(val) {
			// configData tans to docker-compose.yml
			let ConfigData = cloneDeep(val)
			for (const servicesKey in val.services) {
				// 数据源
				const service = val.services[servicesKey]
				// 输出结果
				const outputService = ConfigData.services[servicesKey]
				// A service built on this box may name no image. Absent has to stay absent: merged
				// below, an undefined image came out as `image: null`, which compose refuses.
				if (!service.image)
					delete outputService.image
				// only the intent goes to the file, never the flat flag; a service that never
				// asked stays as it was
				delete outputService.gpu
				delete outputService.nvidiaCard
				delete outputService.fileNvidiaCard
				delete outputService.asksNvidiaItself
				if (service.gpu)
					outputService['x-casaos'] = { gpu: true, ...(service.nvidiaCard && { nvidia_card: service.nvidiaCard }) }
				// memory
				outputService.deploy.resources.limits.memory = `${service.deploy.resources.limits.memory}M`
				// cpus is a hard cap, and the field is free text: anything that is not a
				// positive number of cores means "no limit", which compose spells as absence.
				const cores = Number.parseFloat(service.deploy.resources.limits.cpus)
				if (Number.isFinite(cores) && cores > 0) {
					outputService.deploy.resources.limits.cpus = `${cores}`
				} else {
					delete outputService.deploy.resources.limits.cpus
				}
				outputService.devices = service.devices
					.filter((device) => {
						if (device.container || device.host) {
							return true
						}
						return false
					})
					.map((device) => {
						return `${device.host}:${device.container}${device.permissions && device.permissions !== 'rwm' ? `:${device.permissions}` : ''}`
					})
				outputService.environment = service.environment
					.filter((env) => {
						if (env.container || env.host) {
							return true
						}
						return false
					})
					.map((env) => {
						return `${env.container}=${env.host}`
					})
				if (Array.isArray(service.labels)) {
					const labels = joinLabels(service.labels, service.hiddenLabels)
					if (labels.length)
						outputService.labels = labels
					else
						delete outputService.labels
					delete outputService.hiddenLabels
				}
			}
			if (this.dockerComposeCommands) {
				const yaml = YAML.parse(this.dockerComposeCommands, { merge: true })
				Object.keys(yaml.services).forEach((key) => {
					yaml.services[key].ports = []
					yaml.services[key].volumes = []
					yaml.services[key].devices = []
					yaml.services[key].cap_add = []
					// the form holds the whole list when it has one
					if (Array.isArray(val.services[key]?.group_add))
						delete yaml.services[key].group_add
					yaml.services[key].command = []
					// the form holds the labels now: the file's would come back through the merge
					if (Array.isArray(val.services[key]?.labels))
						delete yaml.services[key].labels
					// Docker refuses a hostname with another container's network (not with the host's)
					if (/^(?:container|service):/.test(val.services[key]?.network_mode))
						delete yaml.services[key].hostname
					delete yaml.services[key]?.network_mode
					delete yaml.services[key]?.networks
					// the merge cannot delete: take the intent out here, ON comes back from ConfigData
					const xCasaos = yaml.services[key]['x-casaos']
					// prune only the intent (`gpu: true`, `nvidia_card`): any other x-casaos, a hand-written `gpu: false` included, stays as the file had it
					if (isPlainObject(xCasaos) && (xCasaos.gpu === true || 'nvidia_card' in xCasaos) && typeof val.services[key]?.gpu === 'boolean') {
						if (xCasaos.gpu === true)
							delete xCasaos.gpu
						delete xCasaos.nvidia_card
						if (!Object.keys(xCasaos).length)
							delete yaml.services[key]['x-casaos']
					}
					// merge would otherwise resurrect a cpus limit the user just cleared,
					// since clearing it means ConfigData no longer carries the key.
					delete yaml.services[key]?.deploy?.resources?.limits?.cpus
				})

				ConfigData = merge(yaml, ConfigData)
			}
			const text = YAML.stringify(ConfigData)
			if (this.baseline === null)
				this.baseline = text
			this.$emit('dirty', text !== this.baseline)
			this.$emit('updateDockerComposeCommands', text)
		},

		showPorts(service) {
			if (service.networks) {
				return true
			}
			if (!service?.network_mode) {
				return true
			}
			// 存在
			if (
				service.network_mode.toLowerCase().includes('macvlan')
				|| service.network_mode.includes('host')
			) {
				return false
			} else {
				return true
			}
		},
		showHostPort(service) {
			if (!service.network_mode) {
				return true
			}
			// 存在
			if (service.network_mode.includes('host')) {
				return false
			} else {
				return true
			}
		},
		// The slider walks markData (256, 512, 1024 ... totalMemory), so its model
		// is the index of the configured limit, not the limit itself.
		memoryIndex(service) {
			const memory = service.deploy.resources.limits.memory
			const megabytes = memory ? Number(String(memory).replace(/m/i, '')) : 256
			const exact = this.markData.indexOf(megabytes)
			if (exact !== -1)
				return exact

			// A compose file edited by hand carries any value it likes (1.5g, a raw
			// byte count). Falling back to index 0 displayed 256 MB for it, which
			// reads as a real limit rather than an unknown one.
			return this.markData.reduce(
				(best, mark, index) =>
					Math.abs(mark - megabytes) < Math.abs(this.markData[best] - megabytes) ? index : best,
				0,
			)
		},
		bridgePorts(services) {
			const result = []
			for (const key in services) {
				const service = services[key]
				service.ports.forEach((item) => {
					if (isNumber(item)) {
						result.push(`${item}`)
					} else {
						const TEMPORARY_PORT_INFORMATION = item.published?.split(':')
						const published
							= TEMPORARY_PORT_INFORMATION?.length > 1
								? TEMPORARY_PORT_INFORMATION[1]
								: TEMPORARY_PORT_INFORMATION[0]
						const publishedRange = published?.split('-')
						if (publishedRange?.length > 1) {
							const start = Number.parseInt(publishedRange[0])
							const end = Number.parseInt(publishedRange[1])
							for (let i = start; i <= end; i++) {
								result.push(`${i}`)
							}
						} else {
							result.push(`${Number.parseInt(publishedRange[0])}`)
						}
					}
				})
			}
			return result
		},
		// unused
		filteredBeidgePort(service) {
			return this.bridgePorts(service).filter((port) => {
				return port.host.includes(service.port_map)
			})
		},
		// the network a service is on, as the form holds it
		networkOf(service) {
			return service.network_mode || service.networks?.[0]
		},
		// whether the list of the box's networks has one of that name
		listsNetwork(name) {
			return this.appendNetworks.some(group => (group.networks || []).some(network => network.name === name))
		},
		// networks or network_mode
		patchNetworkValue(value, service, key) {
			// Back to the network the file names: as the file has it, every network it listed, and its definition
			// at the top of the file left alone (written below, it would rename a network the file defines).
			const own = this.ownNetworks?.[key]
			if (own && value === own.name && !own.asMode) {
				delete service.network_mode
				service.networks = [...own.networks]
				return
			}
			if (value === 'host' || value === 'bridge') {
				delete service.networks
				service.network_mode = value
			} else {
				delete service.network_mode
				service.networks = [value]
				const tempNetworks = merge(this.configData?.networks || {}, { [value]: { name: value } })
				this.configData.networks = tempNetworks
			}
		},

		getFirstField(image) {
			return image?.split(':')[0]
		},

		repoOf,
		newerVersions(service) {
			return newerVersionsOf(this.newerTags, service)
		},

		getLateField(image) {
			return image?.split(':')[1]
		},
	},
}
</script>

<style lang="scss" scoped>
// The form is as tall as the window allows, and gives way when the window has more above it (the row of tabs of an
// installed app): without that the window was taller than its frame and scrolled, around a form that scrolls too.
.compose-config {
  flex: 0 1 auto;
  height: calc(100vh - 12.8125rem);
  min-height: 0;
}

.b-tabs {
  margin-bottom: 0;

  ::v-deep .tabs {
    padding: 0 1.5rem;
    border-bottom: 1px solid var(--casa-border-faint);

    ul {
      border: 0;

      li {
        font-size: 0.875rem;

        a {
          padding-top: 0.75rem;
          padding-bottom: 5px;
        }
      }
    }
  }

  &.is-single {
    ::v-deep .tabs {
      display: none;
    }

    ::v-deep .tab-content {
      height: 100%;
    }
  }

  /* 设置滚动条样式 */
  ::v-deep .tab-content {
    padding-right: 1.5rem;
    padding-left: 1.5rem;
    height: calc(100% - 2.75rem);
    overflow-y: overlay;
    overflow-x: hidden;

    .container-icon {
      height: 2.5rem;
    }
  }
}

// The sections (CasaOS#275), in the language of the Settings menu (#269): the list on the left, the section in view
// on the right. On a phone the list is a row of pills above the section, and the fields take one column.
.b-tabs ._form {
  display: grid;
  grid-template-columns: 15.5rem minmax(0, 1fr);
  gap: 1rem;
  padding: 0.75rem 0;
}

.cc-nav {
  align-self: start;
  position: sticky;
  top: 0;
}

.cc-tab {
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

    .cc-tab-name {
      font-weight: 600;
    }
  }

  &:focus-visible {
    outline: 2px solid var(--casa-accent);
    outline-offset: -2px;
  }
}

.cc-tab-tile {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 8px;
  background: var(--casa-hover-tint);

  &.is-warn {
    background: rgba($warning, 0.2);
  }

  &.is-bad {
    background: rgba($danger, 0.18);
    color: $danger;
  }
}

.cc-tab-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.cc-tab-name {
  font-size: 0.875rem;
  line-height: 1.25rem;
}

.cc-tab-hint {
  overflow: hidden;
  color: var(--casa-text-secondary);
  font-size: 0.75rem;
  line-height: 1rem;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cc-tab-chip {
  flex-shrink: 0;
  padding: 0 0.5rem;
  border-radius: 0.625rem;
  background: var(--casa-hover-tint);
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1.25rem;

  &.is-bad {
    background: rgba($danger, 0.18);
    color: $danger;
  }
}

.cc-content {
  min-width: 0;
  // the line between the list of sections and the section, as in the Settings menu
  padding-left: 1rem;
  border-left: 1px solid var(--casa-border-faint);
}

// every section at once (CasaOS#298): a rule between two of them
.cc-content.is-all .cc-section + .cc-section {
  margin-top: 1.5rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--casa-border-faint);
}

.cc-title {
  color: var(--casa-text-strong);
  font-size: 1.0625rem;
  font-weight: 600;
}

.cc-desc {
  margin: 0.125rem 0 1rem;
  color: var(--casa-text-secondary);
  font-size: 0.8125rem;
}

// the value of the slider, beside its name
.cc-readout {
  float: right;
  font-weight: 600;
}

@media (max-width: 768px) {
  .b-tabs ._form {
    display: block;
  }

  .cc-content {
    padding-left: 0;
    border-left: 0;
  }

  .cc-nav {
    position: static;
    display: flex;
    gap: 0.375rem;
    margin-bottom: 0.75rem;
    padding-bottom: 0.25rem;
    overflow-x: auto;
  }

  .cc-tab {
    flex: none;
    width: auto;
    margin: 0;
    padding: 0.375rem 0.75rem;
    border: 1px solid var(--casa-border-faint);
    border-radius: 1rem;
    white-space: nowrap;
  }

  .cc-tab-tile {
    width: auto;
    height: auto;
    background: none;
  }

  .cc-tab-hint,
  .cc-tab-chip {
    display: none;
  }

  // the parts of the address one under the other
  .cc-webui :deep(.field.has-addons) {
    flex-wrap: wrap;
    gap: 0.5rem;

    > .control {
      flex: 1 1 100%;
    }
  }

  // the readout says the value: the marks under the slider would not fit
  .cc-memory :deep(.b-slider-tick-label) {
    display: none;
  }
}

::v-deep .b-slider-tick {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  -webkit-box-shadow: 0 0 0 2px #ccc;
  box-shadow: 0 0 0 2px #ccc;
  background-color: #fff;

  &.is-tick-hidden {
    background-color: #fff;
  }
}

::v-deep .b-slider-tick-label {
  font-size: 0.75rem;
}

::v-deep .b-slider-thumb-wrapper .tooltip-content {
  font-size: 0.75rem;
}
</style>
