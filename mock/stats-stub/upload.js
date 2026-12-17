// PUT /v2/virt_management/images/upload?name=<file>[&sha256=<hex>] takes the raw file as a Buffer. A file named
// after an error code (exists.iso, busy.iso, too_large.iso, ...) answers that code, so every refusal can be tried.
// An empty body answers 411 length_required once the name is good, as the module does to the dashboard's probe, and
// oldmodule.iso answers as a module older than the upload: 400 "no matching operation was found".
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { imageKind } from '../../src/components/VirtualMachines/vms.js'

const ISO_FOLDER = '/DATA/VM/iso'
const UPLOAD_CODES = { bad_name: 400, bad_sha256: 400, incomplete: 400, too_long: 400, stalled: 408, exists: 409, length_required: 411, too_large: 413, checksum_mismatch: 422, bad_image: 422, busy: 503, insufficient_storage: 507 }
const QCOW2_MAGIC = Buffer.from([0x51, 0x46, 0x49, 0xFB])
const ISO_MAGIC = Buffer.from('CD001')

const uploadFails = code => ({ status: UPLOAD_CODES[code], body: { message: code } })

export function upload({ name = '', sha256 }, body, state) {
	const bytes = Buffer.isBuffer(body) ? body : Buffer.alloc(0)
	const stem = name.replace(/\.[^.]*$/, '')
	// a module older than the upload: its request validator knows no such route
	if (stem === 'oldmodule') {
		return { status: 400, body: { message: 'no matching operation was found' } }
	}
	if (Object.hasOwn(UPLOAD_CODES, stem)) {
		return uploadFails(stem)
	}
	const kind = imageKind(name)
	if (!kind || name.includes('/') || name.startsWith('.')) {
		return uploadFails('bad_name')
	}
	if (sha256 !== undefined && !/^[0-9a-f]{64}$/i.test(sha256)) {
		return uploadFails('bad_sha256')
	}
	// the dashboard's probe, an empty body, gets what the module answers it
	if (bytes.length === 0) {
		return uploadFails('length_required')
	}
	if (state.images.some(image => image.name.toLowerCase() === name.toLowerCase())) {
		return uploadFails('exists')
	}
	if (name.toLowerCase().endsWith('.qcow2') && !bytes.subarray(0, 4).equals(QCOW2_MAGIC)) {
		return uploadFails('bad_image')
	}
	const sum = createHash('sha256').update(bytes).digest('hex')
	if (sha256 && sha256.toLowerCase() !== sum) {
		return uploadFails('checksum_mismatch')
	}
	const image = { path: `${ISO_FOLDER}/${name}`, name, kind, size_bytes: bytes.length, sha256: sum }
	state.images.push({ path: image.path, name, kind, size_bytes: image.size_bytes })
	const bootable = bytes.subarray(32769, 32774).equals(ISO_MAGIC)
	return { status: 201, body: { data: kind === 'iso' && !bootable ? { ...image, warning: 'iso_signature_missing' } : image } }
}
