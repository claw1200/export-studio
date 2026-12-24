<script lang="ts">
  import { flushSync } from 'svelte'

  let ghost = $state<HTMLDivElement>()
  let label = $state('')

  export function showFor(transfer: DataTransfer, text: string): void {
    label = text
    flushSync()
    if (ghost) transfer.setDragImage(ghost, -12, -8)
  }
</script>

<div
  bind:this={ghost}
  class="pointer-events-none fixed -top-20 left-0 max-w-64 truncate rounded-md border border-line bg-raised px-2.5 py-1 text-[12px] font-medium text-fg"
  aria-hidden="true"
>
  {label}
</div>
