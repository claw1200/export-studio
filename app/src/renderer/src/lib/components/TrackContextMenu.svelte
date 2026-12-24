<script lang="ts">
  import { api } from '$lib/api'
  import { browserPreviews } from '$lib/browserPreview.svelte'
  import { getApp } from '$lib/context'
  import { cueSortsName } from '$lib/cueMenu'
  import { ipcErrorMessage } from '$lib/ipcError'
  import { chordLabel } from '$lib/keymap'
  import { menuAt, SEPARATOR, tidy, type MenuRequest } from '$lib/menu'
  import type { TrackActions } from '$lib/modes/types'
  import { fileMenu, trackMenu, type TrackMenuShortcut } from '$lib/trackMenu'
  import type { Track } from '$lib/types'
  import type { CueSort } from '../../../../preload/autoCue'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import ContextMenu from './ContextMenu.svelte'

  let { actions }: { actions: TrackActions } = $props()

  const { library, decks, keybinds, autoCue } = getApp()
  const trashName = window.api.platform === 'win32' ? 'Recycle Bin' : 'Trash'

  let menu = $state<MenuRequest | null>(null)
  let deletingFiles = $state<Track[] | null>(null)
  let clearingCues = $state<{ tracks: Track[]; sorts: CueSort[] } | null>(null)

  export function open(e: MouseEvent, tracks: Track[]): void {
    const loose = tracks.filter((item) => item.collected === false)
    const owned = tracks.filter((item) => item.collected !== false)
    if (owned.length) void library.loadPlaylistContents()
    const exportZip = (): void => void library.exportTracksZip(library.sourceTitle, tracks)
    // Read lazily, so playlist membership icons appear once the contents load.
    menu = menuAt(e, loose.length && !owned.length ? 'File' : 'Track', () =>
      tidy([
        ...(owned.length
          ? trackMenu(library, decks, owned, {
              ...actions,
              autoCue: (chosen, sort) => void autoCue.run(chosen, sort),
              clearCues: (chosen, sorts) => (clearingCues = { tracks: chosen, sorts }),
              exportZip,
              shortcut
            })
          : []),
        owned.length > 0 && loose.length > 0 && SEPARATOR,
        ...(loose.length
          ? fileMenu(
              library,
              decks,
              loose,
              {
                importFiles: (paths, playlistId) => void library.importFiles(paths, playlistId),
                deleteFiles: (files) => (deletingFiles = files),
                exportZip: owned.length ? undefined : exportZip
              },
              owned.length === 0
            )
          : [])
      ])
    )
  }

  function shortcut(id: TrackMenuShortcut): string | undefined {
    const chord = keybinds.bindings[id][0]
    return chord ? chordLabel(chord) : undefined
  }

  async function clearCues(tracks: Track[], sorts: CueSort[]): Promise<void> {
    try {
      const cleared = await api.clearCues(
        tracks.map((track) => track.id),
        sorts
      )
      for (const { id, cues } of cleared) {
        browserPreviews.noteCues(id, cues)
        decks.refreshTrack(id)
      }
      if (cleared.length > 1) library.notify(`Cleared ${cueSortsName(sorts)} from ${cleared.length} tracks`)
    } catch (err) {
      library.notify(ipcErrorMessage(err), 'error')
    }
  }

  async function trashFiles(tracks: Track[]): Promise<void> {
    const paths = tracks.map((track) => track.path).filter(Boolean)
    const failed = await window.api.trash(paths)
    const gone = new Set(failed)
    library.dropFiles(paths.filter((path) => !gone.has(path)))
    if (failed.length) {
      const files = failed.length === 1 ? 'one file' : `${failed.length} files`
      library.notify(`Couldn’t move ${files} to the ${trashName}`, 'error')
    }
  }
</script>

{#if menu}
  <ContextMenu {menu} onclose={() => (menu = null)} />
{/if}

{#if clearingCues}
  {@const { tracks, sorts } = clearingCues}
  {@const name = cueSortsName(sorts)}
  <ConfirmDialog
    title={`Clear ${name}`}
    message={`Delete all ${name} from ${tracks.length === 1 ? `“${tracks[0].title}”` : `${tracks.length} tracks`}? This can’t be undone.`}
    confirmLabel={`Clear ${name}`}
    danger
    onconfirm={() => void clearCues(tracks, sorts)}
    onclose={() => (clearingCues = null)}
  />
{/if}

{#if deletingFiles}
  {@const files = deletingFiles}
  <ConfirmDialog
    title={files.length === 1 ? 'Delete file' : 'Delete files'}
    message={files.length === 1
      ? `Move “${files[0].title}” to the ${trashName}? This file is not in the collection.`
      : `Move ${files.length} files to the ${trashName}? They are not in the collection.`}
    confirmLabel={`Move to ${trashName}`}
    danger
    onconfirm={() => void trashFiles(files)}
    onclose={() => (deletingFiles = null)}
  />
{/if}
