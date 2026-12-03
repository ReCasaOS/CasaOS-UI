import { config } from '@vue/test-utils'
import { assetUrl } from '@/plugins/assetUrl'

// Templates resolve images through $asset (see src/plugins/assetUrl.js). main.js
// installs it on the app; tests mount components directly, so install it here as
// a global mixin (a mock would be clobbered by specs that set config.global.mocks).
config.global.mixins = [
	...(config.global.mixins || []),
	{ methods: { $asset: assetUrl } },
]
