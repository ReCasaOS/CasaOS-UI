import { describe, expect, it, vi } from 'vitest'
import { createDataAccessConfirmation, dataAccessWarning } from './appDataAccess'

const digest = 'a'.repeat(64)
function warning(dryRun = false, token = digest) {
	return {
		config: { method: 'post', url: `/v2/app_management/compose?dry_run=${dryRun}`, data: 'compose' },
		response: { status: 409, data: { code: 'DATA_ACCESS_CONFIRMATION_REQUIRED', data: { digest: token, binds: [{ read_only: false }] } } },
	}
}

describe('DATA parent bind confirmation', () => {
	it('prompts once for a dry run and its actual request, preserving the original body', async () => {
		const confirm = vi.fn(async () => true)
		const request = vi.fn(async config => config)
		const handle = createDataAccessConfirmation({ confirm, request, session: () => 'owner' })
		await handle(warning(true))
		const applied = await handle(warning())
		expect(confirm).toHaveBeenCalledTimes(1)
		expect(applied.data).toBe('compose')
		expect(applied.url).toContain(`confirm_data_access=${digest}`)
		expect(dataAccessWarning({ ...warning(), config: applied })).toBeNull()
	})
	it('does not continue if the owner declines or the session changes', async () => {
		const request = vi.fn()
		const refused = createDataAccessConfirmation({ confirm: async () => false, request, session: () => 'owner' })
		await expect(refused(warning())).rejects.toEqual(warning())
		let login = 'owner'
		const changed = createDataAccessConfirmation({
			confirm: async () => { login = 'new owner'; return true },
			request, session: () => login,
		})
		await expect(changed(warning())).rejects.toEqual(warning())
		expect(request).not.toHaveBeenCalled()
	})
	it('does not accept unrelated errors or a different digest without a new prompt', async () => {
		const confirm = vi.fn(async () => true)
		const handle = createDataAccessConfirmation({ confirm, request: vi.fn(async () => true), session: () => 'owner' })
		await handle(warning(true))
		await handle(warning(false, 'b'.repeat(64)))
		expect(confirm).toHaveBeenCalledTimes(2)
		expect(dataAccessWarning({ ...warning(), config: { method: 'put', url: '/v2/other' } })).toBeNull()
	})
})
