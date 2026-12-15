<script lang="ts">
  import { getApp } from '$lib/context'
  import { ABOUT, SECTIONS, type SectionInfo, type SettingsSection } from './sections'
  import Modal from '../Modal.svelte'

  let { initialSection = 'general', onclose }: { initialSection?: SettingsSection; onclose: () => void } = $props()

  const { backups } = getApp()

  // svelte-ignore state_referenced_locally
  let section = $state<SettingsSection>(initialSection)
  const current = $derived([...SECTIONS, ABOUT].find((s) => s.id === section) ?? SECTIONS[0])

  void backups.refresh()
</script>

<Modal label="Settings" class="h-[600px] w-[780px] overflow-hidden" {onclose}>
  <div class="flex h-full">
    <nav class="flex w-48 shrink-0 flex-col gap-0.5 border-r border-line-soft bg-bg/50 p-3">
      <div class="px-2 pt-1 pb-3 text-[13px] font-semibold">Settings</div>
      {#each SECTIONS as s (s.id)}
        {@render navItem(s)}
      {/each}
      <div class="mt-auto border-t border-line-soft pt-2">
        {@render navItem(ABOUT)}
      </div>
    </nav>

    <current.page title={current.label} />
  </div>
</Modal>

{#snippet navItem(s: SectionInfo)}
  <button
    class={[
      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]',
      section === s.id ? 'bg-raised text-fg' : 'text-muted hover:bg-hover hover:text-fg'
    ]}
    aria-current={section === s.id ? 'page' : undefined}
    onclick={() => (section = s.id)}
  >
    <s.icon class="size-3.5" />
    {s.label}
  </button>
{/snippet}
