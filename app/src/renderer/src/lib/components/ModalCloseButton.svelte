<script lang="ts">
  import { ArrowLeft, X } from '@lucide/svelte'
  import { getModal } from '$lib/modalStack.svelte'

  const modal = getModal()
  const label = $derived(modal.overAnother ? 'Back' : 'Close')
  const Icon = $derived(modal.overAnother ? ArrowLeft : X)
</script>

<button
  type="button"
  class={[
    'grid size-7 shrink-0 place-items-center rounded-md text-faint hover:bg-hover hover:text-fg disabled:opacity-40',
    modal.overAnother && 'order-first -ml-1.5'
  ]}
  aria-label={label}
  title={label}
  disabled={modal.locked}
  onclick={() => modal.close()}
>
  <Icon class="size-4" />
</button>
