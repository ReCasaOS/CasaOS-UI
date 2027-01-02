// GET /v1/container/usage (each app's Docker stats, and the sample before) as the 8 apps that take the most
// CPU and the most memory: the classic System Status widget's figures, which the new cards list too.
const TOP = 8
// the page cache is not the app's memory: Docker names it differently by cgroup version
const CACHE_KEYS = ['inactive_file', 'cache', 'total_inactive_file']

function cpuUsage({ data, previous }) {
	if (!previous) {
		return 0
	}
	// https://docs.docker.com/engine/api/v1.41/#operation/ContainerStats
	const app = data.cpu_stats.cpu_usage.total_usage - previous.cpu_stats.cpu_usage.total_usage
	const system = data.cpu_stats.system_cpu_usage - previous.cpu_stats.system_cpu_usage + 1
	const usage = Math.floor((app / system) * 1000) / 10
	return usage > 0 ? usage : 0
}

function memoryUsage({ data }) {
	const { usage, stats } = data.memory_stats
	if (!stats) {
		return 0
	}
	const key = CACHE_KEYS.find(name => Object.hasOwn(stats, name))
	return usage - (key ? stats[key] : 0) || 0
}

function top(items, read) {
	return items.map(item => ({ title: item.title, icon: item.icon, usage: read(item) }))
		.sort((a, b) => b.usage - a.usage)
		.slice(0, TOP)
}

export function topApps(items) {
	return { cpu: top(items || [], cpuUsage), mem: top(items || [], memoryUsage) }
}
