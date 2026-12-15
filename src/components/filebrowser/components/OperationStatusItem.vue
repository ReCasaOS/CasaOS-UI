<!--
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-06-01 20:06:46
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-06-02 20:29:48
 * @FilePath: \CasaOS-UI\src\components\filebrowser\components\OperationStatusItem.vue
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
-->
<template>
	<div v-if="failed || leftOut" class="operation-status-item is-flex is-align-items-center" data-task-failed>
		<div class="task-info is-flex-grow-1">
			<h4 class="title task-type is-size-7 mb-1 one-line has-text-weight-normal">{{ $t(opType) }}:
				{{ data.to }}</h4>
			<p :class="failed ? 'has-text-danger' : 'has-text-warning-on-scheme'" class="is-size-7 mb-1" role="alert">
				{{ failed ? failureText : skippedText }}
			</p>
		</div>
		<button :aria-label="$t('Close')" class="delete is-small ml-2" type="button" @click="$emit('dismiss', data.id)"></button>
	</div>
	<div v-else-if="!data.finished" class="operation-status-item">
		<div class="task-info">
			<h4 class="title task-type is-size-7 mb-1 one-line has-text-weight-normal">{{ $t(opType) }}:
				{{ data.processing_path }}</h4>
			<!-- no total to measure against: a bar that moves without a percent -->
			<b-progress v-if="hasTotal" :value="Math.floor(progress * 100)" class="mb-1" format="percent" show-value
				size="is-small" type="is-primary"></b-progress>
			<b-progress v-else class="mb-1" size="is-small" type="is-primary"></b-progress>
			<p class="is-size-7 has-text-grey mb-1" data-progress-details>{{ details }}</p>
		</div>
	</div>
</template>

<script>
import capitalize from 'lodash/capitalize'
import { renderSize } from '@/mixins/file_utils'
import { failureMessages, nextRate, remainingSeconds, shortDuration, skippedMessage } from './operationProgress'

export default {
	name: 'operation-status-item',
	props: {
		data: {
			type: Object,
			default: () => {
				return {
					finished: false,
					processed_size: 257713736,
					processing_path: '/DATA/Barry.S01.E01.720p.HMAX.WEB-DL.H264.DD5.1-HHHHH.mkv',
					status: 'PROCESSING',
					total_size: 657713736,
					id: '4f0477cf-d22a-4f59-81db-075d2fbbe870',
					to: '/DATA/New Folder',
					type: 'copy',
				}
			},
		},
	},
	emits: ['dismiss'],

	data() {
		return {
			sample: null,
			rate: null,
		}
	},

	computed: {
		failed() {
			return this.data.status === 'FAILED'
		},
		// a finished extraction that left entries out (CasaOS#335)
		leftOut() {
			return this.data.finished && this.data.skipped > 0
		},
		skippedText() {
			return skippedMessage(this.data.skipped, this.$t)
		},
		failureText() {
			return this.$t(failureMessages[this.data.error] || 'The operation failed.')
		},
		hasTotal() {
			return this.data.total_size > 0
		},
		progress() {
			return this.data.processed_size / this.data.total_size
		},
		opType() {
			return capitalize(this.data.type)
		},
		details() {
			const parts = []
			if (this.hasTotal)
				parts.push(this.$t('{done} of {total}', { done: renderSize(this.data.processed_size || 0), total: renderSize(this.data.total_size) }))
			else if (this.data.processed_size > 0)
				parts.push(renderSize(this.data.processed_size))
			// a core older than CasaOS#335 sends no count
			if (this.data.items_total > 0)
				parts.push(this.$t('{done} of {total} items', { done: this.data.items_done || 0, total: this.data.items_total }))
			const left = remainingSeconds(this.rate, this.data.processed_size, this.data.total_size)
			if (left != null)
				parts.push(this.$t('{time} left', { time: shortDuration(left, this.$t) }))
			return parts.join(' · ')
		},
	},

	watch: {
		'data.processed_size': {
			immediate: true,
			handler(processed) {
				const cur = { processed: processed || 0, at: Date.now() }
				this.rate = nextRate(this.rate, this.sample, cur)
				this.sample = cur
			},
		},
	},
}
</script>

<style>
</style>
