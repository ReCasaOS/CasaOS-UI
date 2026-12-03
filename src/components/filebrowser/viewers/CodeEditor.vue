<template>
	<div class="overlay">
		<header class="modal-card-head">
			<div class="is-flex-grow-1 is-flex ">
				<!-- Title Start -->
				<h3 class="title is-5 one-line mr-4">{{ $t('Code Editor') }}</h3>
				<!-- Title End -->
			</div>
			<div class="is-flex is-align-items-center">
				<!-- Save File Button Start -->
				<b-button :label="$t('Save')" class="mr-3" icon-left="content-save" rounded size="is-small" type="is-dark"
					@click="saveFile(false)" />
				<!-- Save File Button Start -->

				<!-- Download File Button Start -->
				<b-button :label="$t('Download')" class="mr-2" icon-left="download" rounded size="is-small"
					type="is-primary" @click="download" />
				<!-- Download File Button End -->

				<!-- Close Button Start -->
				<div class="close-button" @click="close">
					<b-icon icon="close-outline" pack="casa"></b-icon>
				</div>
				<!-- Close File Button End -->

			</div>
		</header>

		<!-- Editor Breadcrumb Start -->
		<div class="file-path-bread">
			<b-breadcrumb size="is-small">
				<b-breadcrumb-item v-for="(item, index) in pathArray" :key="`f-${index}`" active>{{ item }}
				</b-breadcrumb-item>
			</b-breadcrumb>
		</div>
		<!-- Editor Breadcrumb End -->

		<!-- Editor Start -->
		<div class="is-flex is-justify-content-center is-align-items-center is-flex-grow-1 v-container pb-5">
			<codemirror ref="cmEditor" :value="code" :options="cmOptions" @input="onCmCodeChange" @ready="onCmReady" />
		</div>
		<!-- Editor End -->
	</div>
</template>

<script>
// Lint libs
import { CSSLint } from 'csslint'
// js-yaml 5 is ESM-only with no default export; the CodeMirror lint addon reads
// `window.jsyaml.loadAll`, which the namespace object provides.
import * as jsyaml from 'js-yaml'
import { JSHINT } from 'jshint'
import jsonlint from 'jsonlint-mod'

import escape from 'lodash/escape'
import mime from 'mime'

import codemirror from '@/components/basicComponents/CodeMirror.vue'
import { mixin } from '@/mixins/mixin'

window.CSSLint = CSSLint
window.JSHINT = JSHINT
window.jsonlint = jsonlint
window.jsyaml = jsyaml

export default {
	components: {
		Codemirror: codemirror,
	},
	mixins: [mixin],
	props: {
		item: {
			type: Object,
			default: () => {
				return {
					path: '',
					name: '',
				}
			},
		},
	},
	data() {
		return {
			code: '',
			isChange: false,
			cmOptions: {
				tabSize: 4,
				styleActiveLine: true,
				lineNumbers: true,
				styleSelectedText: false,
				line: true,
				lint: true,
				foldGutter: true,
				gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter', 'CodeMirror-lint-markers'],
				highlightSelectionMatches: { showToken: /\w/, annotateScrollbar: true },
				mode: 'text/javascript',
				// hint.js options
				hintOptions: {
					completeSingle: false,
				},
				keyMap: 'sublime',
				matchBrackets: true,
				showCursorWhenSelecting: true,
				theme: 'monokai',
				extraKeys: {
					'Ctrl': 'autocomplete',
					'Ctrl-S': () => {
						this.saveFile()
					},
					'Cmd-S': () => {
						this.saveFile()
					},
				},
				scrollbarStyle: 'overlay',

			},
		}
	},

	computed: {
		codemirror() {
			return this.$refs.cmEditor.codemirror
		},
		pathArray() {
			return this.item.path.substr(1).split('/')
		},
	},
	mounted() {
		this.readFile()
	},

	methods: {
		// The editor wrapper takes `value` and emits `input`: a v-model here would pass `modelValue`,
		// which it ignores, and every file would open empty.
		onCmCodeChange(text) {
			this.code = text
			this.isChange = true
		},
		onCmReady() {
			this.isChange = false
		},
		readFile() {
			const ext = this.getFileExt(this.item)
			let mode = mime.getType(ext) ?? 'text/javascript'
			if (ext.toLowerCase() == 'makefile') {
				mode = 'text/x-cmake'
			} else if (ext.toLowerCase() == 'py') {
				mode = 'text/x-python'
			} else if (ext.toLowerCase() == 'go') {
				mode = 'text/x-go'
			} else if (ext.toLowerCase() == 'vue') {
				mode = 'text/x-vue'
			} else if (ext.toLowerCase() === 'env' || /^\.env(?:\.|$)/i.test(this.item.name)) {
				// .env, .env.local, app.env: KEY=value lines, which read best as shell
				mode = 'text/x-sh'
			}
			this.codemirror.setOption('mode', mode)
			this.$api.file.download(this.item.path).then((res) => {
				this.code = typeof res.data === 'object'
					? JSON.stringify(res.data, null, 2)
					: String(res.data)
				this.$nextTick(() => {
					this.isChange = false
				})
			})
		},
		saveFile(leave = false) {
			const content = this.codemirror.getValue()
			this.$api.file.update(this.item.path, content).then((res) => {
				if (res.data.success == 200) {
					// this.readFile();
					this.isChange = false
					this.$buefy.toast.open({
						message: this.$t('Saved'),
						type: 'is-success',
					})
					if (leave) {
						this.$emit('close')
					}
				} else {
					this.$buefy.toast.open({
						message: escape(res.data.message),
						type: 'is-danger',
					})
				}
			})
		},
		download() {
			this.downloadFile(this.item)
		},
		close() {
			if (this.isChange) {
				this.$buefy.dialog.confirm({
					title: this.$t('Want to save?'),
					message: this.$t('Your changes will be lost if you don’t save them.'),

					hasIcon: true,
					canCancel: ['button'],
					confirmText: this.$t('Save'),
					cancelText: this.$t('Don’t Save'),
					onConfirm: () => {
						this.saveFile(true)
					},
					onCancel: () => {
						this.$emit('close')
					},
				})
			} else {
				this.$emit('close')
			}
		},
	},

}
</script>

<style></style>
