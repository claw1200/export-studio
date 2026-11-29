import { app } from 'electron'
import { createHash } from 'crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { CueSort } from '../preload/autoCue'

const FILE_NAME = 'cue-styles.json'

interface Learnt {
  learntFrom: string
  style: string
}

/**
 * Learnt cue styles kept on disk, one per sort, each with a fingerprint of what it was learnt from,
 * so a style is only learnt again once its palette, the cues on it or the learner change.
 */
export class CueStyleCache {
  private loaded: Partial<Record<CueSort, Learnt>> | null = null

  private get path(): string {
    return join(app.getPath('userData'), FILE_NAME)
  }

  private get learnt(): Partial<Record<CueSort, Learnt>> {
    this.loaded ??= this.read()
    return this.loaded
  }

  static fingerprint(learntFrom: unknown): string {
    return createHash('sha256').update(JSON.stringify(learntFrom)).digest('hex')
  }

  style(sort: CueSort, learntFrom: string): string | null {
    const learnt = this.learnt[sort]
    return learnt?.learntFrom === learntFrom ? learnt.style : null
  }

  keep(sort: CueSort, learntFrom: string, style: string): void {
    this.learnt[sort] = { learntFrom, style }
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      const tmp = `${this.path}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify(this.learnt))
      renameSync(tmp, this.path)
    } catch (err) {
      console.error('[cue styles] failed to write', err)
    }
  }

  private read(): Partial<Record<CueSort, Learnt>> {
    try {
      return JSON.parse(readFileSync(this.path, 'utf8')) as Partial<Record<CueSort, Learnt>>
    } catch {
      return {}
    }
  }
}
