<template>
	<div class="readings" :class="{ 'is-detailed': mode === 'detail' }">
		<div class="modes" role="group" :aria-label="$t('Display')" @click.stop @pointerdown.stop>
			<button v-for="choice in choices" :key="choice.id" type="button" :aria-pressed="mode === choice.id"
				:title="$t(choice.label)" :aria-label="$t(choice.label)" @click="select(choice.id)">
				<b-icon :icon="choice.icon" size="is-small" />
			</button>
		</div>
		<template v-if="mode !== 'off'">
			<ModuleCard v-for="widget in widgets" :key="widget.name" :module="widget" :source="widget.source" variant="panel">
				<template #default="{ card, state, texts }">
					<p v-if="state === 'unavailable'" role="status">{{ $t(texts.unavailable) }}</p>
					<p v-else-if="card?.status" :class="card.status.level">{{ card.status.text }}</p>
					<dl v-if="state !== 'unavailable' && card?.rows.length" :aria-label="card.title">
						<div v-for="(row, index) in card.rows" :key="index" :class="row.level">
							<dt>{{ row.label }}</dt>
							<dd>{{ row.value }}</dd>
							<progress v-if="typeof row.bar === 'number'" :aria-label="row.label" :value="row.bar" max="100"></progress>
						</div>
					</dl>
					<HistorySpark v-if="mode === 'detail' && widget.id" :id="widget.id" :card="card" />
					<HistoryAccess v-if="widget.id" :id="widget.id" :card="card" />
				</template>
			</ModuleCard>
		</template>
	</div>
</template>

<script setup>
import { computed, inject } from 'vue'
import HistoryAccess from '@/components/apiWidgets/HistoryAccess.vue'
import HistorySpark from '@/components/apiWidgets/HistorySpark.vue'
import ModuleCard from '@/components/moduleCards/ModuleCard.vue'

const props = defineProps({
	app: { type: String, required: true },
	// the widgets placed on the app, each with `view`: how the card shows them, kept with the account's layout (HealthStrip)
	widgets: { type: Array, required: true },
})

const choices = [
	{ id: 'detail', icon: 'view-grid-outline', label: 'Details' },
	{ id: 'compact', icon: 'format-list-bulleted', label: 'Compact tiles' },
	{ id: 'off', icon: 'eye-off-outline', label: 'Hide' },
]
// the dashboard keeps the choice; both copies of a pinned app read it from there
const setAppView = inject('setAppView', () => {})
const mode = computed(() => (choices.some(choice => choice.id === props.widgets[0]?.view) ? props.widgets[0].view : 'detail'))
function select(value) {
	setAppView(props.app, value)
}
</script>

<style scoped>
.readings {
	margin: 0 0.75rem 0.75rem;
	border-top: 1px solid rgb(255 255 255 / 18%);
	font-size: 0.75rem;
}
.modes {
	display: flex;
	justify-content: flex-end;
	gap: 0.25rem;
	padding: 0.375rem 0;
}
.modes button {
	display: grid;
	place-items: center;
	width: 1.875rem;
	height: 1.625rem;
	border: 0;
	border-radius: 0.45rem;
	background: transparent;
	color: inherit;
	cursor: pointer;
}
.modes button[aria-pressed="true"], .modes button:hover {
	background: rgb(145 205 255 / 25%);
}
dl {
	display: grid;
	gap: 0.375rem;
}
dl + dl { margin-top: 0.5rem; }
dl > div {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 0.25rem;
	min-width: 0;
	overflow-wrap: anywhere;
}
dt { opacity: 0.82; }
dd { font-weight: 650; font-variant-numeric: tabular-nums; }
.is-detailed dl {
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.5rem), 1fr));
}
.is-detailed dl > div {
	flex-direction: column;
	justify-content: flex-start;
	padding: 0.5rem;
	border-radius: 0.625rem;
	background: rgb(12 30 55 / 32%);
}
.is-detailed dd {
	order: -1;
	font-size: 1.125rem;
	line-height: 1.25;
	letter-spacing: -0.02em;
}
dt, dd { max-width: 100%; }
.warning dd { color: #ffda84; }
.danger dd { color: #ffaaaa; }
progress {
	display: none;
	width: 100%;
	height: 0.3rem;
	accent-color: #84d9ff;
}
.is-detailed progress { display: block; }
.warning progress { accent-color: #ffca60; }
.danger progress { accent-color: #ff8989; }
</style>
