<script lang="ts">
  let { on }: { on: boolean } = $props()
</script>

<span
  class={['relative block h-[18px] w-8 shrink-0 rounded-full transition-colors', on ? 'bg-accent' : 'bg-line']}
  aria-hidden="true"
>
  <span
    class={[
      'absolute top-0.5 left-0.5 size-3.5 rounded-full shadow transition-transform',
      on ? 'translate-x-3.5 bg-on-accent' : 'bg-fg'
    ]}
  ></span>
</span>
