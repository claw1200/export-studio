<script lang="ts" generics="Id extends string">
  import type { Choice } from './choice'

  let {
    label,
    options,
    current,
    onpick,
    fillWidth = false
  }: { label: string; options: Choice<Id>[]; current: Id; onpick: (id: Id) => void; fillWidth?: boolean } = $props()
</script>

<div
  class={[
    'flex shrink-0 rounded-md border border-line bg-bg p-0.5 text-[11px] font-semibold tabular-nums',
    fillWidth && 'w-full'
  ]}
  role="radiogroup"
  aria-label={label}
>
  {#each options as o (o.id)}
    <button
      type="button"
      class={[
        'rounded px-2 py-1',
        fillWidth && 'flex-1',
        current === o.id ? 'bg-raised text-fg' : 'text-faint hover:text-muted'
      ]}
      role="radio"
      aria-checked={current === o.id}
      onclick={() => onpick(o.id)}
    >
      {o.label}
    </button>
  {/each}
</div>
