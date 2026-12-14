import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, watch, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { parseJsonc, withTopLevelValues } from '../shared/jsonc'

export type Bag = Record<string, unknown>

const WRITE_DEBOUNCE_MS = 150
/** Editors often write a file in more than one step. */
const EDIT_SETTLE_MS = 100

export function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw)
}

export function bagFrom(raw: unknown): Bag {
  const bag: Bag = Object.create(null)
  if (!isPlainObject(raw)) return bag
  for (const [key, value] of Object.entries(raw)) {
    if (key) bag[key] = value
  }
  return bag
}

/** A key-value file in the user-data directory, which stays in place across updates. */
export class JsonFile {
  path = ''
  existed = false
  private values: Bag = Object.create(null)
  private fileText = ''
  private dirty = false
  private pending: ReturnType<typeof setTimeout> | null = null
  private readonly fileName: string

  constructor(fileName: string) {
    this.fileName = fileName
  }

  /** A missing file is a first launch, not an empty one. */
  load(): void {
    this.path = join(app.getPath('userData'), this.fileName)
    try {
      this.fileText = readFileSync(this.path, 'utf8')
      this.values = bagFrom(parseJsonc(this.fileText).value)
      this.existed = true
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') console.error(`[${this.fileName}] failed to read`, err)
      this.fileText = ''
      this.values = Object.create(null)
      this.existed = false
    }
  }

  get(key: string): unknown {
    return this.values[key]
  }

  all(): Bag {
    return { ...this.values }
  }

  set(key: string, value: unknown): void {
    this.values[key] = value
    this.scheduleWrite()
  }

  /** New keys are written in `next`'s order; comments and existing keys stay where they are. */
  replaceAll(next: Bag): void {
    this.values = bagFrom(next)
    this.scheduleWrite()
  }

  /** Takes the file exactly as written, comments and all. The caller has checked it parses. */
  replaceText(text: string): void {
    this.fileText = text
    this.values = bagFrom(parseJsonc(text).value)
    this.scheduleWrite()
  }

  /** Calls `onEdit` after another app changes the file. An edit that does not parse is left until it does. */
  watchForOutsideEdits(onEdit: () => void): void {
    let settling: ReturnType<typeof setTimeout> | null = null
    try {
      watch(dirname(this.path), (_event, name) => {
        if (name !== this.fileName) return
        if (settling) clearTimeout(settling)
        settling = setTimeout(() => {
          if (this.takeOutsideEdit()) onEdit()
        }, EDIT_SETTLE_MS)
      })
    } catch (err) {
      console.error(`[${this.fileName}] cannot watch for edits`, err)
    }
  }

  private takeOutsideEdit(): boolean {
    let text: string
    try {
      text = readFileSync(this.path, 'utf8')
    } catch {
      return false
    }
    const { value, problems } = parseJsonc(text)
    if (text === this.fileText || problems.length) return false
    this.fileText = text
    this.values = bagFrom(value)
    return true
  }

  text(): string {
    this.flush()
    return this.fileText || '{}\n'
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
    this.fileText = parseJsonc(this.fileText).problems.length
      ? `${JSON.stringify(this.values, null, 2)}\n`
      : withTopLevelValues(this.fileText, this.values)
    writeFileSync(tmp, this.fileText)
    renameSync(tmp, this.path)
    this.existed = true
  }
}
