import { reactive } from 'vue'

// Favorites and the main grid can show the same app at once.
export const modes = reactive(new Map())
