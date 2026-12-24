<script lang="ts">
  import type { Snippet } from 'svelte'
  import { ChevronRight, Plus } from '@lucide/svelte'

  let {
    title,
    open,
    ontoggle,
    add,
    onheadercontextmenu,
    onheaderdragover,
    onheaderdragleave,
    children
  }: {
    title: string
    open: boolean
    ontoggle: () => void
    add?: { label: string; onclick: (e: MouseEvent) => void }
    onheadercontextmenu?: (e: MouseEvent) => void
    onheaderdragover?: (e: DragEvent) => void
    onheaderdragleave?: (e: DragEvent) => void
    children: Snippet
  } = $props()
</script>

<div class="mt-4">
  <div class="group/section flex items-center pr-1" role="presentation" oncontextmenu={onheadercontextmenu}>
    <button
      class="flex flex-1 items-center gap-1 px-2 pb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase hover:text-muted"
      onclick={ontoggle}
      ondragover={onheaderdragover}
      ondragleave={onheaderdragleave}
    >
      <ChevronRight class={['size-3 transition-transform', open && 'rotate-90']} />
      {title}
    </button>
    {#if add}
      <button
        class="-mt-1 grid size-5 place-items-center rounded text-faint opacity-0 group-hover/section:opacity-100 hover:bg-hover hover:text-fg focus-visible:opacity-100"
        aria-label={add.label}
        title={add.label}
        onclick={add.onclick}
      >
        <Plus class="size-3.5" />
      </button>
    {/if}
  </div>
  {#if open}
    {@render children()}
  {/if}
</div>
