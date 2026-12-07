<script lang="ts">
  import { ExternalLink, FolderOpen, RefreshCw, Save } from '@lucide/svelte'
  import { readOnlySettingsView, settingsFileEditor } from '$lib/settingsEditor'
  import { defaultSettingsText } from '$lib/settingsFile'
  import type { Choice } from './choice'
  import SettingsPage from './SettingsPage.svelte'

  let { title }: { title: string } = $props()

  type View = 'yours' | 'defaults'
  const VIEWS: Choice<View>[] = [
    { id: 'yours', label: 'Your settings' },
    { id: 'defaults', label: 'Defaults' }
  ]

  let view = $state<View>('yours')
  let file = $state<{ path: string; text: string } | null>(null)
  let draft = $state('')
  let problem = $state<string | null>(null)
  const edited = $derived(file !== null && draft !== file.text)

  async function reload(): Promise<void> {
    file = await window.api.readSettingsFile()
    draft = file.text
    problem = null
  }

  async function applyAndReload(): Promise<void> {
    problem = await window.api.applySettingsFile(draft)
  }

  async function openInDefaultApp(): Promise<void> {
    problem = (await window.api.openSettingsFile()) || null
  }

  void reload()
</script>

<SettingsPage {title}>
  {#snippet headerTools()}
    {#if file}
      {@const path = file.path}
      {@render toolButton('Open in default app', ExternalLink, () => void openInDefaultApp())}
      {@render toolButton('Show in folder', FolderOpen, () => void window.api.showItemInFolder(path))}
    {/if}
  {/snippet}

  {#if file}
    <div class="flex h-full flex-col gap-2">
      <div class="flex items-center gap-3">
        <div
          class="flex shrink-0 rounded-md border border-line bg-bg p-0.5 text-[11px] font-semibold"
          role="radiogroup"
          aria-label="Shown file"
        >
          {#each VIEWS as v (v.id)}
            <button
              class={['rounded px-2 py-1', view === v.id ? 'bg-raised text-fg' : 'text-faint hover:text-muted']}
              role="radio"
              aria-checked={view === v.id}
              onclick={() => (view = v.id)}
            >
              {v.label}
            </button>
          {/each}
        </div>
        <p class="min-w-0 truncate font-mono text-[11px] text-faint select-text" title={file.path}>{file.path}</p>
      </div>
      <div
        class={['min-h-0 flex-1 overflow-hidden rounded-md border border-line-soft', view !== 'yours' && 'hidden']}
        {@attach settingsFileEditor(file.text, (text) => (draft = text))}
      ></div>
      <div
        class={['min-h-0 flex-1 overflow-hidden rounded-md border border-line-soft', view !== 'defaults' && 'hidden']}
        {@attach readOnlySettingsView(defaultSettingsText())}
      ></div>
      <div class="flex min-h-7 items-center gap-2 text-[11.5px]">
        {#if problem}
          <p class="min-w-0 flex-1 text-danger" role="alert">{problem}</p>
        {:else if view === 'defaults'}
          <p class="min-w-0 flex-1 text-faint">
            Read only. Settings left out of your file use these values, including new defaults in later versions.
          </p>
        {:else}
          <p class="min-w-0 flex-1 text-faint">
            Lists only what you changed. Saving reloads the window so every setting picks up the change.
          </p>
        {/if}
        {#if view === 'yours'}
          {@render toolButton('Reload from disk', RefreshCw, () => void reload())}
          <button
            class="flex h-7 shrink-0 items-center gap-1.5 primary-button px-3 text-[12px] disabled:pointer-events-none"
            disabled={!edited}
            onclick={() => void applyAndReload()}
          >
            <Save class="size-3.5" />
            Save and reload
          </button>
        {/if}
      </div>
    </div>
  {/if}
</SettingsPage>

{#snippet toolButton(label: string, Icon: typeof Save, onclick: () => void)}
  <button
    class="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-hover hover:text-fg"
    {onclick}
  >
    <Icon class="size-3.5" />
    {label}
  </button>
{/snippet}
