<template>
	<div class="modal-card tips-modal">
		<header class="modal-card-head has-tile">
			<span class="_tile is-warn" aria-hidden="true"><b-icon icon="lightbulb-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Tips') }}</h3>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close');" />
		</header>

		<section class="modal-card-body">
			<section class="settings-card has-anatomy">
				<div class="_body pt-3">
					<textarea v-if="isEditing" v-model="tips" class="tips" :placeholder="$t('Something to remember eg. password')"></textarea>
					<div v-else v-dompurify-html:markdown="tipsHtml" class="tips content"></div>
				</div>
				<!-- the tips of an installed app can be rewritten; before an install they are only read -->
				<div v-if="name" class="_foot is-justify-content-flex-end">
					<b-button :icon-left="isEditing ? 'check' : 'pencil-outline'" :type="isEditing && isDifferentiation ? 'is-primary' : ''" rounded size="is-small" @click="toggle">
						{{ isEditing ? $t('Save') : $t('Edit') }}
					</b-button>
				</div>
			</section>
		</section>

		<footer v-if="!name" class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button rounded size="is-small" type="is-primary" @click="$emit('submit') && $emit('close')">
				{{ $t('Next Steps') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import merge from 'lodash/merge'
import { marked } from 'marked'
import YAML from 'yaml'
import { ice_i18n } from '@/mixins/base/common-i18n'

export default {
	name: 'TipEditorModal',
	props: {
		composeData: {
			type: Object,
			required: true,
		},
		name: {
			type: String,
			// required: true
		},
	},
	data() {
		return {
			isEditing: false,
			tips: '',
			tempTips: '',
		}
	},
	computed: {
		isDifferentiation() {
			return this.tempTips !== this.tips
		},
		// breaks: single newlines become <br>, as the markdown editor this replaced rendered them.
		tipsHtml() {
			// ice_i18n gives undefined when the app has no tip in any language it knows,
			// and marked throws on anything but a string.
			return marked.parse(typeof this.tips === 'string' ? this.tips : '', { breaks: true })
		},
	},
	watch: {
		composeData: {
			handler() {
				// Get tips in compose.
				const getValueByPath = this.composeData['x-casaos']
				if (getValueByPath?.tips?.custom || getValueByPath?.tips?.before_install) {
					this.tips = getValueByPath.tips.custom || ice_i18n(getValueByPath.tips.before_install)
				} else {
					this.tips = ''
				}
				// init tempTips
				this.tempTips = this.tips
			},
			immediate: true,
		},
	},
	mounted() {
	},
	methods: {
		/*
		* 1、进入编辑状态
		* 2、保存
		* */
		toggle() {
			this.isEditing = !this.isEditing
			if (this.isDifferentiation) {
				this.save()
			}
		},

		save() {
			// 更新
			// TODO 因为异步，不清楚是否保存成功
			this.tempTips = this.tips
			const realComposeData = this.getCompleteComposeData()
			this.$openAPI.appManagement.compose.applyComposeAppSettings(this.name, YAML.stringify(realComposeData)).then((res) => {
				if (res.status === 200) {
					this.$buefy.toast.open({
						message: escape(res.data.message),
						type: 'is-success',
						position: 'is-top',
						duration: 5000,
					})
				}
			}).catch((e) => {
				console.log('Error in saving tips:', e)
				this.$buefy.toast.open({
					message: escape(e.response.data.data),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
			})
		},
		getCompleteComposeData() {
			/* let lines = this.tips.split('\n');
			let body = [];

			lines.forEach(line => {
				let splitArray = line.split(':');
				let value = splitArray.length > 1 ? splitArray[0] : 'user input';
				let content = splitArray.length > 1 ? splitArray[1] : splitArray[0];
				body.push({value, content: {default: content}});
			}); */

			const result = merge(this.composeData, {
				'x-casaos': {
					tips: {
						custom: this.tips,
					},
				},
			})
			return result
		},
	},
}
</script>

<style lang="scss" scoped>
.tips-modal {
	.tips {
		display: block;
		width: 100%;
		// Bulma's .content would otherwise push the card's foot 1.5rem down.
		margin: 0;

		overflow: auto;
		max-height: 20.25rem;
		min-height: 5.25rem;

		font-size: 14px;
		line-height: 20px;
	}

	textarea.tips {
		border: 1px solid var(--casa-accent);
		border-radius: 0.625rem;
		padding: 0.75rem 1rem;
		background: transparent;
		color: inherit;
		outline: none;
		resize: vertical;
		min-height: 8rem;

		font-family: var(--casa-font);
		font-style: normal;
		font-weight: 400;
		font-feature-settings: 'pnum' on, 'lnum' on;
	}
}
</style>
