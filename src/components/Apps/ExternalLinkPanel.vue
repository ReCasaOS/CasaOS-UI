<template>
	<div class="modal-card external-link">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="link-variant" /></span>
			<div class="_text">
				<h3 class="title is-header">
					{{ panelTitle }}
				</h3>
				<p class="is-size-7 _has-text-gray">{{ $t('A tile on the dashboard that opens an address, with nothing to install.') }}</p>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close');" />
		</header>

		<section class="modal-card-body ">
			<section class="settings-card has-anatomy">
				<div class="_body pt-3">
					<VeeForm ref="ob1" as="span">
						<VeeField v-slot="{ errors, meta }" :model-value="hostname" :rules="addressRule" name="hostname">
							<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }"
								class="is-flex-wrap-nowrap">
								<template #label>
									{{ $t('Address') }}
									<label style="color:red">*</label>
								</template>
								<b-autocomplete ref="inputs" v-model="hostname" :data="filteredDataObj"
									:placeholder="$t('Local URL, public URL')" append-to-body field="hostname"
									max-height="120px" open-on-focus />
							</b-field>
						</VeeField>

						<div v-if="!state_hostIsExist" class="message-alert is-flex is-align-items-center">
							<div class="left mr-2 is-flex is-align-items-center">
								<b-icon icon="danger" pack="casa" />
							</div>
							<div class="main is-flex is-align-items-center">
								{{ $t('Eg: http://192.168.1.1:5000 or https://www.google.com') }}
							</div>
						</div>

						<VeeField v-slot="{ errors, meta }" :model-value="name" name="appName" rules="required">
							<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }"
								class="is-flex-wrap-nowrap">
								<template #label>
									{{ $t('App Name') }}
									<label style="color:red">*</label>
								</template>
								<b-input v-model="name"
									:placeholder="$t('Customize your APP name')" max-height="120px" />
							</b-field>
						</VeeField>

						<b-field :label="$t('Icon URL')" class="mb-0">
							<p class="control">
								<span class="button is-static container-icon">
									<b-image :key="icon" :src="icon" :src-fallback="$asset('/img/app/default.svg')"
										class="is-32x32" ratio="1by1" />
								</span>
							</p>
							<b-input v-model="icon" :placeholder="$t('Your custom icon URL')" expanded />
						</b-field>
					</VeeForm>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Connect')" :loading="isLoading" rounded type="is-primary" @click="connect" />
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { Field as VeeField, Form as VeeForm } from 'vee-validate'
import Business_LinkApp from '@/mixins/app/Business_LinkApp'
import Business_ShowNewAppTag from '@/mixins/app/Business_ShowNewAppTag'
import { freeLinkName, linkTitle, normalizeLinkAddress } from '@/mixins/app/linkAddress'
import smoothReflow from '@/mixins/smoothReflow'
import { linkSaved } from '@/service/linkMonitors'

export default {
	components: { VeeField, VeeForm },
	mixins: [smoothReflow, Business_ShowNewAppTag, Business_LinkApp],
	props: {
		linkName: {
			type: String,
			default: '',
		},
		// the name shown, when the link was renamed
		linkLabel: {
			type: String,
			default: '',
		},
		linkHost: {
			type: String,
			default: '',
		},
		linkIcon: {
			type: String,
			default: '',
		},
	},
	data() {
		return {
			hostname: '',
			name: '',
			title: {
				en_us: '',
			},
			icon: '',
			isLoading: false,
		}
	},
	computed: {
		filteredDataObj() {
			return this.$store.state.networkStorage
		},
		state_hostIsExist() {
			return this.hostname !== ''
		},
		panelTitle() {
			if (this.linkName === '') {
				return this.$t('Add External Link/APP')
			} else {
				return this.$t('Set External Link/APP')
			}
		},
	},
	watch: {},
	created() {
		this.hostname = this.linkHost || 'http://'
		this.name = this.linkLabel || this.linkName
		this.icon = this.linkIcon
	},

	mounted() {
		this.$nextTick(() => {
			this.$refs.inputs.focus()
		})
	},
	methods: {
		/**
		 * @description: Validate form async
		 * @param {object} ref ref of component
		 * @return {boolean}
		 */
		async checkStep(ref) {
			// vee-validate 3 resolves to a Boolean, v4 to { valid, ... } — and an
			// object is always truthy, so read `.valid` whenever it is there.
			const result = await ref.validate()
			return result?.valid ?? result
		},

		// the rule of the address field: the same one the card applies when it opens the link
		addressRule(value) {
			return normalizeLinkAddress(value, window.location) ? true : this.$t('An address starts with http:// or https://')
		},

		connect() {
			this.isLoading = true
			this.checkStep(this.$refs.ob1).then(async (valid) => {
				if (!valid) {
					this.isLoading = false
					return
				}
				// kept before the wait: the field stays editable while the list is read
				const hostname = normalizeLinkAddress(this.hostname, window.location)
				if (!hostname) {
					this.isLoading = false
					return
				}
				const title = this.name.trim()
				this.hostname = hostname
				let listLinkApp = await this.getLinkAppList()
				// the link being changed, whatever it is called now; a new one named as a link already there changes that one
				// (the one known by that name first: a renamed link may show it too, and of several such links none is taken)
				const shown = listLinkApp.filter(item => linkTitle(item) === title)
				const found = this.linkName
					? listLinkApp.find(item => item.name === this.linkName)
					: shown.find(item => item.name === title) || (shown.length === 1 ? shown[0] : undefined)
				const before = found && { ...found }
				if (found) {
					found.hostname = hostname
					found.icon = this.icon
					delete found.status
					// its name stays, as its place, its folder and its favorite are kept by it: only what is shown changes
					if (title === found.name)
						delete found.label
					else
						found.label = title
				} else {
					const name = freeLinkName(listLinkApp, this.linkName || title)
					listLinkApp = listLinkApp.concat({
						hostname,
						name,
						...(name === title ? {} : { label: title }),
						icon: this.icon,
						app_type: 'LinkApp',
					})
					this.addIdToSessionStorage(name)
				}
				this.saveLinkApp(listLinkApp, before)
			})
		},

		saveLinkApp(data, before) {
			const json = JSON.stringify(data)
			this.$api.users.saveLinkAppDetail(json).then(async (res) => {
				if (res.data.success == 200) {
					// the address monitor follows the link (CasaOS#320); it never holds the change back
					if (before)
						await linkSaved(this, before, data.find(item => item.name === before.name))
					this.isLoading = false
					let stor = res.data.data
					if (stor === '') {
						stor = []
					}
					this.$emit('updateState')
					this.$emit('close')
				} else {
					this.isLoading = false
					this.$buefy.toast.open({
						message: escape(res.data.message),
						type: 'is-warning',
					})
				}
			}).catch((err) => {
				this.isLoading = false
				this.$buefy.toast.open({
					message: escape(err.response.data.message || 'NOT FOUND'),
					type: 'is-danger',
				})
			})
		},

	},
}
</script>

<style lang="scss" scoped>
.modal-card-body {
    overflow-y: hidden;
}

.message-alert {
    padding: 0.4rem 1rem;
    margin-bottom: 0.75rem;
    background: var(--casa-warning-tint);
    border-radius: 4px;
    color: #d99000;
    font-size: 0.875rem;
}
</style>

<style lang="scss">
.network-storage-modal {
    .field-label {
        text-align: left;
    }
}

.smb-media {
    color: #999;
}
</style>
