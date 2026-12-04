// The widgets this dashboard ships. Kept apart so a spec can swap the glob for a plain list.
const widgetsModules = import.meta.glob('../../widgets/*.vue', { eager: true })

export default Object.values(widgetsModules).map(mod => mod.default)
