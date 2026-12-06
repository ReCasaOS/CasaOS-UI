<template>
	<button type="button" class="folder-size one-line is-size-7" :class="{ 'is-measured': size !== undefined }"
		:disabled="measuring" :title="$t(title)" @click.stop="measure" @mousedown.stop>
		{{ label }}
	</button>
</template>

<script>
import { renderSize } from '@/mixins/file_utils'

// shortcut: sizes are kept for the page's life and a click measures again; a module cache, not the store, until a second view needs them
const measuredSizes = new Map()

// The size of a folder and everything in it, measured on demand (CasaOS#252): a walk of /DATA can take minutes and wakes sleeping disks,
// so nothing is measured until the folder's size is asked for.
export default {
	name: 'folder-size',
	props: {
		path: {
			type: String,
			required: true,
		},
	},
	data() {
		return {
			size: measuredSizes.get(this.path),
			measuring: false,
			failed: false,
		}
	},
	computed: {
		label() {
			if (this.measuring)
				return this.$t('Calculating…')
			if (this.failed)
				return this.$t('Failed')
			return this.size === undefined ? this.$t('Calculate') : renderSize(this.size)
		},
		title() {
			if (this.failed)
				return 'The size could not be calculated. Click to try again.'
			return this.size === undefined ? 'Calculate the size of this folder and everything in it' : 'Calculate again'
		},
	},
	watch: {
		// the row shows another folder: its own size, if it was measured
		path(path) {
			this.size = measuredSizes.get(path)
			this.failed = false
		},
	},
	methods: {
		async measure() {
			if (this.measuring)
				return
			const path = this.path
			this.measuring = true
			this.failed = false
			try {
				const res = await this.$api.folder.getFolderSize(path)
				const size = Number(res?.data?.data)
				if (!Number.isFinite(size) || size < 0)
					throw new Error('not a size')
				measuredSizes.set(path, size)
				if (path === this.path)
					this.size = size
			} catch {
				if (path === this.path)
					this.failed = true
			} finally {
				this.measuring = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.folder-size {
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	font: inherit;
	cursor: pointer;
	text-decoration: underline dotted;

	&.is-measured {
		text-decoration: none;
	}

	&:disabled {
		cursor: progress;
	}
}
</style>
