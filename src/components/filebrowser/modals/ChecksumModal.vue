<template>
	<!-- the SHA-256 of one file, calculated on the box when asked (CasaOS#325) -->
	<div class="modal-card">
		<header class="modal-card-head has-tile">
			<span class="_tile is-plain" aria-hidden="true"><img :src="getIconFile(item)" alt=""></span>
			<div class="_text">
				<h3 class="title is-header _name-of-file">{{ $t('Checksum (SHA-256)') }}</h3>
				<p class="_name-of-file">{{ item.name }}</p>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<p v-if="failed" class="has-text-danger">{{ $t('The checksum could not be calculated') }}</p>
			<p v-else-if="!checksum">{{ $t('Calculating the checksum…') }}</p>
			<b-field v-else grouped>
				<b-input :model-value="checksum" class="checksum-value" expanded readonly @focus="$event.target.select()" />
				<b-button rounded type="is-primary" @click="copyChecksum">{{ $t('Copy') }}</b-button>
			</b-field>
		</section>
	</div>
</template>

<script>
import copy from 'clipboard-copy'
import { mixin } from '@/mixins/mixin'

export default {
	mixins: [mixin],
	props: {
		item: Object,
	},
	emits: ['close'],
	data() {
		return {
			checksum: '',
			failed: false,
			controller: new AbortController(),
		}
	},
	mounted() {
		this.$api.file.checksum(this.item.path, this.controller.signal).then((res) => {
			this.checksum = res.data?.data?.checksum || ''
			this.failed = !this.checksum
		}).catch((error) => {
			// closing the window cancels the request: nobody left to tell
			if (!this.controller.signal.aborted) {
				this.failed = true
			}
			return error
		})
	},
	// the box stops reading the file once the request is closed
	beforeUnmount() {
		this.controller.abort()
	},
	methods: {
		async copyChecksum() {
			try {
				await copy(this.checksum)
				this.$buefy.toast.open({ message: this.$t('Copied to clipboard'), type: 'is-success' })
			} catch {
				// the value stays selectable in the field
				this.$buefy.toast.open({ message: this.$t('Copy failed'), type: 'is-danger' })
			}
		},
	},
}
</script>
