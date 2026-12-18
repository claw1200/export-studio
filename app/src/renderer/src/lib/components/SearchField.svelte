<script lang="ts">
  import { Search, X } from '@lucide/svelte'

  let {
    text = $bindable(),
    input = $bindable(),
    placeholder,
    disabled = false,
    onenter,
    onclear
  }: {
    text: string
    input?: HTMLInputElement
    placeholder: string
    disabled?: boolean
    onenter?: () => void
    onclear?: () => void
  } = $props()

  function clear(): void {
    text = ''
    onclear?.()
  }
</script>

<div class="relative w-full">
  <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
  <input
    bind:this={input}
    bind:value={text}
    type="search"
    {placeholder}
    aria-label={placeholder}
    {disabled}
    spellcheck="false"
    class="h-7 w-full rounded-md border border-line bg-surface pr-7 pl-8 text-[12.5px] text-fg placeholder:text-faint focus:border-accent/60 disabled:opacity-50 [&::-webkit-search-cancel-button]:hidden"
    onkeydown={(e) => {
      if (e.isComposing) return
      if (e.key === 'Enter') onenter?.()
      if (e.key === 'Escape') {
        clear()
        e.currentTarget.blur()
      }
    }}
  />
  {#if text}
    <button
      class="absolute top-1/2 right-1.5 grid size-5 -translate-y-1/2 place-items-center rounded text-faint hover:bg-hover hover:text-fg"
      onclick={clear}
      aria-label="Clear search"
    >
      <X class="size-3" />
    </button>
  {/if}
</div>
