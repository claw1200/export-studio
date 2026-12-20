<script lang="ts">
  import type { BrowserPreview } from '$lib/browserPreview.svelte'
  import RowIcon from './RowIcon.svelte'

  let { collected, preview }: { collected: boolean; preview: BrowserPreview | undefined } = $props()

  const STARS = [
    { key: 'memory' as const, color: '#ff3b3b', label: 'Memory cue' },
    { key: 'hot' as const, color: '#2ee56b', label: 'Hot cue' },
    { key: 'phrase' as const, color: '#c084fc', label: 'Phrase analysis' }
  ]

  const shown = $derived(STARS.filter((star) => preview?.[star.key]))
  const labels = $derived(shown.map((star) => star.label).join(', '))
</script>

{#if !collected}
  <span class="text-faint" title="Not in the collection" aria-label="Not in the collection">
    <RowIcon name="x" class="size-[1.12em]" />
  </span>
{:else if shown.length}
  <!-- In a narrow column the stars shrink their boxes and overlap; the last one always shows whole. -->
  <span class="flex max-w-full min-w-0 items-center gap-0.5" aria-label={labels} title={labels}>
    {#each shown as star (star.key)}
      <span class="inline-flex min-w-[0.36em] shrink last:shrink-0" style:color={star.color} aria-hidden="true">
        <RowIcon name="star" class="size-[1.12em] shrink-0 fill-current" strokeWidth={0} />
      </span>
    {/each}
  </span>
{/if}
