<script lang="ts">
  import type { Snippet } from 'svelte'
  import Modal from './Modal.svelte'

  let {
    title,
    message,
    confirmLabel,
    danger = false,
    onconfirm,
    onclose,
    children
  }: {
    title: string
    message: string
    confirmLabel: string
    danger?: boolean
    onconfirm: () => void
    onclose: () => void
    children?: Snippet
  } = $props()
</script>

<Modal label={title} class="w-[380px]" {onclose}>
  <form
    method="dialog"
    class="p-5"
    onsubmit={(e) => {
      if (e.submitter?.getAttribute('value') === 'confirm') onconfirm()
    }}
  >
    <h2 class="text-[13.5px] font-semibold">{title}</h2>
    <p class="mt-1.5 text-[12.5px] leading-relaxed text-muted">{message}</p>
    {@render children?.()}
    <div class="mt-5 flex justify-end gap-2">
      <button value="cancel" class="h-7 rounded-md px-3 text-[12.5px] text-muted hover:bg-hover hover:text-fg">
        Cancel
      </button>
      <button
        value="confirm"
        class={[
          'h-7 px-3 text-[12.5px]',
          danger ? 'rounded-md bg-danger/90 font-medium text-bg hover:bg-danger' : 'primary-button'
        ]}
      >
        {confirmLabel}
      </button>
    </div>
  </form>
</Modal>
