// what a chip's ModuleCard read, handed up for the "+N" list (that list reads nothing itself)
export default {
	name: 'CardSeen',
	props: { card: { type: Object, default: null } },
	emits: ['seen'],
	watch: {
		card: {
			immediate: true,
			handler(card) {
				this.$emit('seen', card)
			},
		},
	},
	render: () => null,
}
