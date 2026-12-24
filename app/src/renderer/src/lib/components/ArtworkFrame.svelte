<script lang="ts">
  import { Music } from '@lucide/svelte'

  let { src }: { src: string | null } = $props()
</script>

<div class="aspect-square w-full overflow-hidden rounded-lg bg-raised shadow-xl shadow-black/40">
  {#if src}
    <img {src} alt="" class="size-full object-cover" draggable="false" />
  {:else}
    <div class="grid size-full place-items-center text-faint"><Music class="size-10" /></div>
  {/if}
</div>
