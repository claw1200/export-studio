import { getSetting, setSetting } from './settings'

const KEY = 'cuePalette'

function load(): string[] {
  try {
    const stored: unknown = JSON.parse(getSetting(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** The tracks auto cue learns a cue style from, in the order they were added. */
export class CuePalette {
  ids = $state.raw<string[]>(load())
  private members = $derived(new Set(this.ids))

  has(id: string): boolean {
    return this.members.has(id)
  }

  add(ids: string[]): void {
    const fresh = [...new Set(ids)].filter((id) => !this.members.has(id))
    if (fresh.length) this.save([...this.ids, ...fresh])
  }

  remove(ids: string[]): void {
    const gone = new Set(ids)
    if (this.ids.some((id) => gone.has(id))) this.save(this.ids.filter((id) => !gone.has(id)))
  }

  clear(): void {
    this.save([])
  }

  private save(ids: string[]): void {
    this.ids = ids
    setSetting(KEY, JSON.stringify(ids))
  }
}
