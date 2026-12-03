<template>
	<div class="overlay">
		<b-loading v-model="isLoading" :is-full-page="false"></b-loading>
		<header class="modal-card-head">
			<div class="is-flex-grow-1 is-flex ">
				<!-- Title Start -->
				<h3 class="title is-5 one-line mr-4">{{ item.name }}</h3>
				<!-- Title End -->
			</div>
			<div class="is-flex is-align-items-center">
				<!-- Download File Button Start -->
				<b-button :label="$t('Download')" class="mr-2" icon-left="download" rounded size="is-small"
					type="is-primary" @click="download" />
				<!-- Download File Button End -->
				<!-- Close Button Start -->
				<div class="close-button" @click="$emit('close')">
					<b-icon icon="close-outline" pack="casa"></b-icon>
				</div>
				<!-- Close File Button End -->
			</div>
		</header>

		<!-- Player Start -->
		<div class="is-flex is-justify-content-center is-align-items-center is-flex-grow-1 v-container video">
			<div class="scrollbars-light doc-container">
				<!-- @vue-office/pdf 2.x bundles pdf.js 4.7.0, past CVE-2024-4367 (fixed in 4.2.67).
					isEvalSupported: false is kept as defence in depth. -->
				<vue-office-pdf :src="src" :options="{ isEvalSupported: false }" @rendered="rendered" />
			</div>
		</div>
		<!-- Player Start -->

		<!-- Player Footer Start -->
		<div class="v-footer is-flex is-justify-content-center">

		</div>
		<!-- Player Footer End -->
	</div>
</template>

<script>
import VueOfficePdf from '@vue-office/pdf'
import { mixin } from '@/mixins/mixin'

export default {
	components: {
		VueOfficePdf,
	},
	mixins: [mixin],
	props: {
		item: {
			type: Object,
			default: () => {
				return {
					path: '/DATA/1.png',
					name: '1.png',
				}
			},
		},
	},
	data() {
		return {
			type: '',
			ext: '',
			isLoading: true,
			src: this.getFileUrl(this.item),
		}
	},
	methods: {
		rendered() {
			this.isLoading = false
		},
	},
}
</script>

<style lang="scss" scoped>
/* v2 sizes its inner wrapper with width: 100%, so as a flex item inside a centred
   row container it collapses to 0px and pdf.js renders nothing. Give it a basis. */
::v-deep .vue-office-pdf {
	width: 100%;
}

::v-deep .vue-office-docx {
	height: 100%;
	width: 100%;

	.docx-wrapper {
		background-color: var(--casa-surface);

		>section.docx {
			box-shadow: none;
		}
	}
}
</style>
