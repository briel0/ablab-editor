// The app reads a few browser globals when its modules load (i18n sets the
// page language). Enough of them for tests running in Node.
const g = globalThis as Record<string, unknown>
g.document ??= { documentElement: {} }
const store = new Map<string, string>()
Object.defineProperty(g, "localStorage", { configurable: true, value: {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
} })
