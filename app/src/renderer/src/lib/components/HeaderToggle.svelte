<script lang="ts">
  import type { Component, Snippet } from 'svelte'

  let {
    label,
    icon: Icon,
    on,
    title,
    onflip,
    quickSettings
  }: {
    label: string
    icon: Component<{ class?: string }>
    on: boolean
    title: string
    onflip: () => void
    /** Opened by right-clicking the toggle. */
    quickSettings?: Snippet
  } = $props()

  let open = $state(false)
  let root: HTMLElement | undefined = $state()

  function openQuickSettings(e: MouseEvent): void {
    if (!quickSettings) return
    e.preventDefault()
    open = !open
  }
</script>

<svelte:window
  onpointerdown={(e) => {
    if (open && !(e.target instanceof Node && root?.contains(e.target))) open = false
  }}
  onkeydown={(e) => {
    if (open && e.key === 'Escape') open = false
  }}
/>

<div bind:this={root} class="no-drag relative">
  <button
    class={[
      'flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium',
      on ? 'bg-accent-soft text-accent hover:bg-accent/25' : 'text-faint hover:bg-hover hover:text-muted'
    ]}
    onclick={() => {
      open = false
      onflip()
    }}
    oncontextmenu={openQuickSettings}
    aria-pressed={on}
    aria-haspopup={quickSettings ? 'dialog' : undefined}
    aria-expanded={quickSettings ? open : undefined}
    title={quickSettings ? `${title}. Right-click for settings.` : title}
  >
    <Icon class="size-3" />
    {label}
  </button>

  {#if open && quickSettings}
    <div
      class="absolute top-[calc(100%+7px)] right-0 z-40 flex w-56 flex-col gap-2.5 rounded-lg border border-line bg-raised p-2.5 shadow-xl shadow-black/50"
      role="dialog"
      aria-label="{label} settings"
    >
      <span class="absolute -top-[6px] right-4 size-2.5 rotate-45 border-t border-l border-line bg-raised"></span>
      {@render quickSettings()}
    </div>
  {/if}
</div>
