<template>
	<div class="modal-card security-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Security') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-3" data-error size="is-small" type="is-danger">
				{{ $t('The vulnerability scans cannot be read for now.') }}
			</b-message>

			<p v-else-if="!status">
				{{ $t('Loading…') }}
			</p>

			<template v-else>
				<div class="settings-card">
					<p class="has-text-weight-bold mb-2" data-state>
						{{ $t(state) }}
					</p>
					<p class="is-size-7 has-text-full-03">
						{{ $t('The images of your apps are checked for known vulnerabilities every night. An app is flagged when it has a critical vulnerability, or one that attackers already exploit, and an update of it is offered. Open it to check whether that update fixes it.') }}
					</p>
					<p v-if="status.last_run" class="is-size-7 has-text-full-03 mt-2" data-dates>
						{{ $t('Last scan: {date}', { date: new Date(status.last_run).toLocaleString() }) }}
						<template v-if="status.db_updated_at">
							· {{ $t('Vulnerability database of {date}', { date: new Date(status.db_updated_at).toLocaleDateString() }) }}
						</template>
					</p>
					<p v-if="status.last_error" class="is-size-7 has-text-danger mt-2" data-last-error>
						{{ $t('The last scan stopped early: {reason}', { reason: status.last_error }) }}
					</p>
					<p v-if="status.threat_updated_at" class="is-size-7 has-text-full-03 mt-2" data-threat>
						{{ $t('List of exploited vulnerabilities of {date}', { date: new Date(status.threat_updated_at).toLocaleDateString() }) }}
					</p>
					<p v-if="status.threat_error" class="is-size-7 has-text-full-03 mt-2" data-threat-error>
						{{ $t('The list of exploited vulnerabilities could not be updated: {reason}', { reason: status.threat_error }) }}
					</p>
				</div>

				<div v-if="apps.length" class="settings-card">
					<button v-for="item in apps" :key="item.app" class="security-overview__app" data-app type="button" @click="open(item.app)">
						<span class="security-overview__name">{{ item.app }}</span>
						<b-tag v-if="item.exploited > 0" type="is-danger">
							{{ counted(item.exploited, item.actionable ? ['{count} exploited · update (one)', '{count} exploited · update'] : ['{count} exploited (one)', '{count} exploited']) }}
						</b-tag>
						<b-tag v-if="item.actionable && item.critical > 0 && !(item.exploited > 0)" type="is-danger">
							{{ counted(item.critical, ['{count} critical · update (one)', '{count} critical · update']) }}
						</b-tag>
						<b-tag v-else-if="item.critical > 0 && !item.actionable" type="is-danger is-light">
							{{ counted(item.critical, ['{count} critical (one)', '{count} critical']) }}
						</b-tag>
						<b-tag v-if="item.high" type="is-warning is-light">
							{{ counted(item.high, ['{count} high (one)', '{count} high']) }}
						</b-tag>
						<span v-if="!item.critical && !item.high && !(item.exploited > 0)" class="is-size-7 has-text-full-03">{{ $t('Nothing found') }}</span>
						<b-icon class="ml-2" icon="chevron-right" size="is-small"></b-icon>
					</button>
				</div>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<b-button :disabled="scanning" :loading="scanning" data-action="scan" rounded type="is-primary" @click="scan">
				{{ $t('Scan now') }}
			</b-button>
			<b-button rounded @click="$emit('close')">
				{{ $t('Close') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import SecurityModal from '@/components/Apps/SecurityModal.vue'
import { refresh, vulnScan, vulnScanApi } from '@/service/vulnScan'
import scanRun from './scanRun'

export default {
	name: 'SecurityOverview',

	mixins: [scanRun],

	emits: ['close'],

	computed: {
		// the apps an update would fix first, then real risk: exploited, then likelihood of exploitation (EPSS), then critical ones, then by name
		apps() {
			return Object.values(vulnScan.apps).sort((a, b) =>
				Number(b.actionable === true) - Number(a.actionable === true) || (b.exploited || 0) - (a.exploited || 0) || (b.epss_max ?? -1) - (a.epss_max ?? -1) || (b.critical || 0) - (a.critical || 0) || a.app.localeCompare(b.app))
		},
		// the one sentence that says where things stand
		state() {
			if (this.scanning) {
				return this.status.last_run ? 'A scan is running.' : 'The first scan is running. It can take several minutes.'
			}
			if (!this.status.last_run) {
				return 'No scan has run yet.'
			}
			if (this.apps.some(item => item.actionable)) {
				return 'Some apps have a critical vulnerability, or one that attackers already exploit, and an update to check.'
			}
			// the updates offered were looked at, and fix none of what matters
			return this.apps.some(item => item.update_fixes_nothing) ? 'The updates offered for these apps were checked: they do not fix their critical vulnerabilities.' : 'No app with a critical vulnerability has an update to check.'
		},
	},

	created() {
		this.load()
	},

	methods: {
		async load() {
			try {
				const [status] = await Promise.all([vulnScanApi.status(), refresh({ force: true })])
				this.status = status.data.data
				this.error = false
				if (this.status?.running) {
					this.wait()
				}
			} catch {
				this.error = true
			}
		},

		// one or many, in the words of each language: [one, many]
		counted(count, [one, many]) {
			return this.$t(count === 1 ? one : many, { count })
		},

		open(app) {
			this.$buefy.modal.open({
				component: SecurityModal,
				hasModalCard: true,
				trapFocus: true,
				customClass: 'security-modal',
				props: { app },
			})
		},
	},
}
</script>

<style lang="scss">
.security-overview {
  &__app {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.5rem 0;
    border: 0;
    border-bottom: 1px solid var(--line-1, rgba(128, 128, 128, 0.2));
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;

    &:last-child {
      border-bottom: 0;
    }
  }

  &__name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
