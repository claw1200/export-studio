import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'

export type Bag = Record<string, string>

const WRITE_DEBOUNCE_MS = 150

export function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw)
}

export function bagFrom(raw: unknown): Bag {
  const bag: Bag = Object.create(null)
  if (!isPlainObject(raw)) return bag
  for (const [key, value] of Object.entries(raw)) {
    if (key && typeof value === 'string') bag[key] = value
  }
  return bag
}

/** A key-value file in the user-data directory, which stays in place across updates. */
export class JsonFile {
  path = ''
  existed = false
  private values: Bag = Object.create(null)
  private dirty = false
  private pending: ReturnType<typeof setTimeout> | null = null
  private readonly fileName: string
  private readonly inFileOrder: (values: Bag) => Bag

  constructor(fileName: string, inFileOrder: (values: Bag) => Bag = (values) => values) {
    this.fileName = fileName
    this.inFileOrder = inFileOrder
  }

  /** A missing file is a first launch, not an empty one. */
  load(): void {
    this.path = join(app.getPath('userData'), this.fileName)
    try {
      this.values = bagFrom(JSON.parse(readFileSync(this.path, 'utf8')))
      this.existed = true
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') console.error(`[${this.fileName}] failed to read`, err)
      this.values = Object.create(null)
      this.existed = false
    }
  }

  get(key: string): string | undefined {
    return this.values[key]
  }

  all(): Bag {
    return { ...this.values }
  }

  set(key: string, value: string): void {
    this.values[key] = value
    this.scheduleWrite()
  }

  replaceAll(next: Bag): void {
    this.values = next
    this.dirty = true
    this.flush()
  }

  text(): string {
    this.flush()
    try {
      return readFileSync(this.path, 'utf8')
    } catch {
      return this.serialize()
    }
  }

  /** Writes any change still waiting on the debounce, including during quit. */
  flush(): void {
    if (!this.dirty) return
    if (this.pending) {
      clearTimeout(this.pending)
      this.pending = null
    }
    this.tryWrite()
  }

  private scheduleWrite(): void {
    this.dirty = true
    if (this.pending) clearTimeout(this.pending)
    this.pending = setTimeout(() => {
      this.pending = null
      this.tryWrite()
    }, WRITE_DEBOUNCE_MS)
  }

  private tryWrite(): void {
    try {
      this.write()
      this.dirty = false
    } catch (err) {
      console.error(`[${this.fileName}] failed to write`, err)
    }
  }

  private write(): void {
    if (!this.path) return
    mkdirSync(dirname(this.path), { recursive: true })
    const tmp = `${this.path}.${process.pid}.tmp`
    writeFileSync(tmp, this.serialize())
    renameSync(tmp, this.path)
    this.existed = true
  }

  private serialize(): string {
    return `${JSON.stringify(this.inFileOrder(this.values), null, 2)}\n`
  }
}
