<template>
	<!-- a file CasaOS has no viewer for: what it is, and the way to take it -->
	<div class="modal-card">
		<header class="modal-card-head has-tile">
			<span class="_tile is-plain" aria-hidden="true"><img :src="getIconFile(item)" alt=""></span>
			<div class="_text">
				<h3 class="title is-header _name-of-file">{{ item.name }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<b-button icon-left="download" rounded type="is-primary" @click="download">{{ $t('Download') }}
				{{ renderSize(item.size) }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import { mixin } from '@/mixins/mixin'

export default {
	mixins: [mixin],
	props: {
		item: Object,
	},
	data() {
		return {}
	},
	methods: {
		download() {
			this.downloadFile(this.item)
			this.$emit('close')
			// this.$parent.fullScreen = true
			// console.log(this.$parent);
		},
	},
}
</script>
