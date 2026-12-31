<template>
	<div class="li">
		<div v-if="item.visible" :class="{ 'active': isActived, 'is-unavailable': item.unavailable }"
			:title="item.unavailable ? $t('Not available: it may have been moved or deleted') : (item.hint || null)"
			class="is-flex list-item new-list-item" @click="open(item.path)">
			<div class="cover mr-2 is-flex-shrink-0 is-relative is-flex is-align-items-center">
				<template v-if="item.icon !== 'danger'">
					<b-icon v-if="isIconFont" :class="iconColor" :icon="item.icon" :pack="item.pack"
						custom-size="casa-24px"></b-icon>
					<div v-else class="img-container">
						<b-image :src="item.icon" class="is-24x24"></b-image>
					</div>
				</template>
				<b-icon v-else class="warn" custom-size="casa-16px" icon="danger" pack="casa"></b-icon>
				<div v-if="isShare" class="overlay-layer">
					<b-icon :pack="item.pack" class="casa-color-green casa-shape-rounded casa-shape-12px"
						custom-size="casa-10px" icon="share"></b-icon>
				</div>
			</div>
			<div class="is-flex-grow-1 name-column">
				<div class="one-line">{{ item.name }}</div>
				<!-- a drive's room (CasaOS#184): the bar fills with what is used, the words on hover -->
				<div v-if="usage" :aria-label="usage.text" :title="usage.text" class="usage-bar" data-usage-bar role="img">
					<span :class="{ 'is-full': usage.percent >= 90 }" :style="{ width: `${usage.percent}%` }"></span>
				</div>
			</div>
			<div v-if="editLabel" :aria-label="editLabel" :title="editLabel" class="edit-button is-flex-shrink-0 is-flex mr-1" data-edit
				role="button" tabindex="0" @click.stop="$emit('edit', item)" @keydown.enter.stop="$emit('edit', item)">
				<b-icon class="casa-color-gray" custom-size="mdi-16px" icon="pencil-outline"></b-icon>
			</div>
			<div v-if="iconName != ''" :aria-label="iconLabel || null" :role="iconLabel ? 'button' : null"
				:tabindex="iconLabel ? 0 : null" :title="iconLabel || null" class=" is-flex-shrink-0 is-flex"
				@click.stop="rightIconClick" @keydown.enter.stop="rightIconClick">
				<b-icon :icon="iconName" :pack="item.pack" class="casa-color-gray" custom-size="casa-16px"></b-icon>
			</div>
		</div>
	</div>
</template>

<script>
import { renderSize } from '@/mixins/file_utils'
import { parentOf } from './starred.js'

export default {
	inject: ['filePanel'],
	components: {},
	props: {
		item: {
			type: Object,
			default: null,
		},
		iconColor: {
			type: String,
			default: '',
		},
		iconType: {
			type: String,
			default: 'font',
		},
		iconName: {
			type: String,
			default: '',
		},
		// names the right icon for screen readers and makes it a keyboard button
		iconLabel: {
			type: String,
			default: '',
		},
		// with it the row has a pencil, which emits `edit`
		editLabel: {
			type: String,
			default: '',
		},
		isShare: {
			type: Boolean,
			default: false,
		},
		isShow: {
			type: Boolean,
			default: true,
		},
		isActive: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {}
	},
	computed: {
		// item.usage is { free, size } in bytes, for a drive; nothing for a folder or a remote
		usage() {
			const { free, size } = this.item?.usage || {}
			if (!(size > 0) || !(free >= 0) || free > size) {
				return null
			}
			return {
				percent: Math.round(((size - free) / size) * 100),
				text: this.$t('{free} free of {total}', { free: renderSize(free), total: renderSize(size) }),
			}
		},
		isActived() {
			if (!this.isActive) {
				return false
			}
			if (this.item.path == this.$store.state.currentPath) {
				return true
			} else if (this.item.path != this.$store.state.currentPath && this.item.path != '/' && this.item.path != this.filePanel.rootPath) {
				if (this.$store.state.currentPath.includes(`${this.item.path}/`)) {
					return true
				} else {
					return false
				}
			} else {
				return false
			}
		},
		isIconFont() {
			return this.iconType == 'font'
		},
	},

	methods: {
		open() {
			if (this.item.unavailable) {
				return
			}
			// a starred file: its folder is listed and the file opens as from the list
			if (this.item.type === 'file') {
				this.filePanel.getFileList(parentOf(this.item.path))
				this.filePanel.showDetailModal(this.item.entry)
				return
			}
			this.filePanel.getFileList(this.item.path)
		},

		rightIconClick() {
			this.$emit('rightIconClick', this.item)
		},
	},
}
</script>

<style lang="scss" scoped>
.name-column {
	min-width: 0;
}

.usage-bar {
	height: 3px;
	margin-top: 2px;
	border-radius: 2px;
	background: rgba(127, 127, 127, 0.25);
	overflow: hidden;

	span {
		display: block;
		height: 100%;
		background: hsl(207, 61%, 53%);

		&.is-full {
			background: hsl(348, 86%, 61%);
		}
	}
}

// in the way of nothing until the row is pointed at; always there where nothing hovers
@media (hover: hover) {
	.list-item:not(:hover, :focus-within) .edit-button {
		opacity: 0;
	}
}

.is-unavailable {
	opacity: 0.5;
	cursor: default;
}

.overlay-layer {
	position: absolute;
	width: 100%;
	height: 100%;
	left: 0;
	top: 0;

	.icon {
		position: absolute;
		right: -0.15rem;
		bottom: -0.1rem;
	}

}

.img-container {
	width: 24px;
	height: 24px;
}
</style>
