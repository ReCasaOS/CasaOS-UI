<template>
	<div class="network-confirm-page is-flex is-justify-content-center is-align-items-center">
		<div class="network-confirm has-text-centered" data-nc-panel>
			<h2 class="title is-4">{{ $t('New IP address') }}</h2>

			<template v-if="state === 'open'">
				<p class="mb-2" data-nc-ask>
					{{ $t('The box answers at its new address. Keep this setting?') }}
				</p>
				<p v-if="open.old_address || open.new_address" class="is-size-7 mb-2" data-nc-addresses>
					{{ $t('{old} to {new}', { old: open.old_address || '?', new: open.new_address || '?' }) }}
				</p>
				<p class="is-size-7 mb-3" data-nc-left>
					{{ $t('The box goes back to the old address in {seconds} seconds if you do not.', { seconds: open.seconds_left }) }}
				</p>
				<p v-if="limited" class="is-size-7 mb-2" data-nc-limited role="alert">
					{{ $t('Too many tries. Wait a moment and try again.') }}
				</p>
				<b-button :disabled="busy" data-nc-keep rounded type="is-primary" @click="keep">
					{{ $t('Keep this setting') }}
				</b-button>
			</template>

			<p v-else-if="state === 'expired'" data-nc-expired role="status">
				{{ open.old_address
					? $t('Time is up. The box goes back to {address} by itself, which takes a few seconds.', { address: open.old_address })
					: $t('Time is up. The box goes back to the old address.') }}
			</p>
			<p v-else-if="state === 'kept'" data-nc-kept role="status">
				{{ $t('The new address is kept.') }}
				<a href="#/">{{ $t('Open the dashboard') }}</a>
			</p>
			<p v-else-if="state === 'reverted'" data-nc-reverted role="status">
				{{ $t('The box went back to its old address. Nothing was changed.') }}
			</p>
			<p v-else-if="state === 'none'" data-nc-none role="status">
				{{ $t('Nothing is waiting for confirmation here. The time may be up, or the link was already used.') }}
			</p>
			<p v-else-if="state === 'limited'" data-nc-limited role="alert">
				{{ $t('Too many tries. Wait a moment: this page tries again by itself.') }}
			</p>
			<p v-else data-nc-waiting role="status">
				{{ $t('Waiting for the box to answer…') }}
			</p>
		</div>
	</div>
</template>

<script>
const EVERY_MS = 2000
// after the box said "too many", gentler
const SLOW_MS = 10000
// how long after the time is up the page waits for the box to say how the trial ended
const GRACE_MS = 3000

export default {
	name: 'NetworkConfirm',
	data() {
		return { state: 'waiting', open: { seconds_left: 0, old_address: '', new_address: '' }, busy: false, limited: false, timer: null, endTimer: null, round: 0 }
	},
	mounted() {
		// the code is in the fragment of the link: it is kept here, and the address bar is cleaned of it first
		const { id, code } = this.$route.query
		this.id = String(id ?? '')
		this.code = String(code ?? '')
		this.$router.replace({ path: this.$route.path })
		if (!this.id || !this.code) {
			this.state = 'none'
			return
		}
		this.poll()
	},
	unmounted() {
		this.round++
		this.stop()
	},
	methods: {
		stop() {
			clearTimeout(this.timer)
			clearTimeout(this.endTimer)
		},
		async poll() {
			let wait = EVERY_MS
			const round = this.round
			try {
				const res = await this.$api.networkAddress.status(this.id, this.code)
				if (round !== this.round) {
					return
				}
				const data = res.data?.data ?? res.data ?? {}
				this.limited = false
				clearTimeout(this.endTimer)
				if (data.state === 'open') {
					const left = data.seconds_left ?? 0
					this.state = 'open'
					this.open = { ...data, seconds_left: left }
					// the box may leave this address before it can say so; the page still asks, in case it answers again
					this.endTimer = setTimeout(() => (this.state = 'expired'), left * 1000 + GRACE_MS)
				} else {
					this.state = data.state === 'kept' ? 'kept' : 'reverted'
					return
				}
			} catch (err) {
				if (round !== this.round) {
					return
				}
				const status = err?.response?.status
				if (status === 404) {
					clearTimeout(this.endTimer)
					this.state = 'none'
					return
				}
				// the box is not up at this address yet: go on asking
				if (status === 429) {
					this.state = ['open', 'expired'].includes(this.state) ? this.state : 'limited'
					wait = SLOW_MS
				}
			}
			this.timer = setTimeout(this.poll, wait)
		},
		async keep() {
			this.busy = true
			try {
				await this.$api.networkAddress.keep(this.id, this.code)
				this.end('kept')
			} catch (err) {
				const status = err?.response?.status
				if (status === 409) {
					this.end('reverted')
				} else if (status === 404) {
					this.end('none')
				} else if (status === 429) {
					this.limited = true
				}
			} finally {
				this.busy = false
			}
		},
		end(state) {
			// an answer still on its way must not undo this result
			this.round++
			this.stop()
			this.state = state
		},
	},
}
</script>

<!-- its own card: the sign-in page's styles load with that page, not with this one -->
<style lang="scss">
.network-confirm-page {
	height: calc(100% - 5.5rem);
	position: relative;
	z-index: 500;

	.network-confirm {
		width: 28rem;
		max-width: calc(100% - 2rem);
		color: var(--casa-text);
		background: var(--casa-surface);
		border: 1px solid var(--casa-border-faint);
		border-radius: 14px;
		box-shadow: 0 16px 48px rgb(0 0 0 / 18%);
		padding: 1.75rem 2rem;
	}
}
</style>
