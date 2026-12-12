<template>
	<div :aria-label="title" class="dk-cal dk-glass dk-pop" role="dialog" @click.stop>
		<div class="dk-cal-head">
			<button :aria-label="$t('Previous month')" class="dk-cal-nav dk-hover" type="button" @click="move(-1)">
				‹
			</button>
			<span class="dk-cal-title">{{ title }}</span>
			<button :aria-label="$t('Next month')" class="dk-cal-nav dk-hover" type="button" @click="move(1)">
				›
			</button>
		</div>
		<table class="dk-cal-grid">
			<thead>
				<tr>
					<th v-for="(day, i) in weekdays" :key="i" :abbr="weekdayNames[i]" scope="col">
						<span aria-hidden="true">{{ day }}</span><span class="is-sr-only">{{ weekdayNames[i] }}</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="(week, i) in weeks" :key="i">
					<td v-for="(day, j) in week" :key="j" :aria-current="isToday(day) ? 'date' : null" :class="{ 'is-today': isToday(day) }">
						{{ day || '' }}
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>

<script>
// A month at a glance, from the taskbar's clock; weeks start on Monday.

/**
 * @param {number} year the year
 * @param {number} month the month, 0 to 11
 * @returns {(number|null)[][]} weeks of seven days, Monday first, null outside the month
 */
export function monthGrid(year, month) {
	const first = (new Date(year, month, 1).getDay() + 6) % 7
	const days = new Date(year, month + 1, 0).getDate()
	const cells = [...Array.from({ length: first }).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
	while (cells.length % 7)
		cells.push(null)
	const weeks = []
	for (let i = 0; i < cells.length; i += 7)
		weeks.push(cells.slice(i, i + 7))
	return weeks
}

export default {
	name: 'MiniCalendar',
	props: {
		today: { type: Date, required: true },
		locale: { type: String, default: () => (typeof navigator !== 'undefined' && navigator.language) || 'en-GB' },
	},
	data() {
		return { year: this.today.getFullYear(), month: this.today.getMonth() }
	},
	computed: {
		weeks() {
			return monthGrid(this.year, this.month)
		},
		title() {
			return new Intl.DateTimeFormat(this.locale, { month: 'long', year: 'numeric' }).format(new Date(this.year, this.month, 1))
		},
		weekdays() {
			const format = new Intl.DateTimeFormat(this.locale, { weekday: 'narrow' })
			return Array.from({ length: 7 }, (_, i) => format.format(new Date(2024, 0, 1 + i))) // 1 Jan 2024 was a Monday
		},
		// the days in full, for a screen reader ("T" is Tuesday and Thursday)
		weekdayNames() {
			const format = new Intl.DateTimeFormat(this.locale, { weekday: 'long' })
			return Array.from({ length: 7 }, (_, i) => format.format(new Date(2024, 0, 1 + i)))
		},
	},
	methods: {
		move(step) {
			const next = new Date(this.year, this.month + step, 1)
			this.year = next.getFullYear()
			this.month = next.getMonth()
		},
		isToday(day) {
			return day && this.year === this.today.getFullYear() && this.month === this.today.getMonth() && day === this.today.getDate()
		},
	},
}
</script>

<style scoped>
.dk-cal {
	position: absolute;
	right: 8px;
	bottom: calc(100% + 10px);
	z-index: 150;
	width: 280px;
	padding: 12px 14px 14px;
	border-radius: 12px;
}

.dk-cal-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 8px;
}

.dk-cal-title {
	font-weight: 500;
}

.dk-cal-nav {
	width: 32px;
	height: 32px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	font-size: 18px;
}

.dk-cal-grid {
	width: 100%;
	border-collapse: collapse;
	text-align: center;
	font-size: 13px;
	font-variant-numeric: tabular-nums;
}

.dk-cal-grid th {
	padding: 4px 0;
	font-weight: 400;
	font-size: 12px;
	color: var(--dk-muted);
}

.dk-cal-grid td {
	height: 32px;
}

.dk-cal-grid td.is-today {
	border-radius: 50%;
	background: var(--dk-accent);
	color: var(--dk-ground);
	font-weight: 600;
}
</style>
