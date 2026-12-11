<template>
	<!-- The apps of a box, each folded over its containers: the list of the Logs and the Statistics pages. -->
	<ul class="app-tree">
		<li v-for="app in apps" :key="app.key">
			<div class="app-tree-app">
				<slot :app="app" name="app"></slot>
				<button v-if="app.children?.length"
					:aria-expanded="String(!!open[app.key])"
					:aria-label="$t('Show the services')"
					class="app-tree-expand"
					type="button"
					@click="$emit('update:open', { ...open, [app.key]: !open[app.key] })">
					<b-icon :icon="open[app.key] ? 'chevron-up' : 'chevron-down'" size="is-small" />
				</button>
			</div>
			<ul v-if="app.children?.length && open[app.key]" class="app-tree-children">
				<li v-for="child in app.children" :key="child.key">
					<slot :app="app" :child="child" name="child"></slot>
				</li>
			</ul>
		</li>
	</ul>
</template>

<script>
export default {
	name: 'AppTree',
	props: {
		// [{ key, children: [{ key }] }], anything else is for the slots
		apps: { type: Array, required: true },
		// the apps opened, by key
		open: { type: Object, default: () => ({}) },
	},
	emits: ['update:open'],
}
</script>

<style lang="scss" scoped>
.app-tree,
.app-tree-children {
	list-style: none;
	margin: 0;
}

.app-tree-children {
	padding: 0 0 0.5rem 1.75rem;
}

// one line per app, a rule between two apps
.app-tree > li + li {
	border-top: 1px solid var(--casa-divider-soft);
}

.app-tree-app {
	display: flex;
	align-items: center;
	gap: 0.25rem;
	min-height: 2.5rem;
	padding: 0.25rem 0;
}

// what a page puts on the line of an app (its icon, its name), however deep a checkbox or a button holds it
.app-tree :deep(.app-tree-label) {
	display: inline-flex;
	align-items: center;
	gap: 0.375rem;
	min-width: 0;
}

.app-tree :deep(.app-tree-icon) {
	width: 1.25rem;
	height: 1.25rem;
	border-radius: 0.25rem;
}

.app-tree :deep(.app-tree-name) {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.app-tree-expand {
	margin-left: auto;
	padding: 0;
	border: 0;
	color: inherit;
	background: transparent;
	cursor: pointer;
}
</style>
