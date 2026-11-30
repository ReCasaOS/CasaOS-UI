<template>
	<div class="modal-card">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="file-plus-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('New File') }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<section class="settings-card has-anatomy">
				<div class="_head">
					<span class="_tile is-plain" aria-hidden="true"><img :src="require('@/assets/img/filebrowser/text-x-generic.svg')" alt=""></span>
					<b-field :message="errors" :type="errorType" class="_grow mb-0" expanded>
						<b-input v-model="fileName" @keyup.enter="createFolder" ref="inputs"
							@update:model-value="fileName = fileName.replace(/\//g, '')"></b-input>
					</b-field>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :label="$t('Submit')" expaned rounded type="is-primary" @click="createFolder" />
			</div>
		</footer>
	</div>
</template>

<script>
import path from 'path'
import { mixin } from '@/mixins/mixin'

export default {
	mixins: [mixin],
	props: {
		currentPath: String,
	},
	data() {
		return {
			fileName: 'New File',
			errorType: '',
			errors: '',
		}
	},
	mounted() {
		this.$nextTick(() => {
			this.$refs.inputs.getElement().select()
		})
	},
	methods: {

		createFolder() {
			const newPath = path.join(this.currentPath, this.fileName)
			this.$api.file.create(newPath).then((res) => {
				if (res.data.success == 200) {
					this.$emit('reload')
					this.$emit('close')
				} else {
					this.errorType = 'is-danger'
					this.errors = res.data.message
				}
			})
		},
	},

}
</script>

<style></style>
