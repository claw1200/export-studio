<script lang="ts">
  import RowIcon from './RowIcon.svelte'

  let { playing }: { playing: boolean } = $props()
</script>

<RowIcon name="audio-lines" class={['ml-auto size-[1.12em] text-accent', playing && 'animate-pulse']} />
