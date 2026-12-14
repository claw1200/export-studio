<script lang="ts">
  import type { Snippet } from 'svelte'

  let { label, value, children }: { label: string; value?: string; children: Snippet } = $props()
</script>

<div class="flex flex-col gap-1.5">
  <div class="flex items-baseline justify-between text-[11px]">
    <span class="font-medium text-muted">{label}</span>
    {#if value}<span class="font-mono text-faint tabular-nums">{value}</span>{/if}
  </div>
  {@render children()}
</div>
