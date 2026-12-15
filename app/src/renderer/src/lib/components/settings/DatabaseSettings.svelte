<script lang="ts">
  import { DatabaseBackup, FolderOpen, LoaderCircle } from '@lucide/svelte'
  import { INTERVAL_CHOICES, KEEP_CHOICES } from '$lib/backups.svelte'
  import { getApp } from '$lib/context'
  import { ARTIST_SEPARATOR, DEFAULT_LIBRARY_PREFS, IMPORT_ARTWORK, WRITE_FILE_TAGS } from '$lib/library.svelte'
  import type { BackupProgress } from '$lib/types'
  import type { ArtistSeparator } from '../../../../../preload/engine'
  import ProgressBar from '../ProgressBar.svelte'
  import type { Choice } from './choice'
  import { allOf, setting } from './resettable'
  import SavedBackups from './SavedBackups.svelte'
  import SettingChoice from './SettingChoice.svelte'
  import SettingsGroup from './SettingsGroup.svelte'
  import SettingsPage from './SettingsPage.svelte'
  import SettingToggle from './SettingToggle.svelte'

  let { title }: { title: string } = $props()

  const { library, backups } = getApp()

  const KEEP: Choice[] = KEEP_CHOICES.map((n) => ({ id: String(n), label: String(n) }))
  const ARTIST_SEPARATORS: Choice<ArtistSeparator>[] = [
    { id: 'semicolon', label: 'Semicolon' },
    { id: 'space', label: 'Space' }
  ]
  const INTERVAL: Choice[] = INTERVAL_CHOICES.map((c) => ({ id: String(c.hours), label: c.label }))

  const defaults = allOf(
    setting(
      () => library.importArtwork,
      DEFAULT_LIBRARY_PREFS.importArtwork,
      (on) => library.setImportArtwork(on)
    ),
    setting(
      () => library.writeFileTags,
      DEFAULT_LIBRARY_PREFS.writeFileTags,
      (on) => library.setWriteFileTags(on)
    ),
    setting(
      () => library.artistSeparator,
      DEFAULT_LIBRARY_PREFS.artistSeparator,
      (separator) => library.setArtistSeparator(separator)
    ),
    { isDefault: () => backups.settingsAreDefault, reset: () => void backups.resetSettings() }
  )

  function progressLabel(p: BackupProgress): string {
    const count = p.total ? ` ${p.done ?? 0} of ${p.total} files` : ''
    if (p.stage === 'checking') return p.reason === 'restore' ? 'Checking the backup…' : 'Checking the library…'
    if (p.stage === 'extracting') return `Restoring${count}`
    return `Saving${count}`
  }
</script>

<SettingsPage {title} {defaults}>
  <SettingsGroup title="Files">
    <SettingToggle
      label={IMPORT_ARTWORK.label}
      description={IMPORT_ARTWORK.description}
      on={library.importArtwork}
      onflip={() => library.setImportArtwork(!library.importArtwork)}
    />
    <SettingToggle
      label={WRITE_FILE_TAGS.label}
      description={WRITE_FILE_TAGS.description}
      on={library.writeFileTags}
      onflip={() => library.setWriteFileTags(!library.writeFileTags)}
    />
    <SettingChoice
      label={ARTIST_SEPARATOR.label}
      description={ARTIST_SEPARATOR.description}
      options={ARTIST_SEPARATORS}
      current={library.artistSeparator}
      onpick={(separator) => library.setArtistSeparator(separator)}
    />
  </SettingsGroup>

  <SettingsGroup title="Backups">
    <SettingToggle
      label="Automatic backups"
      description="Back up when you unlock editing, and periodically, if anything changed."
      on={backups.settings.auto}
      onflip={() => void backups.setSettings({ auto: !backups.settings.auto })}
    />
    <SettingChoice
      label="Minimum time between backups"
      description="Skip a backup if a newer one exists."
      options={INTERVAL}
      current={String(backups.settings.interval)}
      onpick={(id) => void backups.setSettings({ interval: Number(id) })}
    />
    <SettingChoice
      label="Keep"
      description="Automatic backups to keep. Manual backups stay."
      options={KEEP}
      current={String(backups.settings.keep)}
      onpick={(id) => void backups.setSettings({ keep: Number(id) })}
    />
    <p class="px-2 pt-1 text-[11px] leading-snug text-faint">
      Backups hold the rekordbox database, playlists, cues, beatgrids, waveforms and artwork. Audio files are not backed
      up.
    </p>

    <div class="mt-5 flex items-center gap-2 px-2">
      <button
        class="flex h-7 items-center gap-1.5 primary-button px-3 text-[12px] disabled:pointer-events-none"
        disabled={!!backups.busy}
        onclick={() => void backups.create()}
      >
        <DatabaseBackup class="size-3.5" />
        Back up now
      </button>
      <button
        class="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-40"
        disabled={!backups.list.length}
        onclick={() => backups.list[0] && void window.api.showItemInFolder(backups.list[0].path)}
      >
        <FolderOpen class="size-3.5" />
        Show backups folder
      </button>
      {#if backups.progress}
        {@const p = backups.progress}
        <span class="ml-auto flex min-w-0 items-center gap-2 text-[11px] text-muted" role="status">
          <LoaderCircle class="size-3 shrink-0 animate-spin text-accent" />
          <span class="truncate">{progressLabel(p)}</span>
          {#if p.total}
            <ProgressBar fraction={(p.done ?? 0) / p.total} label={progressLabel(p)} />
          {/if}
        </span>
      {/if}
    </div>

    {#if backups.error}
      <p class="mx-2 mt-3 rounded-md border border-warn/60 bg-warn/10 px-2 py-1.5 text-[11.5px] text-warn">
        {backups.error}
      </p>
    {/if}
  </SettingsGroup>

  <SettingsGroup title="Saved backups">
    <SavedBackups />
  </SettingsGroup>
</SettingsPage>
