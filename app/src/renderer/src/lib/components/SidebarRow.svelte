<script lang="ts">
  import type { Component } from 'svelte'
  import type { HTMLButtonAttributes } from 'svelte/elements'

  let {
    icon: Icon,
    label,
    active,
    accentIcon = false,
    count,
    dropTarget = false,
    ...button
  }: Omit<HTMLButtonAttributes, 'class' | 'children'> & {
    icon: Component<{ class?: string }>
    label: string
    active: boolean
    accentIcon?: boolean
    count?: number
    dropTarget?: boolean
  } = $props()
</script>

<button
  {...button}
  class={[
    'flex h-7 w-full shrink-0 items-center gap-1.5 rounded-md px-2 text-left text-[12.5px]',
    dropTarget
      ? 'bg-accent-soft text-fg ring-1 ring-accent/70 ring-inset'
      : active
        ? 'selected-row'
        : 'text-muted hover:bg-hover hover:text-fg'
  ]}
>
  <Icon class="size-3.5 shrink-0 {accentIcon ? 'text-accent' : 'text-faint'}" />
  <span class="min-w-0 flex-1 truncate">{label}</span>
  {#if count != null}
    <span class="tabular text-[11px] text-faint">{count}</span>
  {/if}
</button>
