<template>
	<div class="modal-card disk-learn-more">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="harddisk" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Build data station') }}</h3>
				<p class="is-size-7 _has-text-gray">{{ $t('Get a huge storage space merged from several hard drives.') }}</p>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="close" />
		</header>
		<section class="modal-card-body">
			<!-- what to do at this step, and its picture -->
			<section class="settings-card has-anatomy">
				<div class="_body pt-3">
					<div v-show="steps === 1">
						<p class="mb-2">
							<span class="_content-title">{{ $t('Step1:') }}</span>
							<span>{{ $t('Insert more Immovable hard drives and restart.') }}</span>
						</p>
						<img alt="" class="_picture" src="@/assets/img/learn/diskLearnMore-1.svg">
					</div>
					<div v-show="steps === 2">
						<p class="mb-2">
							<span class="_content-title">{{ $t('Step2:') }}</span>
							<span>{{ $t('Create storages.') }}</span>
						</p>
						<img alt="" class="_picture" src="@/assets/img/learn/diskLearnMore-2.svg">
					</div>
					<div v-show="steps === 3">
						<p class="mb-2">
							<span class="_content-title">{{ $t('Step3:') }}</span>
							<span>{{ $t('Merge several storages and submit.') }}</span>
						</p>
						<img alt="" class="_picture" src="@/assets/img/learn/diskLearnMore-3.svg">
					</div>
				</div>
			</section>
		</section>
		<footer class="modal-card-foot is-justify-content-flex-end">
			<b-button rounded type="is-primary" @click="steps += 1">
				{{ $t(nextTitle) }}
			</b-button>
		</footer>
	</div>
</template>

<script>
export default {
	name: 'diskLearnMore.vue',
	data() {
		return {
			steps: 1,
			nextTitle: 'Next',
		}
	},
	watch: {
		steps(val) {
			if (val === 3) {
				this.nextTitle = 'Close'
			}
			if (val > 3) {
				this.close()
			}
		},
	},
	methods: {
		close() {
			this.$emit('close')
		},
	},
}
</script>

<style lang="scss"  scoped>
._content-title {
	margin-right: 0.25rem;
	color: var(--casa-text-lead);
	font-weight: 600;
}

// the three pictures are drawn for a light ground: they keep one, whatever the theme
._picture {
	display: block;
	width: 100%;
	border-radius: 0.5rem;
	background: #fff;
}
</style>
