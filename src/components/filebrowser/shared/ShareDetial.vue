<!--
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-07-29 16:10:49
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-08-02 11:28:28
 * @FilePath: \CasaOS-UI\src\components\filebrowser\shared\ShareDetial.vue
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
-->
<template>
	<div class="modal-card">
		<header class="modal-card-head has-tile">
			<span class="_tile is-ok" aria-hidden="true"><b-icon icon="folder-check-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Folder has been shared') }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<div class="is-size-14px mb-3">
				{{ $t('Enter the following link to access the shared folder ( Samba ) .') }}
			</div>
			<!-- Only when the caller knows: the shared-folders list carries the
				accounts, and a share just created is told which ones it got. A file
				item from the browser carries nothing, and guessing "everyone" from
				nothing is the lie this line exists to prevent. -->
			<b-message v-if="Array.isArray(item.members)" :type="item.members.length ? 'is-light' : 'is-warning'"
				class="mb-3" size="is-small">
				{{ item.members.length
					? $t('Opens only with the accounts {names}.', { names: item.members.map(m => m.username).join(', ') })
					: $t('Anyone on the network can read and write this folder.') }}
			</b-message>
			<!-- the two ways to write the address, each with its copy icon -->
			<section class="settings-card">
				<b-field :label="$t('PC ( Windows explorer )')" class="mb-3">
					<b-input :model-value="pcPath" expanded icon-pack="casa" icon-right="copy-outline" icon-right-clickable name="subject"
						readonly @icon-right-click="copyToClipboard(pcPath)"></b-input>
				</b-field>
				<b-field :label="$t('Mac ( Finder )')" class="mb-0">
					<b-input :model-value="macPath" expanded icon-pack="casa" icon-right="copy-outline" icon-right-clickable name="subject"
						readonly @icon-right-click="copyToClipboard(macPath)"></b-input>
				</b-field>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :label="$t('I Got it')" expaned rounded type="is-primary" @click="$emit('close')" />
			</div>
		</footer>
	</div>
</template>

<script>
import copy from 'clipboard-copy'

export default {
	props: {
		item: {
			type: Object,
			default: () => ({}),
		},
	},
	computed: {
		pcPath() {
			const name = this.item.path.split('/').pop()
			return `\\\\${this.$baseIp}\\${name}`
		},
		macPath() {
			const name = this.item.path.split('/').pop()
			return `smb://${this.$baseIp}/${name}`
		},
	},
	created() {

	},
	methods: {
		copyToClipboard(value) {
			copy(value)
			this.$buefy.toast.open({
				message: this.$t('Copied to clipboard'),
				type: 'is-success',
			})
		},
	},
}
</script>

<style lang="scss">
// an address to copy, not a field to fill
.share-detial-panel {
	input[readonly] {
		background-color: var(--casa-surface-sunken);
	}
}
</style>
