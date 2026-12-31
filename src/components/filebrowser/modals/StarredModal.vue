<template>
	<form class="modal-card starred-modal" @submit.prevent="save">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="pencil-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Name and icon') }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<section class="settings-card">
				<b-field :label="$t('Name')" :message="$t('Name in the sidebar. The file or folder keeps its own.')" label-for="starred-name">
					<b-input id="starred-name" ref="name" v-model="name" :compat-fallthrough="false" maxlength="60" :has-counter="false" required />
				</b-field>
				<div :aria-label="$t('Icon')" class="icons" role="radiogroup">
					<label v-for="choice in icons" :key="choice" :class="{ 'is-picked': choice === icon }" class="icon-choice">
						<input v-model="icon" :aria-label="choice.replace(/-/g, ' ')" :value="choice" name="starred-icon" type="radio">
						<b-icon :icon="choice" class="casa-color-blue" custom-size="casa-24px" pack="casa" />
					</label>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<b-button :disabled="!name.trim()" :label="$t('Save')" native-type="submit" rounded type="is-primary" />
		</footer>
	</form>
</template>

<script>
// of the dashboard's own icon font
const ICONS = ['folder', 'files', 'downloads', 'gallery', 'media', 'data', 'hdd-local', 'hdd-usb', 'cloud', 'network', 'internet', 'laptop', 'phone', 'backup', 'protection', 'terminal', 'docker', 'news', 'time', 'thunderbolt'].map(name => `${name}-outline`)

export default {
	name: 'StarredModal',
	props: {
		// as the sidebar shows it: { name, icon, ... }
		item: { type: Object, required: true },
	},
	emits: ['close', 'save'],
	data() {
		return {
			name: this.item.name,
			icon: this.item.icon,
		}
	},
	computed: {
		// one picked elsewhere (the pin-sidepanel mod) stays on offer, when it is of this font
		icons() {
			const own = this.item.icon
			return ICONS.includes(own) || !/^[a-z0-9-]+$/.test(own || '') ? ICONS : [own, ...ICONS]
		},
	},
	mounted() {
		this.$nextTick(() => this.$refs.name?.getElement()?.select())
	},
	methods: {
		save() {
			const name = this.name.trim()
			if (name) {
				this.$emit('save', { name, icon: this.icon })
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.starred-modal {
	max-width: 30rem;
}

.icons {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem;
	margin-top: 0.75rem;
}

.icon-choice {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 2.75rem;
	height: 2.75rem;
	border: 1px solid transparent;
	border-radius: 8px;
	cursor: pointer;

	input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	&:hover {
		background: var(--casa-hover-sunken);
	}

	&.is-picked {
		border-color: currentColor;
		background: var(--casa-selected);
	}

	&:focus-within {
		outline: 2px solid var(--casa-text-link, #1f7ae0);
	}
}
</style>
