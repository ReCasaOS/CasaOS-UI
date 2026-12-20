<template>
	<div class="modal-card security-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Security') }} · {{ app }}
			</h3>
		</header>

		<section class="modal-card-body">
			<template v-if="error">
				<b-message class="mb-3" data-error size="is-small" type="is-danger">
					{{ $t('The vulnerability scans cannot be read for now.') }}
				</b-message>
				<!-- a scan that could not be asked for, or followed, is asked again from here -->
				<b-button :disabled="scanning" :loading="scanning" data-action="scan" rounded size="is-small" @click="scan">
					{{ $t('Scan now') }}
				</b-button>
			</template>

			<p v-else-if="!detail">
				{{ $t('Loading…') }}
			</p>

			<template v-else>
				<!-- what to do, how much, how fresh: the one card the window is for -->
				<section :class="{ 'is-flagged': verdict.tone === 'is-bad' }" class="settings-card has-anatomy security-modal__verdict">
					<div class="_head">
						<span :class="verdict.tone" aria-hidden="true" class="_tile"><b-icon :icon="verdict.icon" /></span>
						<div class="_text">
							<p class="_name" data-verdict>
								{{ $t(verdict.name) }}
							</p>
							<p class="_hint" data-advice>
								{{ $t(verdict.hint, verdict.params || {}) }}
							</p>
							<p v-if="checked && tally.fixed > 0 && untold" class="_hint" data-untold>
								{{ $t('The box could not tell for {count} of them.', { count: untold }) }}
							</p>
							<p v-if="checked && added" class="_hint has-text-danger" data-added>
								{{ $t(added === 1 ? 'It brings {count} new critical vulnerability.' : 'It brings {count} new critical vulnerabilities.', { count: added }) }}
							</p>
							<p v-if="checkError" class="_hint has-text-danger" data-check-error>
								{{ $t(checkError.text, checkError.params || {}) }}
							</p>
							<!-- the update goes through the app's card, which a filter of the grid or the hidden apps may keep off the screen -->
							<p v-if="found && !updatable && updateKnown === 'yes'" class="_hint" data-no-card>
								{{ $t('The card of this app is not on screen: show every app, the hidden ones too, to update it from here.') }}
							</p>
						</div>
						<span v-for="chip in chips" :key="chip.text" :class="chip.tone" class="_chip">{{ chip.text }}</span>
						<b-button v-if="canCheck" :disabled="checking" :loading="checking" :type="checked ? '' : 'is-primary'" data-action="check-update" rounded @click="checkUpdate">
							{{ $t(checked ? 'Check again' : 'Check the update') }}
						</b-button>
						<!-- the box compares the images of an update before it takes it, which would wait behind this check -->
						<b-button v-if="canAct" :disabled="checking" :type="canCheck && !helps ? '' : 'is-primary'" data-action="update" rounded @click="update">
							{{ $t('Update') }}
						</b-button>
					</div>
					<div class="_foot">
						<div class="security-modal__fresh">
							<p class="is-size-7 has-text-full-03" data-dates>
								<template v-if="scannedAt">
									{{ $t('Last scan: {date}', { date: new Date(scannedAt).toLocaleString() }) }}
								</template>
								<template v-if="status && status.db_updated_at">
									· {{ $t('Vulnerability database of {date}', { date: new Date(status.db_updated_at).toLocaleDateString() }) }}
								</template>
								<template v-if="checked && check.finished_at">
									· {{ $t('Update checked: {date}', { date: new Date(check.finished_at).toLocaleString() }) }}
								</template>
							</p>
							<p v-if="status && status.last_error" class="is-size-7 has-text-danger" data-last-error>
								{{ $t('The last scan stopped early: {reason}', { reason: status.last_error }) }}
							</p>
						</div>
						<b-button :disabled="scanning" :loading="scanning" data-action="scan" rounded size="is-small" @click="scan">
							{{ $t('Scan now') }}
						</b-button>
					</div>
				</section>

				<template v-for="image in images" :key="image.image_id">
					<!-- what a person knows the image by, when the module says it: its services, and the image as their
						containers name it; one line per name when the app has several for it. The digest is what the scan is
						of: it stays, cut short. -->
					<p :class="{ 'is-many': image.names.length > 1 }" class="is-size-7 security-modal__image">
						<span v-for="(name, at) in image.names" :key="at" :title="name.whole" class="security-modal__named" data-image-name>{{ name.text }}</span>
						<span :title="image.image_id" class="has-text-full-03 security-modal__mono" data-image-id>{{ image.short }}</span>
					</p>
					<!-- the head card already says it of an app's only image -->
					<p v-if="image.note && !(images.length === 1 && image.note === verdict.hint)" class="is-size-7 mb-2" data-note>
						{{ $t(image.note) }}
					</p>

					<!-- everything in a line comes from the box's scan: text only, never markup -->
					<fold-card v-for="group in image.groups" :key="group.key" :icon="group.icon" :name="$t(group.name)" :open="isOpen(image, group)"
						:summary="group.summary" :tone="group.tone" bare @update:open="folds[`${image.image_id} ${group.key}`] = $event">
						<div v-for="line in group.lines" :key="line.key" class="security-modal__line" data-finding>
							<span :class="line.severity === 'CRITICAL' ? 'is-bad' : 'is-warn'" class="_chip">{{ $t(line.severity === 'CRITICAL' ? 'Critical' : 'High (severity)') }}</span>
							<div class="security-modal__what">
								<!-- a vulnerability the scan gives no title is named by its id, said once -->
								<p class="security-modal__title">
									<template v-if="line.title">
										{{ line.title }}
									</template>
									<a v-else-if="isHttps(line.url)" :href="line.url" data-id rel="noopener noreferrer" target="_blank">{{ line.id }}</a>
									<span v-else data-id>{{ line.id }}</span>
								</p>
								<p class="is-size-7 has-text-full-03">
									<span class="security-modal__mono">{{ line.packages.join(', ') }} {{ line.installed }}</span>
									<template v-if="line.fixed">
										→ {{ $t('fixed in {version}', { version: line.fixed }) }}
									</template>
									<template v-if="line.title">
										·
										<a v-if="isHttps(line.url)" :href="line.url" data-id rel="noopener noreferrer" target="_blank">{{ line.id }}</a>
										<span v-else data-id>{{ line.id }}</span>
									</template>
								</p>
							</div>
							<span v-if="checked && line.after === 'fixed'" class="_chip is-ok" data-after>{{ $t('Fixed by the update') }}</span>
							<span v-else-if="checked && line.after === 'remains'" class="_chip" data-after>{{ $t('Still in the update') }}</span>
							<span v-if="line.exploited" class="_chip is-bad">{{ $t('Exploited') }}</span>
							<span :title="$t('EPSS: the probability that this vulnerability is exploited within 30 days')" class="is-size-7 has-text-full-03 security-modal__risk" data-risk>{{ riskOf(line) }}</span>
						</div>
					</fold-card>
				</template>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<b-button rounded @click="$emit('close')">
				{{ $t('Close') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import scanRun from '@/components/Security/scanRun'
import updates from '@/service/updates'
import { refresh, vulnScan, vulnScanApi } from '@/service/vulnScan'
import { askUpdate, canUpdate, updateAvailable } from './appUpdaters'
import FoldCard from './FoldCard.vue'

const NOTES = {
	'not enough room': 'This image was not scanned: there is not enough room on the disk.',
	'scan failed': 'This image was not scanned: the scan failed.',
}

// how often a check of the update that runs is asked about
const CHECK_POLL_MS = 5000

// EPSS from which an exploitation is called possible, then likely
const POSSIBLE = 0.1
const LIKELY = 0.5

// the second group opens by itself only when it is this short: an image may carry dozens of high ones
const FEW = 6

export default {
	name: 'SecurityModal',

	components: { FoldCard },

	mixins: [scanRun],

	props: {
		// the app's name, which is its compose project
		app: { type: String, required: true },
	},

	emits: ['close'],

	data() {
		return {
			detail: null,
			// the groups folded or opened by hand, by image and group
			folds: {},
			// A card of this app is on screen to do the update, and what it knows of one (true, false, or null when
			// nobody looked): read as the window opens. The grid does not change under it, but for a list that
			// could not be read again: `lost` then keeps the card's last answer.
			updatable: canUpdate(this.app),
			available: updateAvailable(this.app),
			lost: false,
			// what the box knows of what the update would fix (AppManagement's update-check); null when it
			// cannot say (an older box, not the owner): no button then
			check: null,
			checkRefused: null,
			checkTimer: null,
		}
	},

	computed: {
		summary() {
			return vulnScan.apps[this.app] || null
		},
		// the latest scan of this app's images: a scan of this app alone leaves the box's last run as it was
		scannedAt() {
			const dates = (this.detail?.images || []).map(image => image.scanned_at).filter(Boolean).sort()
			return dates.at(-1) || this.status?.last_run || null
		},
		// each image with its lines in two groups: what to fix first, then the others
		images() {
			return this.detail.images.map((image) => {
				const lines = this.linesOf(image).map(line => ({ ...line, after: this.afterUpdate(image, line) }))
				// what makes the module flag an app: the same rule, so that the head card and the first group agree
				const first = lines.filter(this.isFirst)
				const others = lines.filter(line => !first.includes(line))

				return {
					...image,
					short: image.image_id.length > 24 ? `${image.image_id.slice(0, 19)}…` : image.image_id,
					names: this.namesOf(image),
					note: this.noteOf(image),
					lines,
					groups: [
						{ key: 'first', name: 'To fix first', summary: this.$t('critical, or already exploited'), icon: 'shield-alert-outline', tone: 'is-bad', lines: first },
						{ key: 'others', name: 'The others', summary: this.counted(others.length, '{count} high (one)', '{count} high'), icon: 'shield-outline', tone: 'is-warn', lines: others },
					].filter(group => group.lines.length),
				}
			})
		},
		found() {
			return this.images.some(image => image.lines.length)
		},
		// a line to fix first: critical, or already exploited
		first() {
			return this.images.some(image => image.groups.some(group => group.key === 'first'))
		},
		// Whether an update of the app is offered: 'yes', 'no', or 'unknown', which is never said as a no.
		// A card of the app has the grid's answer, fresher than the module's, which keeps the offers five minutes.
		// Without a card the module alone speaks, and it can only say yes: it does not flag an app whose update
		// checks are off, nor any app when it could not read the updates, any more than one with no update.
		updateKnown() {
			if (this.updatable || this.lost) {
				return this.available === null ? 'unknown' : (this.available ? 'yes' : 'no')
			}

			return this.summary?.actionable ? 'yes' : 'unknown'
		},
		// the button: a card of the app is there to do it
		canAct() {
			return this.found && this.updatable && this.updateKnown === 'yes'
		},
		// a check needs no card: it asks the box by the app's name
		canCheck() {
			return this.found && this.updateKnown === 'yes' && this.check !== null
		},
		checking() {
			return this.check?.state === 'running'
		},
		// the new images were looked at; what the window lists may still be in none of them
		checked() {
			return this.check?.state === 'done' && this.updateKnown === 'yes'
		},
		// what the update does to what matters: the lines to fix first, or all of them when none is
		tally() {
			const lines = this.images.flatMap(image => image.lines).filter(line => !this.first || this.isFirst(line))
			const count = after => lines.filter(line => line.after === after).length

			return { total: lines.length, fixed: count('fixed'), remains: count('remains') }
		},
		untold() {
			return this.tally.total - this.tally.fixed - this.tally.remains
		},
		helps() {
			return this.checked && this.tally.fixed > 0 && !this.pairs.some(pair => pair.verdict === 'worse')
		},
		pairs() {
			return Array.isArray(this.check?.images) ? this.check.images : []
		},
		// the critical vulnerabilities the update brings, one found in two images counted once
		added() {
			return new Set(this.pairs.flatMap(pair => pair.added || []).map(finding => finding.id)).size
		},
		checkError() {
			if (this.checkRefused) {
				return this.checkRefused
			}
			return this.check?.state === 'failed' ? { text: 'The update could not be checked: {reason}', params: { reason: this.check.message || '' } } : null
		},
		// what to do about what was found: the one sentence the window is for, under the word that sums it up
		verdict() {
			if (!this.found) {
				const skipped = this.images.filter(image => image.skipped)
				if (skipped.length) {
					return { tone: 'is-plain', icon: 'shield-off-outline', name: skipped.length === this.images.length ? 'This app was not checked' : 'This app was not fully checked', hint: skipped[0].note }
				}

				return { tone: 'is-ok', icon: 'shield-check-outline', name: 'No vulnerability to fix', hint: 'No critical or high vulnerability with a fix was found.' }
			}
			const calm = 'None of these vulnerabilities is critical or already exploited.'
			if (this.updateKnown === 'yes') {
				const tone = this.first ? 'is-bad' : 'is-warn'
				const offered = { tone, icon: 'shield-alert-outline', name: 'An update is offered' }
				if (this.checking) {
					return { ...offered, name: 'Checking the update…', hint: 'The box downloads the new image and compares it. It can take several minutes, and installs nothing.' }
				}
				if (this.checked) {
					return { ...offered, ...this.outcome }
				}
				// a fix published for a package is not a fix in the app's image: only the image tells
				return this.first
					? { ...offered, hint: 'An update of this app is offered. Whether it fixes these vulnerabilities is not known until its image is checked.' }
					: { tone: 'is-warn', icon: 'shield-alert-outline', name: 'An update is offered', hint: 'An update of this app is offered. None of these vulnerabilities is critical or already exploited.' }
			}
			if (this.updateKnown === 'no') {
				return { tone: 'is-warn', icon: 'shield-alert-outline', name: 'Nothing to do for now', hint: 'No update of this app is offered yet. Its publisher has to release an image with the fixes.' }
			}

			// nobody knows whether an update is offered: what was found is said, and where to look
			return this.first
				? { tone: 'is-warn', icon: 'shield-alert-outline', name: 'Vulnerabilities to fix', hint: 'Whether an update of this app is offered is not known here: look in the menu of its card.' }
				: { tone: 'is-warn', icon: 'shield-alert-outline', name: 'Nothing urgent', hint: calm }
		},
		// what the check of the update found, in a word and a sentence
		outcome() {
			const { total, fixed, remains } = this.tally
			if (fixed === 0 && remains < total) {
				return { hint: this.pairs.some(pair => pair.reason === 'not enough room')
					? 'The update could not be compared: there is not enough room on the disk.'
					: 'The box could not tell whether the update fixes these vulnerabilities.' }
			}
			if (fixed === 0) {
				return { tone: 'is-warn', name: 'The update does not fix this', hint: this.first
					? 'The new image still has the vulnerabilities to fix first. Its publisher has to release one with the fixes.'
					: 'The new image still has these vulnerabilities. Its publisher has to release one with the fixes.' }
			}
			return {
				...(this.helps ? { name: 'Update this app' } : {}),
				hint: this.first ? 'The update fixes {fixed} of the {total} vulnerabilities to fix first.' : 'The update fixes {fixed} of these {total} vulnerabilities.',
				params: { fixed, total },
			}
		},
		// how many, by what matters most: the lines of the window, a vulnerability in two packages counted once
		chips() {
			const lines = this.images.flatMap(image => image.lines)
			const exploited = lines.filter(line => line.exploited).length
			const critical = lines.filter(line => line.severity === 'CRITICAL').length
			const high = lines.length - critical

			return [
				exploited && { tone: 'is-bad', text: this.counted(exploited, '{count} exploited (one)', '{count} exploited') },
				critical && { tone: 'is-bad', text: this.counted(critical, '{count} critical (one)', '{count} critical') },
				high && { tone: 'is-warn', text: this.counted(high, '{count} high (one)', '{count} high') },
			].filter(Boolean)
		},
	},

	created() {
		this.load()
		this.loadCheck()
	},

	beforeUnmount() {
		this.gone = true
		clearTimeout(this.checkTimer)
	},

	methods: {
		isFirst(line) {
			return line.exploited || line.severity === 'CRITICAL'
		},

		// What becomes of a line once the app is updated: 'fixed', 'remains', or null when the check does not
		// say. An image several services run is fixed only when each of them gets an image without it.
		afterUpdate(image, line) {
			const pairs = this.pairs.filter(pair => pair.current_id === image.image_id)
			const stays = (this.check?.unchanged_ids || []).includes(image.image_id)
			if (stays || pairs.some(pair => (pair.remaining_ids || []).includes(line.id))) {
				return 'remains'
			}
			return pairs.length && pairs.every(pair => (pair.fixed_ids || []).includes(line.id)) ? 'fixed' : null
		},

		// the last check of the update, followed to its end when one runs
		async loadCheck() {
			clearTimeout(this.checkTimer)
			try {
				const check = (await updates.updateCheck(this.app)).data?.data
				const ended = this.checking && check?.state === 'done'
				this.check = typeof check?.state === 'string' ? check : null
				// the list and the card say again whether an update is worth offering
				if (ended) {
					refresh({ force: true })
				}
			} catch (error) {
				// a box that does not know the route (it answers 400 or 404) cannot check: no button.
				// Any other failure is asked again, the button kept as it was
				const status = error?.response?.status
				if (status >= 400 && status < 500) {
					this.check = null
				} else if (!this.gone) {
					this.checkTimer = setTimeout(() => this.loadCheck(), CHECK_POLL_MS)
					return
				}
			}
			if (this.checking && !this.gone) {
				this.checkTimer = setTimeout(() => this.loadCheck(), CHECK_POLL_MS)
			}
		},

		async checkUpdate() {
			this.checkRefused = null
			const before = this.check
			this.check = { state: 'running' }
			try {
				await updates.startUpdateCheck(this.app)
			} catch (e) {
				this.check = before
				this.checkRefused = e?.response?.status === 409
					? { text: 'The app is busy. Try again in a moment.' }
					: { text: 'The update could not be checked: {reason}', params: { reason: e?.response?.data?.message || e?.message || '' } }
				return
			}
			this.loadCheck()
		},

		counted(count, one, many) {
			return this.$t(count === 1 ? one : many, { count })
		},

		// exploited first, then the likelier to be exploited (EPSS), then the severity as sent
		sorted(findings) {
			const rank = f => [f.exploited ? 1 : 0, Number.isFinite(f.epss) ? f.epss : -1, f.severity === 'CRITICAL' ? 1 : 0]
			return [...findings].sort((a, b) => {
				const [x, y] = [rank(a), rank(b)]
				return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]
			})
		},

		// One entry per reference the app's containers give the image, with the services that run it under that
		// name. Text from the box: only strings are said. A reference by digest is cut as the digest is, whole
		// in its title.
		namesOf(image) {
			return (Array.isArray(image.names) ? image.names : []).map((name) => {
				const services = (Array.isArray(name?.services) ? name.services : []).filter(service => typeof service === 'string' && service).join(', ')
				const ref = typeof name?.image === 'string' ? name.image : ''
				const short = ref.replace(/@sha256:([0-9a-f]{12})[0-9a-f]{52}$/, '@sha256:$1…')

				return { text: [services, short].filter(Boolean).join(' · '), whole: short === ref ? null : ref }
			}).filter(name => name.text)
		},

		// One line per vulnerability: the same one in two packages of an image, with the same versions, is said
		// once with both packages (libcrypto3 and libssl3 are one OpenSSL).
		linesOf(image) {
			const lines = new Map()
			for (const finding of this.sorted(image.findings)) {
				const key = `${finding.id} ${finding.installed} ${finding.fixed}`
				if (lines.has(key)) {
					lines.get(key).packages.push(finding.package)
				} else {
					lines.set(key, { ...finding, key, packages: [finding.package] })
				}
			}

			return [...lines.values()]
		},

		// EPSS in words: the figure alone says nothing to who does not know the scale
		riskOf(line) {
			if (!Number.isFinite(line.epss)) {
				return this.$t('No figure')
			}
			if (line.epss < 0.005) {
				return this.$t('Exploitation unlikely (under 1 %)')
			}
			const percent = Math.round(line.epss * 100)

			return this.$t(line.epss >= LIKELY ? 'Exploitation likely ({percent} %)' : (line.epss >= POSSIBLE ? 'Exploitation possible ({percent} %)' : 'Exploitation unlikely ({percent} %)'), { percent })
		},

		// what to fix first is always shown; the others too when they are alone or few
		isOpen(image, group) {
			const key = `${image.image_id} ${group.key}`
			return key in this.folds ? this.folds[key] : group.key === 'first' || image.groups.length === 1 || group.lines.length <= FEW
		},

		// the app's card does the update, with its own toast, its spinner and the "update blocked" window
		update() {
			// its card left the screen under the window (the list could not be read again): the button goes, the sentence comes
			if (!askUpdate(this.app)) {
				this.updatable = false
				this.lost = true
				return
			}
			this.$emit('close')
		},

		isHttps(url) {
			return typeof url === 'string' && url.startsWith('https://')
		},

		// why an image shows no finding that is not "none was found"
		noteOf(image) {
			if (image.skipped) {
				return NOTES[image.skipped] || NOTES['scan failed']
			}
			return image.os_only ? 'The Java libraries of this image were not checked.' : ''
		},

		// "Scan now" here scans this app's images only; a module without that route scans them all
		async requestScan() {
			try {
				await vulnScanApi.scanApp(this.app)
			} catch (e) {
				const { status, data } = e?.response || {}
				// a module up to v0.2.2 has no such route: its request validator answers 400, a router would answer 404
				if (!(status === 404 || (status === 400 && typeof data?.message === 'string' && data.message.includes('no matching operation')))) {
					throw e
				}
				await vulnScanApi.scan()
			}
		},

		async load() {
			try {
				const [detail, status] = await Promise.all([vulnScanApi.app(this.app), vulnScanApi.status()])
				this.detail = detail.data.data
				this.status = status.data.data
				this.error = false
				if (this.status?.running) {
					this.wait()
				}
			} catch {
				this.error = true
			}
		},
	},
}
</script>

<style lang="scss">
.security-modal {
  &__mono {
    font-family: monospace;
    word-break: break-all;
  }

  &__verdict.is-flagged {
    border-color: rgba($danger, 0.45);
  }

  // the dates give way to the button, and go above it on a phone
  &__fresh {
    flex: 1 1 12rem;
    min-width: 0;
  }

  // the caption of an image's groups
  &__image {
    margin: 0.75rem 0 0.5rem;
    overflow-wrap: anywhere;
  }

  &__named {
    margin-right: 0.5rem;
    font-weight: 500;
  }

  &__image.is-many &__named {
    display: block;
    margin-right: 0;
  }

  &__line {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.25rem 0.75rem;
    padding: 0.5rem 1rem;
    border-top: 1px solid var(--casa-divider-soft);
    overflow-wrap: anywhere;
  }

  &__what {
    flex: 1 1 14rem;
    min-width: 0;
  }

  &__title {
    font-weight: 500;
  }

  &__risk {
    flex-shrink: 0;
  }
}
</style>
