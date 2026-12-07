<script lang="ts">
  import { ExternalLink, FolderOpen, RefreshCw, Save } from '@lucide/svelte'
  import { settingsFileEditor } from '$lib/settingsEditor'
  import SettingsPage from './SettingsPage.svelte'

  let { title }: { title: string } = $props()

  let file = $state<{ path: string; text: string } | null>(null)
  let savedText = $state('')
  let draft = $state('')
  let problem = $state<string | null>(null)
  const edited = $derived(file !== null && draft !== savedText)

  async function reload(): Promise<void> {
    file = await window.api.readSettingsFile()
    savedText = draft = file.text
    problem = null
  }

  async function save(): Promise<void> {
    const text = draft
    problem = await window.api.applySettingsFile(text)
    if (!problem) savedText = text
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
      <div
        class="min-h-0 flex-1 overflow-hidden rounded-md border border-line-soft"
        {@attach settingsFileEditor(file.text, (text) => (draft = text))}
      ></div>
      <div class="flex min-h-7 items-center gap-2 text-[11.5px]">
        {#if problem}
          <p class="min-w-0 flex-1 text-danger" role="alert">{problem}</p>
        {:else}
          <p class="min-w-0 flex-1 text-faint">Setting overrides for this file.</p>
        {/if}
        {@render toolButton('Reload from disk', RefreshCw, () => void reload())}
        <button
          class="flex h-7 shrink-0 items-center gap-1.5 primary-button px-3 text-[12px] disabled:pointer-events-none"
          disabled={!edited}
          onclick={() => void save()}
        >
          <Save class="size-3.5" />
          Save
        </button>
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
