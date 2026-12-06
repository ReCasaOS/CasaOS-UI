<template>
	<div class="recovery-codes-list">
		<pre class="secret mb-3">{{ codes.join('\n') }}</pre>
		<div class="is-flex">
			<b-button :label="$t('Copy')" class="mr-2" rounded @click="copyText" />
			<b-button :label="$t('Download')" class="mr-2" rounded @click="download" />
			<b-button :label="$t('I have saved these codes')" expanded rounded type="is-dark" @click.stop="$emit('done')" />
		</div>
	</div>
</template>

<script>
import copy from 'clipboard-copy'

export default {
	name: 'RecoveryCodesList',
	props: {
		codes: { type: Array, default: () => [] },
	},
	emits: ['done'],
	methods: {
		copyText() {
			copy(this.codes.join('\n'))
			this.$buefy.toast.open({
				message: this.$t('Copied to clipboard'),
				type: 'is-success',
			})
		},
		download() {
			const url = URL.createObjectURL(new Blob([`${this.codes.join('\n')}\n`], { type: 'text/plain' }))
			const a = document.createElement('a')
			a.href = url
			a.download = 'recovery-codes.txt'
			// as FileSaver.js does: Safari and some Firefox drop a download whose anchor is not in the page, or whose file goes at once
			// the click stops here: from the body it would be a click outside the Account dropdown, which closes it
			a.addEventListener('click', e => e.stopPropagation())
			document.body.appendChild(a)
			a.click()
			a.remove()
			setTimeout(() => URL.revokeObjectURL(url), 1000)
		},
	},
}
</script>

<style lang="scss" scoped>
.recovery-codes-list {
	white-space: normal;
}

.secret {
	user-select: all;
	white-space: pre-wrap;
	word-break: break-all;
}
</style>
