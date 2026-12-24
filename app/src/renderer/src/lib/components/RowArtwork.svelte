<script lang="ts">
  import RowIcon from './RowIcon.svelte'

  let { src, fillsCell }: { src: string | null; fillsCell: boolean } = $props()
</script>

{#if src}
  <img
    {src}
    alt=""
    loading="lazy"
    decoding="async"
    draggable="false"
    class={fillsCell
      ? 'absolute inset-0 size-full object-cover object-top'
      : 'aspect-square h-full shrink-0 bg-raised object-cover'}
  />
{:else}
  <span
    class={[
      'grid place-items-center bg-raised text-faint',
      fillsCell ? 'absolute inset-0' : 'aspect-square h-full shrink-0'
    ]}
  >
    <RowIcon name="music" class="size-[1.12em]" />
  </span>
{/if}
