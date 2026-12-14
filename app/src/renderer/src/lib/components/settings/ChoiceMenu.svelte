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

<select
  class={[
    'h-7 shrink-0 rounded-md border border-line bg-bg px-2 text-[12px] text-fg',
    fillWidth ? 'w-full' : 'max-w-44'
  ]}
  aria-label={label}
  value={current}
  onchange={(e) => {
    onpick(e.currentTarget.value as Id)
    e.currentTarget.value = current
  }}
>
  {#each options as o (o.id)}
    <option value={o.id}>{o.label}</option>
  {/each}
</select>
