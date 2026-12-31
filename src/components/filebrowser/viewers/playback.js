// The playback of a video converted by the box (/v3/file/playback of the core), for one
// this browser cannot decode: an H.265 recording, an old AVI.

const HLS_TYPE = 'application/vnd.apple.mpegurl'
const MEDIA_ERR_DECODE = 3
const MEDIA_ERR_SRC_NOT_SUPPORTED = 4

// Whether the browser has given up on the picture. One without H.265 often plays the sound
// alone and raises no error: the video then has no size. So does a file with sound only.
export function cannotDecode(video) {
	const code = video.error?.code
	if (code) {
		return code === MEDIA_ERR_DECODE || code === MEDIA_ERR_SRC_NOT_SUPPORTED
	}
	return video.readyState >= 1 && video.videoWidth === 0
}

// The address of the converted video, from the one of the file.
export function playbackUrl(fileUrl) {
	return fileUrl.replace('/v3/file?', '/v3/file/playback?')
}

// Asks the box for the converted video: 'ready', 'no-picture' when the file holds none that
// ffmpeg can read, 'no-ffmpeg' (missing, or too old) or 'failed'. A core older than the route
// answers with the file itself, whose download is stopped.
export async function askPlayback(url, signal) {
	try {
		const response = await fetch(url, { signal })
		const type = response.headers.get('Content-Type') || ''
		response.body?.cancel().catch(() => {})
		if (response.ok && type.startsWith(HLS_TYPE)) {
			return 'ready'
		}
		return { 422: 'no-picture', 501: 'no-ffmpeg' }[response.status] || 'failed'
	} catch {
		return 'failed'
	}
}

// Plays the HLS address in the video element, from `start` seconds, and returns what stops it.
// `token` gives the current access token: a film outlasts the one its playlist was made with.
export async function playHls(video, url, { start = 0, token, onFail }) {
	const { default: Hls } = await import('hls.js/light')
	if (!Hls.isSupported()) {
		// iPhone: HLS is played by the browser itself
		video.addEventListener('loadedmetadata', () => {
			video.currentTime = start
		}, { once: true })
		video.addEventListener('error', onFail, { once: true })
		video.src = url
		return () => video.removeEventListener('error', onFail)
	}
	const hls = new Hls({
		startPosition: start,
		// a segment is converted when it is asked for, which a slow box takes its time for
		fragLoadPolicy: {
			default: {
				maxTimeToFirstByteMs: 120000,
				maxLoadTimeMs: 180000,
				timeoutRetry: { maxNumRetry: 1, retryDelayMs: 0, maxRetryDelayMs: 0 },
				errorRetry: { maxNumRetry: 2, retryDelayMs: 1000, maxRetryDelayMs: 4000 },
			},
		},
		xhrSetup: (xhr, address) => {
			const fresh = new URL(address, window.location.href)
			fresh.searchParams.set('token', token())
			xhr.open('GET', fresh.href, true)
		},
	})
	let recovered = false
	hls.on(Hls.Events.ERROR, (_event, data) => {
		if (!data.fatal) {
			return
		}
		if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
			recovered = true
			hls.recoverMediaError()
			return
		}
		hls.destroy()
		onFail()
	})
	hls.loadSource(url)
	hls.attachMedia(video)
	return () => hls.destroy()
}
