<template>
	<div class="modal-card os-support-modal touch-targets">
		<!-- every value below is a text node: the names come from the machine and from the core, never HTML -->
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="monitor" /></span>
			<div class="_text">
				<!-- takes the focus when the window opens, to be read; nobody types into it -->
				<h3 ref="title" class="title is-header os-title" tabindex="-1">
					{{ $t('Operating system') }}
				</h3>
				<p class="is-size-7 _has-text-gray">
					<span class="os-name">{{ name }}</span><template v-if="os.arch"> · <span class="os-arch">{{ os.arch }}</span></template>
				</p>
			</div>
		</header>

		<section class="modal-card-body">
			<b-message v-if="statusText"
				:type="{ security_ended: 'is-danger', ending_soon: 'is-warning' }[os.support.state] || 'is-success'"
				class="os-status"
				size="is-small">
				{{ statusText }}
			</b-message>

			<p v-if="extendedText" class="os-extended _has-text-gray mb-3">
				{{ extendedText }}
			</p>

			<!-- the release that comes next, and what an upgrade asks of the owner -->
			<section v-if="nextName" class="settings-card has-anatomy">
				<div class="_head">
					<div class="_text">
						<p class="os-next _name">
							{{ $t('{name} is the next release.', { name: nextName }) }}
						</p>
						<!-- true while nothing below can do it: not said above a section that can -->
						<p v-if="!runUsable" class="os-cannot">
							{{ $t('ReCasaOS cannot upgrade the operating system for you yet.') }}
						</p>
						<p class="os-snapshot _hint">
							{{ $t('There is no automatic way back from an upgrade: a snapshot of the machine is what lets you go back, and console access is for when the machine does not start. Take a snapshot before any upgrade.') }}
						</p>
					</div>
					<p v-if="link" class="os-link">
						<a :href="link.href" rel="noopener noreferrer" target="_blank">{{ $t(link.label) }}</a>
					</p>
				</div>
			</section>

			<!-- the guide of the upgrade: the report, the plan and the run are its steps. Outside the block above, because the run that ended still has to be read and closed after the upgrade, when the next release is another one -->
			<os-upgrade-wizard :can-check="canCheck" :locale="locale" @usable="runUsable = $event" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import { canCheckReadiness } from './osReadiness'
import { extendedSentence, releaseLink, releaseName, supportSentence } from './osSupport'
import OsUpgradeWizard from './OsUpgradeWizard.vue'

export default {
	name: 'OsSupportModal',
	components: { OsUpgradeWizard },
	props: {
		// GET /v1/sys/os, as the top bar read it.
		os: {
			type: Object,
			required: true,
		},
	},
	emits: ['close'],
	data() {
		return {
			// whether the guide of the upgrade has read the state and offers something to do
			runUsable: false,
		}
	},
	computed: {
		name() {
			return releaseName(this.os)
		},
		// The date is written in the language of the sentence: a language without this
		// window's texts falls back to English, and so does its date. The title is the
		// key asked, because $te reads a key with a full stop as a path.
		locale() {
			return this.$te('Operating system', this.$i18n.locale) ? this.$i18n.locale : 'en_us'
		},
		statusText() {
			const sentence = supportSentence(this.os.support, this.locale, this.os.id)
			return sentence && this.$t(sentence.key, { name: this.name, date: sentence.date })
		},
		// The later programme, named and dated, with no word on its price or on whose it is.
		extendedText() {
			const sentence = extendedSentence(this.os.support?.extended, this.locale)
			return sentence && this.$t(sentence.key, { name: this.os.support.extended.name, date: sentence.date })
		},
		nextName() {
			return releaseName(this.os.next)
		},
		link() {
			return releaseLink(this.os.next)
		},
		canCheck() {
			return canCheckReadiness(this.os)
		},
	},
	// The window opens with the reader on its heading. Buefy's own autoFocus is off
	// where the window is opened: it would move the focus to the window's frame.
	mounted() {
		this.$nextTick(() => this.$refs.title?.focus?.({ preventScroll: true }))
	},
}
</script>

<style lang="scss" scoped>
.os-title:focus {
	outline: none;
}

// the names come from the machine and the core: a long one wraps instead of leaving the window
.os-support-modal .modal-card-body {
	font-size: 0.875rem;
	overflow-wrap: anywhere;
}

.os-support-modal .os-status {
	font-size: 0.875rem;
}

// The link blue is 4.3:1 on the light card: the text colour, underlined, reads at AA in both themes.
.os-support-modal .os-link a {
	color: var(--casa-text);
	text-decoration: underline;
}
</style>
