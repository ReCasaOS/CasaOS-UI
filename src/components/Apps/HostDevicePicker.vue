<template>
	<div class="host-devices mb-4" data-host-devices>
		<b-button :aria-controls="panelId" :aria-expanded="String(open)" data-host-devices-toggle icon-left="plus" rounded size="is-small" @click="open = !open">
			{{ $t('Add from the box') }}
		</b-button>
		<div v-show="open" :id="panelId" class="host-devices-panel mt-3">
			<p class="help mb-3" data-host-devices-warning>
				{{ $t('A device ticked here gives the app direct access to that hardware.') }}
			</p>
			<p v-if="!devices.length" class="help">
				{{ $t('The box has no device to offer.') }}
			</p>
			<fieldset v-for="group in groups" :key="group.name" class="mb-3" :data-host-devices-group="group.name">
				<legend class="has-text-weight-semibold mb-1">
					{{ $t(group.label) }}
				</legend>
				<div v-for="device in group.devices" :key="device.path" class="mb-1">
					<!-- the group note is the label's own text: read with the name, and a click on it ticks too -->
					<b-checkbox :model-value="has(device)" :data-host-device="device.path" @update:model-value="ticked => pick(device, ticked)">
						<span class="host-devices-path">{{ device.path }}</span>
						<span v-if="detail(device)"> — {{ detail(device) }}</span>
						<span v-if="note(device)" class="help is-block" data-host-device-group-note>{{ note(device) }}</span>
					</b-checkbox>
				</div>
			</fieldset>
		</div>
	</div>
</template>

<script>
import { nanoid } from 'nanoid'

// the order and the names of the groups; the kinds are those of GET /v2/app_management/host/devices
const GROUPS = [
	{ name: 'gpu', label: 'GPU', kinds: ['render', 'card'] },
	{ name: 'video', label: 'Video', kinds: ['video', 'media'] },
	{ name: 'dma', label: 'DMA buffers', kinds: ['dma_heap'] },
	{ name: 'serial', label: 'Serial and USB', kinds: ['serial'] },
	{ name: 'other', label: 'Other accelerators', kinds: ['hwaccel'] },
]

// Ticks the box's devices into a service's device rows (`path:path`), and the group of a node that
// is not root's into its group_add, once. The free editor of the rows stays the one that shows them.
export default {
	name: 'HostDevicePicker',
	props: {
		// the service of the form: its `devices` rows and `group_add` are changed in place
		service: { type: Object, required: true },
		// what the box offers, as the route answers it
		devices: { type: Array, required: true },
	},
	data() {
		return { open: false, panelId: `host-devices-${nanoid(6)}` }
	},
	computed: {
		groups() {
			return GROUPS
				.map(group => ({ ...group, devices: this.devices.filter(d => group.kinds.includes(d.kind)) }))
				.filter(group => group.devices.length)
		},
	},
	methods: {
		has(device) {
			return (this.service.devices || []).some(row => row.host === device.path)
		},
		hasGroup(device) {
			return (this.service.group_add || []).some(g => String(g) === String(device.gid) || (device.group && g === device.group))
		},
		pick(device, ticked) {
			if (!ticked) {
				this.service.devices = this.service.devices.filter(row => row.host !== device.path)
				return
			}
			if (!this.has(device))
				this.service.devices.push({ host: device.path, container: device.path })
			if (device.gid > 0 && !this.hasGroup(device))
				this.service.group_add = [...(this.service.group_add || []), device.gid]
		},
		detail(device) {
			return [device.name, device.driver].filter(Boolean).join(', ')
		},
		// a node a non-root app can open only as a member of its group
		note(device) {
			if (!(device.gid > 0))
				return ''
			return device.group
				? this.$t('Also adds the group {gid} ({group}).', { gid: device.gid, group: device.group })
				: this.$t('Also adds the group {gid}.', { gid: device.gid })
		},
	},
}
</script>

<style scoped>
.host-devices-panel fieldset {
	border: 0;
	padding: 0;
	margin-inline: 0;
	min-width: 0;
}
.host-devices-path {
	font-family: monospace;
	overflow-wrap: anywhere;
}
</style>
