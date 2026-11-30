<template>
	<div class="modal-card">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="pencil-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Rename') }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<!-- the new name, beside the picture of what is renamed -->
			<section class="settings-card has-anatomy">
				<div class="_head">
					<span class="_tile is-plain" aria-hidden="true"><img :src="getIconFile(item)" alt=""></span>
					<b-field :message="errors" :type="errorType" class="_grow mb-0" expanded>
						<b-input ref="rinput" v-model="fileName" @keyup.enter="saveNewName"
							@update:model-value="fileName = fileName.replace(/\//g, '')"></b-input>
					</b-field>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :label="$t('Submit')" expaned rounded type="is-primary" @click="saveNewName" />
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
		item: Object,
	},
	data() {
		return {
			fileName: this.item.name,
			errorType: '',
			errors: '',
		}
	},
	mounted() {
		this.$nextTick(() => {
			this.$refs.rinput.getElement().select()
		})
	},

	methods: {
		saveNewName() {
			const newPath = path.join(this.$store.state.currentPath, this.fileName)
			if (this.item.name === this.fileName) {
				this.$emit('close')
				return false
			}
			this.$api.file.rename(this.item.path, newPath).then((res) => {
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
