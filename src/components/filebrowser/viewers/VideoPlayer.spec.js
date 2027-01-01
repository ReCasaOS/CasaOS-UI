// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import VideoPlayer from './VideoPlayer.vue'

const created = []
vi.mock('artplayer', () => ({
	default: class {
		constructor(option) {
			this.option = option
			this.subtitle = { switch: vi.fn(), show: true }
			this.video = { readyState: 0, videoWidth: 0, error: null }
			this.currentTime = 0
			this.handlers = {}
			this.on = (name, handler) => (this.handlers[name] = handler)
			this.destroy = vi.fn()
			created.push(this)
		}
	},
}))
vi.mock('music-metadata', () => ({ parseWebStream: vi.fn() }))

const file = name => ({ name, path: `/DATA/Media/${name}`, is_dir: false })

function player(list, locale = 'fr_FR') {
	const vm = {
		item: file('Movie.mkv'),
		list,
		destroyed: false,
		$refs: { artRef: {} },
		$i18n: { locale },
		$t: s => s,
		getFileUrl: item => `/v3/file?path=${item.path}`,
	}
	for (const name of ['createPlayer', 'convert', 'attachConverted', 'dropPlayer', 'showProblem']) {
		vm[name] = VideoPlayer.methods[name].bind(vm)
	}
	return vm
}

describe('the Files video player', () => {
	beforeEach(() => {
		created.length = 0
	})

	it('shows the subtitle named after the video, and lists the folder\'s others', async () => {
		const vm = player([file('Movie.mkv'), file('Movie.srt'), file('Other.vtt')])
		await vm.createPlayer()

		const { option } = created[0]
		expect(option.subtitle).toEqual({ url: '/v3/file?path=/DATA/Media/Movie.srt', type: 'srt', name: 'Movie.srt' })
		const [menu] = option.settings
		expect(menu.selector.map(o => [o.html, Boolean(o.default)])).toEqual([
			['No subtitles', false],
			['Movie.srt', true],
			['Other.vtt', false],
		])

		menu.onSelect(menu.selector[2])
		expect(created[0].subtitle.switch).toHaveBeenCalledWith('/v3/file?path=/DATA/Media/Other.vtt', { type: 'vtt', name: 'Other.vtt' })
		menu.onSelect(menu.selector[0])
		expect(created[0].subtitle.show).toBe(false)
	})

	it('has no subtitle menu and no subtitle without subtitle files', async () => {
		const vm = player([file('Movie.mkv')], 'en_US')
		await vm.createPlayer()

		const { option } = created[0]
		expect(option.settings).toEqual([])
		expect('subtitle' in option).toBe(false)
		expect(option.lang).toBe('en')
		expect('i18n' in option).toBe(false)
	})

	it('speaks the dashboard\'s language where ArtPlayer has it', async () => {
		await player([]).createPlayer()
		expect(created[0].option.lang).toBe('fr')
		expect(created[0].option.i18n.fr.Close).toBe('Fermer')
	})

	it('makes no player once closed while its language loaded', async () => {
		const vm = player([])
		vm.destroyed = true
		await vm.createPlayer()
		expect(created).toHaveLength(0)
	})
})

describe('a video the browser cannot decode', () => {
	const answer = (status, type) => vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status, headers: { 'Content-Type': type } })))
	const settled = () => new Promise(resolve => setTimeout(resolve))

	beforeEach(() => {
		created.length = 0
	})
	afterEach(() => vi.unstubAllGlobals())

	it('goes on converted, from the same point', async () => {
		answer(200, 'application/vnd.apple.mpegurl')
		const vm = player([], 'en_US')
		await vm.createPlayer()
		const [first] = created
		// the sound alone: no error, and no picture
		first.video.readyState = 1
		first.currentTime = 12
		first.handlers['video:loadedmetadata']()
		first.handlers['video:error']()
		await settled()

		expect(first.destroy).toHaveBeenCalledOnce()
		expect(first.option.url).toBe('')
		expect(fetch).toHaveBeenCalledOnce()
		expect(created).toHaveLength(2)
		expect(created[1].option.url).toBe('/v3/file/playback?path=/DATA/Media/Movie.mkv')
		expect(created[1].option.type).toBe('m3u8')

		vm.attachConverted = vi.fn()
		created[1].option.customType.m3u8('video', 'url', 'art')
		expect(vm.attachConverted).toHaveBeenCalledWith('video', 'url', 'art', 12)
	})

	it('stays as it is when the browser shows it, or when the network failed', async () => {
		answer(200, 'application/vnd.apple.mpegurl')
		await player([], 'en_US').createPlayer()
		Object.assign(created[0].video, { readyState: 1, videoWidth: 1920 })
		created[0].handlers['video:loadedmetadata']()
		created[0].video.error = { code: 2 }
		created[0].handlers['video:error']()
		await settled()
		expect(fetch).not.toHaveBeenCalled()
		expect(created).toHaveLength(1)
	})

	it.each([
		['ffmpeg is missing', 501, 'application/json', 'Install ffmpeg 6 or later on the box to play it here, or download it.'],
		['the file is broken', 422, 'application/json', 'The box could not convert it. Download it to play it in another app.'],
		['an older core sends the file', 200, 'video/mp4', 'The box could not convert it. Download it to play it in another app.'],
	])('says why it cannot be played: %s', async (_name, status, type, problem) => {
		answer(status, type)
		const vm = player([], 'en_US')
		await vm.createPlayer()
		created[0].video.error = { code: 4 }
		created[0].handlers['video:error']()
		await settled()
		expect(vm.problem).toBe(problem)
		expect(created).toHaveLength(1)
		expect(created[0].destroy).toHaveBeenCalledOnce()
	})

	it.each([
		['the file holds sound only', 422, undefined],
		['there may be a picture, and ffmpeg is missing', 501, 'Install ffmpeg 6 or later on the box to play it here, or download it.'],
	])('lets the sound play on: %s', async (_name, status, problem) => {
		answer(status, 'application/json')
		const vm = player([], 'en_US')
		await vm.createPlayer()
		created[0].video.readyState = 1
		created[0].handlers['video:loadedmetadata']()
		await settled()
		expect(fetch).toHaveBeenCalledOnce()
		expect(vm.problem).toBe(problem)
		expect(created).toHaveLength(1)
		expect(created[0].destroy).not.toHaveBeenCalled()
		expect(vm.instance).toBe(created[0])
	})
})
