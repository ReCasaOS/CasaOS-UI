const DURATION = 6000
const COLOURS = ['#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#f8f9fa']

let playing = false

function launch(particles, width, height) {
	const x = width * (0.15 + Math.random() * 0.7)
	const y = height * (0.15 + Math.random() * 0.4)
	const colour = COLOURS[Math.floor(Math.random() * COLOURS.length)]
	for (let i = 0; i < 60; i++) {
		const angle = (i / 60) * Math.PI * 2
		const speed = 1.5 + Math.random() * 3.5
		particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, colour })
	}
}

// draws until the time is up; the canvas is see-through and clicks go past it
function draw(canvas) {
	const context = canvas.getContext('2d')
	if (!context)
		return
	const particles = []
	let start = null
	let next = 0
	const frame = (now) => {
		if (!canvas.isConnected)
			return
		start ??= now
		canvas.width = window.innerWidth
		canvas.height = window.innerHeight
		if (now - start >= next && next < DURATION - 1500) {
			launch(particles, canvas.width, canvas.height)
			next += 450
		}
		for (let i = particles.length - 1; i >= 0; i--) {
			const p = particles[i]
			p.x += p.vx
			p.y += p.vy
			p.vx *= 0.98
			p.vy = p.vy * 0.98 + 0.05
			p.life -= 0.012
			if (p.life <= 0) {
				particles.splice(i, 1)
				continue
			}
			// short streaks along the way each spark goes, so no frame has to keep the last one
			context.globalAlpha = p.life
			context.strokeStyle = p.colour
			context.lineWidth = 2.5
			context.beginPath()
			context.moveTo(p.x, p.y)
			context.lineTo(p.x - p.vx * 3, p.y - p.vy * 3)
			context.stroke()
		}
		requestAnimationFrame(frame)
	}
	requestAnimationFrame(frame)
}

export function playFireworks(text) {
	if (playing)
		return
	playing = true
	const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
	const overlay = document.createElement('div')
	overlay.className = 'new-year-overlay'
	overlay.setAttribute('role', 'status')
	overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;pointer-events:none;display:flex;align-items:center;justify-content:center;'
	if (!still) {
		const canvas = document.createElement('canvas')
		canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
		overlay.appendChild(canvas)
	}
	const line = document.createElement('div')
	line.textContent = text
	// its own dark ground: readable on a light page and on any wallpaper
	line.style.cssText = 'position:relative;margin:1rem;padding:0.75rem 1.5rem;border-radius:999px;background:rgba(10,14,30,0.82);color:#fff;font-size:2rem;font-weight:600;text-align:center;'
	overlay.appendChild(line)
	document.body.appendChild(overlay)
	const canvas = overlay.querySelector('canvas')
	if (canvas)
		draw(canvas)
	setTimeout(() => {
		overlay.remove()
		playing = false
	}, DURATION)
}
