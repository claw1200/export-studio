import { sameJson } from '../../../shared/jsonc'
import { api } from './api'
import type { Analysis } from './analysis.svelte'
import type { Library } from './library.svelte'
import type { Decks } from './decks.svelte'
import { whenSettingChanges } from './settingChanges.svelte'
import { defineSetting, flag, getState, oneOf, setState } from './settings'
import type { Backup, BackupProgress, BackupSettings } from './types'

export const KEEP_CHOICES = [5, 10, 20] as const
export const INTERVAL_CHOICES = [
  { hours: 1, label: '1h' },
  { hours: 3, label: '3h' },
  { hours: 6, label: '6h' },
  { hours: 12, label: '12h' },
  { hours: 24, label: '1d' },
  { hours: 48, label: '2d' }
] as const

/** Matches the engine's defaults in es-backup. */
export const DEFAULT_BACKUP_SETTINGS: BackupSettings = { auto: true, keep: 10, interval: 12 }

export const AUTO_BACKUP = defineSetting('backup.auto', {
  tab: 'database',
  label: 'Automatic backups',
  description: 'Back up when you unlock editing, and periodically, if anything changed.',
  parse: flag,
  default: DEFAULT_BACKUP_SETTINGS.auto
})
export const BACKUP_INTERVAL = defineSetting('backup.interval', {
  tab: 'database',
  label: 'Minimum time between backups',
  description: 'Skip a backup if a newer one exists.',
  format: `Hours, one of ${INTERVAL_CHOICES.map(({ hours }) => hours).join(', ')}.`,
  parse: oneOf<number>(INTERVAL_CHOICES.map(({ hours }) => hours)),
  default: DEFAULT_BACKUP_SETTINGS.interval
})
export const BACKUPS_KEPT = defineSetting('backup.keep', {
  tab: 'database',
  label: 'Keep',
  description: 'Automatic backups to keep. Manual backups stay.',
  parse: oneOf<number>(KEEP_CHOICES),
  default: DEFAULT_BACKUP_SETTINGS.keep
})

/** Backup settings used to be stored only by the engine. Set once they have been copied to settings.json. */
const ENGINE_SETTINGS_ADOPTED = 'backupSettingsAdopted'

function storedSettings(): BackupSettings {
  return { auto: AUTO_BACKUP.value, keep: BACKUPS_KEPT.value, interval: BACKUP_INTERVAL.value }
}

export function backupDate(backup: Backup): string {
  return new Date(backup.created * 1000).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
}

/** Backups of the rekordbox library, made and restored by the engine. */
export class Backups {
  list = $state.raw<Backup[]>([])
  readonly settings: BackupSettings = $derived(storedSettings())
  progress = $state.raw<BackupProgress | null>(null)
  busy = $state<'backup' | 'restore' | null>(null)
  error = $state<string | null>(null)

  constructor(
    private library: Library,
    private decks: Decks,
    private analysis: Analysis
  ) {
    api.onEvent((event, data) => {
      if (event === 'backup.progress') {
        const progress = data as BackupProgress
        this.progress = progress.stage === 'done' ? null : progress
      }
      if (event === 'backup.changed') void this.refresh()
    })
    whenSettingChanges(
      {
        get value() {
          return storedSettings()
        }
      },
      (settings, previous) => void this.sendSettings(settings, previous)
    )
    void this.matchEngineOnLaunch()
  }

  async refresh(): Promise<void> {
    try {
      this.list = await api.backupList()
    } catch (e) {
      this.error = (e as Error).message
    }
  }

  get settingsAreDefault(): boolean {
    return sameJson(this.settings, DEFAULT_BACKUP_SETTINGS)
  }

  resetSettings(): void {
    this.setSettings(DEFAULT_BACKUP_SETTINGS)
  }

  setSettings(change: Partial<BackupSettings>): void {
    const { auto, keep, interval } = { ...this.settings, ...change }
    AUTO_BACKUP.set(auto)
    BACKUP_INTERVAL.set(interval)
    BACKUPS_KEPT.set(keep)
  }

  private async matchEngineOnLaunch(): Promise<void> {
    try {
      const engineSettings = await api.backupSettings()
      if (!getState(ENGINE_SETTINGS_ADOPTED)) {
        if (this.settingsAreDefault) this.setSettings(engineSettings)
        setState(ENGINE_SETTINGS_ADOPTED, 'true')
      }
      if (!sameJson(engineSettings, this.settings)) await api.setBackupSettings(this.settings)
    } catch (e) {
      this.error = (e as Error).message
    }
  }

  private async sendSettings(settings: BackupSettings, previous: BackupSettings): Promise<void> {
    try {
      await api.setBackupSettings(settings)
      const mayHavePruned = settings.keep < previous.keep
      if (mayHavePruned) this.list = await api.backupList()
    } catch (e) {
      this.error = (e as Error).message
    }
  }

  async create(): Promise<void> {
    if (this.busy) return
    this.busy = 'backup'
    this.error = null
    try {
      await api.backupCreate()
      await this.refresh()
    } catch (e) {
      this.error = (e as Error).message
    } finally {
      this.busy = null
    }
  }

  async remove(backup: Backup): Promise<void> {
    try {
      this.list = await api.backupDelete(backup.id)
    } catch (e) {
      this.error = (e as Error).message
    }
  }

  async restore(backup: Backup): Promise<boolean> {
    if (this.busy) return false
    this.busy = 'restore'
    this.error = null
    this.analysis.cancel()
    this.decks.ejectAll()
    try {
      const result = await api.backupRestore(backup.id)
      this.library.notify(`Restored the library from ${backupDate(backup)}: ${result.tracks.toLocaleString()} tracks`)
      return true
    } catch (e) {
      this.error = (e as Error).message
      return false
    } finally {
      this.busy = null
      await this.library.load(true)
      await this.refresh()
    }
  }
}
