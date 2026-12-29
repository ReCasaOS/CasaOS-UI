<template>
	<div class="modal-card account-panel w-424">
		<VeeForm v-slot="{ handleSubmit }" as="span">
			<!-- Modal-Card Header Start -->
			<header class="modal-card-head has-tile">
				<!-- the account itself: its picture, to change by a click -->
				<div v-if="state === 1" class="_avatar is-relative">
					<div class="edit-avatar is-absolute">
						<b-icon icon="edit-outline" pack="casa" />
						<input type="file" class="file-input" accept="image/*" @change="loadImage($event)">
					</div>
					<b-image :src="avatarUrl" :src-fallback="$asset('/img/account/default-avatar.svg')" class="is-64x64" rounded />
				</div>
				<span v-else class="_tile is-plain" aria-hidden="true"><b-icon :icon="state === 7 || state === 8 ? 'key-outline' : state === 5 ? 'shield-check-outline' : state === 4 ? 'image-outline' : state === 2 ? 'account-outline' : 'lock-outline'" /></span>
				<div class="_text">
					<h3 class="title is-header">
						{{ title }}
					</h3>
					<p v-if="state === 1" class="is-size-7 _has-text-gray">{{ userInfo.username }} · {{ $store.getters.canWrite ? $t('Owner') : $t('Account') }}</p>
				</div>
				<div>
					<b-button :label="$t('Logout')" rounded type="is-danger is-light" @click="logout" />
				</div>
				<!-- below 1024px the panel is a window over the page, as Settings is (CasaOS#420) -->
				<button :aria-label="$t('Close')" class="close-button _settings-close" type="button" @click="$emit('close')">
					<b-icon icon="close-outline" pack="casa" />
				</button>
			</header>
			<!-- Modal-Card Header End -->
			<!-- Modal-Card Body Start -->
			<section class="modal-card-body " :class="bodyPadding">
				<template v-if="state === 1">
					<section class="settings-card has-anatomy">
						<div class="_body pt-2">
							<div class="_rows">
								<div class="_row account-item">
									<span class="_tile is-plain _small" aria-hidden="true"><b-icon icon="account-outline" size="is-small" /></span>
									<div class="_grow">
										<p class="_hint">{{ $t('Name') }}</p>
										<p class="has-text-weight-medium">{{ userInfo.username }}</p>
									</div>
									<!-- the login name of an account is the owner's to choose -->
									<b-button v-if="$store.getters.canWrite" :label="$t('Edit')" class="edit-button" rounded size="is-small" @click.stop="goto(2);" />
								</div>
								<div class="_row account-item">
									<span class="_tile is-plain _small" aria-hidden="true"><b-icon icon="lock-outline" size="is-small" /></span>
									<div class="_grow">
										<p class="_hint">{{ $t('Password') }}</p>
										<p class="_has-text-gray">{{ hasPassword ? '••••••' : $t('None · signs in with a passkey') }}</p>
									</div>
									<b-button :label="hasPassword ? $t('Edit') : $t('Set a password')" class="edit-button" rounded size="is-small" @click.stop="goto(3);" />
								</div>
								<div class="_row account-item">
									<span :class="userInfo.totp_enabled ? 'is-ok' : 'is-plain'" class="_tile _small" aria-hidden="true"><b-icon icon="shield-check-outline" size="is-small" /></span>
									<div class="_grow">
										<p class="_hint">{{ $t('Two-factor authentication') }}</p>
										<p v-if="hasPassword"><span :class="{ 'is-ok': userInfo.totp_enabled }" class="_chip">{{ userInfo.totp_enabled ? $t('On') : $t('Off') }}</span></p>
										<p v-else class="_has-text-gray">{{ $t('Not needed without a password') }}</p>
									</div>
									<b-button v-if="hasPassword" :label="$t('Edit')" class="edit-button" rounded size="is-small" @click.stop="goto(5);" />
								</div>
								<div class="_row account-item">
									<span :class="userInfo.passkey_count ? 'is-ok' : 'is-plain'" class="_tile _small" aria-hidden="true"><b-icon icon="key-outline" size="is-small" /></span>
									<div class="_grow">
										<p class="_hint">{{ $t('Passkeys') }}</p>
										<p><span :class="{ 'is-ok': userInfo.passkey_count }" class="_chip">{{ userInfo.passkey_count || $t('No passkeys') }}</span></p>
									</div>
									<b-button :label="$t('Edit')" class="edit-button" rounded size="is-small" @click.stop="goto(7);" />
								</div>
								<div v-if="showCodesRow" class="_row account-item">
									<span :class="codesLow ? 'is-bad' : 'is-ok'" class="_tile _small" aria-hidden="true"><b-icon icon="key-outline" size="is-small" /></span>
									<div class="_grow">
										<p class="_hint">{{ $t('Recovery codes') }}</p>
										<p><span :class="codesLow ? 'is-bad' : 'is-ok'" class="_chip">{{ $t('{n} left', { n: codesLeft }) }}</span></p>
									</div>
									<b-button :label="$t('Regenerate')" class="edit-button" rounded size="is-small" @click.stop="goto(8);" />
								</div>
							</div>
						</div>
						<div class="_foot is-justify-content-flex-end">
							<b-button :label="$t('Sign out everywhere else')" rounded size="is-small" @click.stop="goto(6)" />
						</div>
					</section>
				</template>

				<template v-else-if="state === 2">
					<VeeField v-slot="{ errors, meta }" :model-value="user.username" name="User" rules="required">
						<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }" class="mb-0 has-text-light">
							<b-input v-model="user.username" type="text" @keyup.enter="handleSubmit(saveUser)" />
						</b-field>
					</VeeField>
				</template>

				<template v-else-if="state === 3">
					<b-notification v-if="hasPassword" v-model="notificationShow" aria-close-label="Close notification" auto-close role="alert" type="is-danger">
						{{ message }}
					</b-notification>
					<template v-if="hasPassword">
						<VeeField v-slot="{ errors, meta }" :model-value="oriPassword" name="oriPassword" rules="required|min:5">
							<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }" class="mb-3 has-text-light">
								<b-input v-model="oriPassword" :placeholder="$t('Original password')" password-reveal type="password" />
							</b-field>
						</VeeField>
						<VeeField v-slot="{ errors, meta }" :model-value="password" name="password" rules="required|min:5">
							<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }" class="mb-3 has-text-light">
								<b-input v-model="password" :placeholder="$t('New password')" password-reveal type="password" />
							</b-field>
						</VeeField>
						<VeeField v-slot="{ errors, meta }" :model-value="confirmation" name="Password Confirmation" rules="required|confirmed:@password">
							<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }" class="mb-0">
								<b-input v-model="confirmation" :placeholder="$t('Confirm the new password again')" password-reveal type="password" @keyup.enter="savePassword(savePassword)" />
							</b-field>
						</VeeField>
						<hr>
					</template>
					<PasswordlessPanel @busy="isLoading = $event" @codes="codesShown = $event" @token="onToken" @done="goto(1)" />
				</template>

				<template v-else-if="state === 4">
					<div class="is-flex">
						<div class="cropper-wrapper is-flex-grow-0 is-flex-shrink-0">
							<Cropper :src="image.src" :debounce="false" :stencil-props="stencilProps" check-orientation :min-height="80" :min-width="80" :canvas="canvasProps" :default-size="defaultSize" @change="onChange" />
						</div>
						<div class=" is-flex is-justify-content-right is-align-items-center is-flex-grow-1">
							<div class=" has-text-centered">
								<Preview :width="80" :height="80" :image="result.image" :coordinates="result.coordinates" class="preview" />
								<p class="has-text-emphasis-04 has-text-gray-font mt-2">
									Preview
								</p>
							</div>
						</div>
					</div>
				</template>

				<template v-else-if="state === 5">
					<TwoFactorPanel @change="setTotp" @done="goto(1)" @token="keepSession" />
				</template>

				<template v-else-if="state === 7">
					<PasskeyPanel @change="setPasskeyCount" @token="keepSession" />
				</template>

				<template v-else-if="state === 8">
					<RecoveryCodesPanel @busy="isLoading = $event" @codes="codesShown = $event" @token="onToken" @done="codesShown = false; updateUserInfo()" />
				</template>

				<template v-else-if="state === 6">
					<b-notification v-model="notificationShow" aria-close-label="Close notification" auto-close role="alert" type="is-danger">
						{{ message }}
					</b-notification>
					<p v-if="hasPassword" class="mb-4">
						{{ $t('Enter your password to sign out every other session. One already open keeps working for up to 3 hours.') }}
					</p>
					<ConfirmIdentity v-model="oriPassword" @confirmed="token => signOutElsewhere({ confirmation: token })" @submit="signOutElsewhere()" />
				</template>
			</section>
			<!-- Modal-Card Body End -->
			<!-- Modal-Card Footer Start -->

			<footer v-if="state !== 1" class="modal-card-foot is-flex is-align-items-center" :class="buttonAlign">
				<!-- the new codes are shown once: they are left by "I have saved these codes" only -->
				<b-button :disabled="isLoading || codesShown" :label="$t('Back')" rounded @click.stop="goto(1)" />
				<b-button v-if="state === 2" :label="$t('Submit')" expaned rounded type="is-dark" @click="handleSubmit(saveUser)" />
				<b-button v-else-if="state === 3 && hasPassword" :label="$t('Submit')" expaned rounded type="is-dark" @click="handleSubmit(savePassword)" />
				<b-button v-else-if="state === 4" :label="$t('Submit')" expaned rounded type="is-dark" @click="handleSubmit(saveAvatar)" />
				<b-button v-else-if="state === 6 && hasPassword" :disabled="!oriPassword" :label="$t('Submit')" expaned rounded type="is-dark" @click="signOutElsewhere()" />
			</footer>
			<!-- Modal-Card Footer End -->
		</VeeForm>
		<b-loading v-model="isLoading" :is-full-page="false" />
	</div>
</template>

<script>
import { Field as VeeField, Form as VeeForm } from 'vee-validate'
import { Cropper, Preview } from 'vue-advanced-cropper'
import { currentToken, keepUser } from '@/desktop/signedIn'
import { getAccessToken, sameSession, saveTokens, saveUser, sessionMark } from '@/service/session'
import ConfirmIdentity from './ConfirmIdentity.vue'
import PasskeyPanel from './PasskeyPanel.vue'
import PasswordlessPanel from './PasswordlessPanel.vue'
import RecoveryCodesPanel from './RecoveryCodesPanel.vue'
import TwoFactorPanel from './TwoFactorPanel.vue'
import 'vue-advanced-cropper/dist/style.css'
import 'vue-advanced-cropper/dist/theme.compact.css'

function getMimeType(file, fallback = null) {
	const byteArray = (new Uint8Array(file)).subarray(0, 4)
	let header = ''
	for (let i = 0; i < byteArray.length; i++) {
		header += byteArray[i].toString(16)
	}
	switch (header) {
		case '89504e47':
			return 'image/png'
		case '47494638':
			return 'image/gif'
		case 'ffd8ffe0':
		case 'ffd8ffe1':
		case 'ffd8ffe2':
		case 'ffd8ffe3':
		case 'ffd8ffe8':
			return 'image/jpeg'
		default:
			return fallback
	}
}

const avatarUrlPrefix = 'v1/users/avatar?token='

export default {
	name: 'AccountPanel',
	components: {
		VeeField,
		VeeForm,
		Cropper,
		Preview,
		ConfirmIdentity,
		PasskeyPanel,
		PasswordlessPanel,
		RecoveryCodesPanel,
		TwoFactorPanel,
	},
	emits: ['close'],
	data() {
		return {
			isLoading: false,
			gone: false,
			// the new recovery codes are on screen (the title says so, whatever the account has now)
			codesShown: false,
			state: 1,
			user: this.$store.state.user,
			username: this.$store.state.user.username,
			avatarUrl: `${avatarUrlPrefix}${this.$store.state.token || getAccessToken()}`,
			oriPassword: '',
			password: '',
			confirmation: '',
			message: '',
			notificationShow: false,
			image: {
				src: null,
				type: null,
			},
			result: {
				coordinates: null,
				image: null,
				canvas: null,
			},
			stencilProps: {
				aspectRatio: 1,
			},
			canvasProps: {
				height: 160,
				width: 160,
			},
		}
	},
	computed: {
		title() {
			let val = ''
			switch (this.state) {
				case 1:
					val = this.$t('Account')
					break
				case 2:
					val = this.$t('Change name')
					break

				case 3:
					val = this.codesShown ? this.$t('Recovery codes') : this.hasPassword ? this.$t('Change Password') : this.$t('Set a password')
					break
				case 4:
					val = this.$t('Change Avatar')
					break
				case 5:
					val = this.$t('Two-factor authentication')
					break
				case 6:
					val = this.$t('Sign out everywhere else')
					break
				case 7:
					val = this.$t('Passkeys')
					break
				case 8:
					val = this.$t('Recovery codes')
					break
				default:
					break
			}
			return val
		},
		userInfo() {
			return this.$store.state.user
		},
		// an old saved user has no has_password: it has one
		hasPassword() {
			return this.userInfo.has_password !== false
		},
		// only once the server has said (an old saved user with two-factor on keeps today's panel)
		showCodesRow() {
			return this.userInfo.recovery_codes_left !== undefined && (!this.hasPassword || this.userInfo.totp_enabled)
		},
		codesLeft() {
			return this.userInfo.recovery_codes_left ?? 0
		},
		codesLow() {
			return this.codesLeft <= 2
		},
		bodyPadding() {
			// the account's own view is a card: it takes the window's usual padding
			return this.state === 4 ? 'px-40 py-24' : ''
		},
		buttonAlign() {
			return this.state === 1 ? 'is-justify-content-center' : 'is-justify-content-end'
		},
	},
	unmounted() {
		this.gone = true
		if (this.image.src) {
			URL.revokeObjectURL(this.image.src)
		}
	},

	methods: {
		goto(val) {
			this.state = val
			this.codesShown = false
			if (val === 1) {
				if (this.image.src) {
					URL.revokeObjectURL(this.image.src)
				}
				this.oriPassword = ''
				this.password = ''
				this.confirmation = ''
				this.username = this.userInfo.username
			}
		},
		setTotp(on) {
			this.$store.commit('SET_TOTP_ENABLED', on)
			saveUser(this.$store.state.user)
		},
		setPasskeyCount(count) {
			this.$store.commit('SET_PASSKEY_COUNT', count)
			saveUser(this.$store.state.user)
		},
		onChange({ coordinates, image, canvas }) {
			this.result = {
				coordinates,
				image,
				canvas,
			}
		},
		loadImage(event) {
			const { files } = event.target
			if (files && files[0]) {
				if (this.image.src) {
					URL.revokeObjectURL(this.image.src)
				}
				const blob = URL.createObjectURL(files[0])
				const reader = new FileReader()
				reader.onload = (e) => {
					this.image = {
						src: blob,
						type: getMimeType(e.target.result, files[0].type),
					}
					this.goto(4)
				}
				reader.readAsArrayBuffer(files[0])
			}
		},
		defaultSize({ imageSize, visibleArea }) {
			return {
				width: (visibleArea || imageSize).width,
				height: (visibleArea || imageSize).height,
			}
		},

		async refreshUser() {
			try {
				const askedWith = currentToken()
				const userRes = await this.$api.users.getUserInfo()
				this.$store.commit('SET_USER', userRes.data.data)
				// a renamed account stays the one this browser is signed in as: its settings still save
				keepUser(userRes.data.data, askedWith)
				return true
			} catch (error) {
				console.error(error.response?.message || error.message)
				return false
			}
		},
		async updateUserInfo() {
			if (await this.refreshUser()) {
				this.goto(1)
			}
		},
		// the old pair is dead: the new one is kept first, then the account is read again (the screen stays: the codes may be on it)
		onToken(token, from) {
			this.keepSession(token, from)
			return this.refreshUser()
		},
		async saveUser() {
			this.isLoading = true
			try {
				await this.$api.users.setUserInfo(this.user)
				// its answer is the bare row: has_password, passkey_count and recovery_codes_left come with /current
				await this.refreshUser()
				this.user = this.$store.state.user
				this.goto(1)
				this.isLoading = false
			} catch (error) {
				console.error(error.response.message)
				this.isLoading = false
			}
		},

		async savePassword() {
			this.isLoading = true
			const from = sessionMark()
			try {
				const res = await this.$api.users.changePassword({
					old_password: this.oriPassword,
					password: this.password,
				})
				// The change ends every session of the account, this one too, and answers with the
				// tokens this one goes on with. An older user service answers with the user alone.
				this.keepSession(res?.data?.data?.token, from)
				this.oriPassword = ''
				this.password = ''
				this.confirmation = ''
				this.isLoading = false
				this.goto(1)
			} catch (error) {
				this.isLoading = false
				this.notificationShow = true
				this.message = error.response.data.message
			}
		},

		// the tokens this session goes on with, once the others have ended
		// `from`: the session mark the request began under; an answer that finds another (a sign-out, and perhaps a sign-in, in between) is not this session's
		keepSession(token, from) {
			// the panel is gone with the session it was opened in (a sign-out closes it): what a child panel answers late is not for the next one
			if (!token || this.gone || (from !== undefined && !sameSession(from))) {
				return
			}
			saveTokens(token)
			this.$store.commit('SET_ACCESS_TOKEN', token.access_token)
			this.$store.commit('SET_REFRESH_TOKEN', token.refresh_token)
		},

		async signOutElsewhere(proof = { password: this.oriPassword }) {
			// two requests answered out of order would leave an ended pair in the browser
			if (this.isLoading || !(proof.password || proof.confirmation)) {
				return
			}
			this.isLoading = true
			const from = sessionMark()
			try {
				const res = await this.$api.users.endSessions(proof)
				this.keepSession(res?.data?.data?.token, from)
				this.oriPassword = ''
				this.isLoading = false
				this.$buefy.toast.open({ message: this.$t('The other sessions are signed out.'), type: 'is-success' })
				this.goto(1)
			} catch (error) {
				this.isLoading = false
				this.notificationShow = true
				this.message = error.response?.data?.message || error.message
			}
		},

		async saveAvatar() {
			this.isLoading = true
			const imageData = this.result.canvas.toDataURL()
			this.$api.users.saveAvatar({ file: imageData }).then(() => {
				this.$buefy.toast.open({
					message: this.$t(`Update successful`),
					type: 'is-success',
				})
				this.isLoading = false
				this.state = 1
			}).catch(() => {
				this.$buefy.toast.open({
					message: this.$t(`Update failure`),
					type: 'is-danger',
				})
				this.isLoading = false
			})
		},
		logout() {
			this.$messageBus('account_setting_logout')
			this.$store.commit('SET_DEFAULT_WALLPAPER')
			this.$router.push('/logout')
		},
	},
}
</script>

<style lang="scss" scoped>
// the top bar's dropdown items are nowrap: this panel and every panel inside it wrap
.modal-card {
  white-space: normal;

  @include mobile {
    margin: 0 !important;

    &.w-424 {
      width: auto !important;
    }
  }
}

// the tile of a line is smaller than a card's
._tile._small {
  width: 2rem;
  height: 2rem;
  border-radius: 0.625rem;
}

// a long title (two-factor authentication, in French) wraps beside the Logout button instead of running under it
.modal-card-head .title {
  overflow-wrap: anywhere;
}

// the picture in the head: Bulma caps the images of a navbar item at 1.75rem, and this panel opens in the top bar
._avatar {
  flex-shrink: 0;
  width: 4rem;
  height: 4rem;

  :deep(img) {
    width: 4rem;
    height: 4rem;
    max-height: none;
    object-fit: cover;
  }
}

// over the picture, whatever its size
.edit-avatar {
  cursor: pointer;
  inset: 0;
  border-radius: 50%;
  background-color: rgba(0, 0, 0, 0.5);
  transition: all 0.3s;
  z-index: 10;
  display: flex;
  justify-content: center;
  align-items: center;
  opacity: 0;

  .file-input {
    width: 100%;
    height: 100%;
    opacity: 0;
    border-radius: 50%;
    cursor: pointer;
  }

  .icon {
    pointer-events: none;
    color: #fff !important;
  }

  &:hover {
    opacity: 1;
  }
}

.cropper-wrapper {
  width: 220px;
  height: 220px;
  overflow: hidden;
  position: relative;
  background-color: rgba(0, 0, 0, 0.2);
  display: flex;
  justify-content: center;
  align-items: center;
}

.preview {
  border-radius: 50%;
}

.vue-advanced-cropper {
  ::v-deep img {
    max-height: none !important;
  }
}

::v-deep .vue-preview__image {
  max-height: none !important;
}

::v-deep .vue-simple-handler-wrapper {
  width: 18px !important;
  height: 18px !important;
}
</style>
