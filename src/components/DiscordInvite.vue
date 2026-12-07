<!-- An invitation to the Discord server, on top of the dashboard. The home view shows it until the account closes it. -->
<template>
	<div class="discord-invite has-text-grey-100">
		<b-icon icon="forum" />
		<span class="discord-invite-text">{{ $t('A question, an idea? Come say hi on Discord.') }}</span>
		<!-- joining answers the invitation too -->
		<b-button href="https://discord.gg/DfPBChsQJs" rel="noopener noreferrer" rounded size="is-small" tag="a" target="_blank" type="is-primary" @click="$emit('close')">
			{{ $t('Join the Discord') }}
		</b-button>
		<button :aria-label="$t('Close')" class="discord-invite-close" type="button" @click="$emit('close')">
			<b-icon icon="close" size="is-small" />
		</button>
	</div>
</template>

<script>
export default {
	name: 'DiscordInvite',
	emits: ['close'],
}
</script>

<style lang="scss" scoped>
.discord-invite {
	display: flex;
	align-items: center;
	gap: 0.75rem;
	margin: 0 0.5rem 1rem;
	padding: 0.6rem 0.75rem 0.6rem 1rem;
	border-radius: 0.75rem;
	background: rgba(24, 24, 24, 0.6);
	backdrop-filter: blur(1rem);

	.discord-invite-text {
		flex: 1;
	}

	.discord-invite-close {
		display: flex;
		padding: 0.25rem;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: inherit;
		cursor: pointer;

		&:hover,
		&:focus-visible {
			background: rgba(255, 255, 255, 0.15);
		}
	}
}
</style>
