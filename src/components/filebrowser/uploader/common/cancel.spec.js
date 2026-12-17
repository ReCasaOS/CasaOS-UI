import { describe, expect, it, vi } from 'vitest'
import { cancelUploads } from './cancel'

function file(name, chunks, complete = false) {
	return { targetPath: '/DATA/usb', relativePath: name, uniqueIdentifier: `id-${name}`, isComplete: () => complete, chunks: chunks.map(([status, loaded = 0]) => ({ loaded, status: () => status })) }
}

describe('cancelUploads', () => {
	it('tells the box of the uploads it has begun, once they are stopped', () => {
		const order = []
		const cancelUpload = vi.fn((...args) => {
			order.push(args)
			return Promise.resolve()
		})
		cancelUploads({ file: { cancelUpload } }, [
			file('sending.mkv', [['success'], ['uploading', 10], ['pending']]),
			file('paused.mkv', [['pending', 512], ['pending']]),
			file('failed.mkv', [['error']]),
			file('waiting.mkv', [['pending'], ['pending']]),
			file('done.mkv', [['success']], true),
		], () => order.push('stopped'))

		expect(order).toEqual([
			'stopped',
			['/DATA/usb', 'sending.mkv', 'id-sending.mkv'],
			['/DATA/usb', 'paused.mkv', 'id-paused.mkv'],
			['/DATA/usb', 'failed.mkv', 'id-failed.mkv'],
		])
	})

	it('cancels in the browser even when the box refuses', async () => {
		const cancel = vi.fn()
		cancelUploads({ file: { cancelUpload: () => Promise.reject(new Error('404')) } }, [file('a', [['uploading', 1]])], cancel)
		await Promise.resolve()
		expect(cancel).toHaveBeenCalledOnce()
	})
})
