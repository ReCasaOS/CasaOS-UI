<!--
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-05-30 20:15:05
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-07-14 12:13:15
 * @FilePath: \CasaOS-UI\src\components\filebrowser\components\OperationStatusBar.vue
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
-->
<template>
	<div v-if="isShow" class="mr-2 operation-status-bar">
		<b-tooltip :auto-close="['outside']" :triggers="['click']" content-class="tasks-popover"
			position="is-bottom" type="is-white">
			<template #content>
				<div class="is-flex is-align-items-center">
					<div class=" is-flex-grow-1">
						<p class="card-header-title mb-0">{{ $t('Current Tasks') }}</p>
					</div>
					<div class=" is-flex-shrink-0 mr-2">
						<b-button :label="$t('cancel-all')" :loading="isLoading" class="mr-2" rounded size="is-small"
							type="is-primary is-light" @click="cancel" />
					</div>
				</div>

				<div class="tasks-popover-list">
					<operation-status-item v-for="task in failedList" :key="task.id" :data="task" @dismiss="dismiss"></operation-status-item>
					<operation-status-item v-for="task in taskList" :key="task.id" :data="task"></operation-status-item>
				</div>
			</template>
			<b-button v-if="taskList.length" rounded size="is-small" type="is-primary is-light">
				<b-icon custom-class="mdi-spin" custom-size=" mdi-18px" icon="autorenew"></b-icon>
			</b-button>
			<b-button v-else :aria-label="$t('A file task failed')" rounded size="is-small" type="is-danger is-light">
				<b-icon custom-size=" mdi-18px" icon="alert-circle-outline"></b-icon>
			</b-button>
		</b-tooltip>
	</div>
</template>

<script>
import { reactive } from 'vue'
import OperationStatusItem from './OperationStatusItem.vue'

// a failed task is sent once, then the core forgets it: kept here until closed, across the
// file views (the bar is made again when the Trash is opened and left)
export const kept = reactive({ failed: [] })

export default {
	name: 'operation-status-bar',
	components: {
		OperationStatusItem,
	},
	data() {
		return {
			taskList: [],
			isLoading: false,
		}
	},
	computed: {
		failedList() {
			return kept.failed
		},
		isShow() {
			return this.taskList.length > 0 || this.failedList.length > 0
		},
	},
	methods: {
		dismiss(id) {
			kept.failed = kept.failed.filter(task => task.id !== id)
		},
		cancel() {
			this.isLoading = true
			this.$api.batch.deleteTask(0).then((res) => {
				if (res.data.success == 200) {
					this.isLoading = false
				}
			})
		},
	},
	sockets: {
		'casaos:file:operate': function (res) {
			const file_operate = JSON.parse(res.Properties.file_operate)
			const taskList = file_operate.data
			this.taskList = taskList.filter((task) => {
				return !task.finished
			})
			// an extraction that left entries out is told as well (CasaOS#335)
			const failed = taskList.filter(task => (task.status === 'FAILED' || (task.finished && task.skipped > 0)) && !this.failedList.some(known => known.id === task.id))
			kept.failed = kept.failed.concat(failed)
		},
	},
}
</script>

<style>
.tasks-popover-list {
	max-height: 60vh;
	overflow-y: auto;
}
</style>
