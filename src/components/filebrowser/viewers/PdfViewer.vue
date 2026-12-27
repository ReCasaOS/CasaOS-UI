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
				<!-- The library asks <static-file-url>cmaps/ for CJK font maps (its default is unpkg.com: no internet, no CJK).
					public/pdfjs/cmaps is pdfjs-dist 3.1.81's cmaps/, the version the library inlines: replace them together. -->
				<!-- @vue-office/pdf inlines pdf.js 3.2.0: with eval on, a crafted PDF runs script in the
					dashboard (CVE-2024-4367, fixed in pdf.js 4.2.67). isEvalSupported: false is the fix
					pdf.js documents for older versions. -->
				<p v-if="failed" class="has-text-danger" data-pdf-error>{{ $t('The preview could not be loaded.') }}</p>
				<vue-office-pdf v-else :src="src" :options="{ isEvalSupported: false }" static-file-url="/pdfjs/" @error="failedToLoad" @rendered="rendered" />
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
			failed: false,
			src: this.getFileUrl(this.item),
		}
	},
	methods: {
		rendered() {
			this.isLoading = false
		},
		// the library emits error when the file cannot be fetched or parsed: without this the spinner never stops
		failedToLoad() {
			this.failed = true
			this.isLoading = false
		},
	},
}
</script>

<style lang="scss" scoped>
// .doc-container is a centring flex box: without a width the PDF view shrinks to 0 px and renders nothing (CasaOS#408)
:deep(.vue-office-pdf) {
	height: 100%;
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
