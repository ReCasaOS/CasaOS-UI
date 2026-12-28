// What an open app says of itself in the fleet: its containers and their load, as the box answers the two reads
// the relay lets through.
const sum = (items, pick) => items.reduce((n, item) => n + (Number(pick(item)) || 0), 0)

/**
 * @param {object[]} rows the app's containers, as containerRows gives them (the main one first)
 * @param {object[]} stats `GET /compose/{id}/containers/stats`, or nothing when it could not be read
 */
export function appTiles(rows, stats) {
	const held = rows.filter(row => row.id)
	const byId = new Map((Array.isArray(stats) ? stats : []).map(stat => [stat?.container_id, stat]))
	const measured = held.map(row => byId.get(row.id)).filter(Boolean)

	return {
		// in cores: the samples are in percent of ONE core
		cpu: measured.length ? sum(measured, s => s.cpu_percent) / 100 : null,
		memory: measured.length ? sum(measured, s => s.memory_used) : null,
		// one container without a limit and the app has none
		memoryLimit: measured.length && measured.every(s => s.memory_limit > 0) ? sum(measured, s => s.memory_limit) : null,
		ports: [...new Set(held.flatMap(row => row.ports.map(port => port.published)))].sort((a, b) => a - b),
		// of the main service, the first row, even when it has no container: not of the next service that runs
		state: rows[0]?.state || 'absent',
		age: rows[0]?.age || null,
	}
}
