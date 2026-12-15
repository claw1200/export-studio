<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { ClassValue } from 'svelte/elements'
  import { getApp } from '$lib/context'
  import { modalStack, setModal } from '$lib/modalStack.svelte'

  let {
    label,
    class: className,
    locked = false,
    onclose,
    children
  }: {
    label: string
    class?: ClassValue
    locked?: boolean
    onclose: () => void
    children: Snippet
  } = $props()

  const { keybinds } = getApp()

  let dialog = $state<HTMLDialogElement>()
  const overAnother = $derived(modalStack.isOverAnother(dialog))
  const behindAnother = $derived(modalStack.isBehindAnother(dialog))

  setModal({
    get overAnother() {
      return overAnother
    },
    get locked() {
      return locked
    },
    close: () => dialog?.close()
  })

  function open(modal: HTMLDialogElement): () => void {
    const resumeKeybinds = keybinds.suspend()
    modalStack.push(modal)
    modal.showModal()
    return () => {
      modalStack.remove(modal)
      resumeKeybinds()
    }
  }

  async function exitTransition(modal: HTMLDialogElement): Promise<void> {
    const ownTransitions = modal
      .getAnimations({ subtree: true })
      .filter(({ effect }) => effect instanceof KeyframeEffect && effect.target === modal)
    await Promise.allSettled(ownTransitions.map((transition) => transition.finished))
  }
</script>

<dialog
  bind:this={dialog}
  {@attach open}
  class={[
    'no-drag m-auto max-h-[calc(100vh-48px)] max-w-[calc(100vw-48px)] rounded-xl border border-line bg-surface p-0 text-fg shadow-2xl shadow-black/60',
    { 'over-another': overAnother, 'behind-another': behindAnother },
    className
  ]}
  aria-label={label}
  onclose={async (e) => {
    const modal = e.currentTarget
    await exitTransition(modal)
    if (modal.isConnected) onclose()
  }}
  oncancel={(e) => {
    if (locked && e.target === e.currentTarget) e.preventDefault()
  }}
  onclick={(e) => {
    if (!locked && e.target === e.currentTarget) e.currentTarget.close()
  }}
>
  {@render children()}
</dialog>

<style>
  dialog {
    --enter: 160ms ease-out;
    --exit-time: 120ms;
    --exit: var(--exit-time) ease-in;

    /* A closed dialog loses its modal position, and would jump while it fades out. */
    position: fixed;
    inset: 0;

    /* A nested modal would otherwise inherit "none" from the modal behind it. */
    pointer-events: auto;
  }

  dialog,
  dialog::backdrop {
    opacity: 0;
    transition:
      opacity var(--exit),
      scale var(--exit),
      display var(--exit) allow-discrete,
      overlay var(--exit) allow-discrete;
  }

  dialog {
    scale: 0.97;
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 0.6);
  }

  dialog[open]:not(.behind-another),
  dialog[open]::backdrop {
    opacity: 1;
    transition:
      opacity var(--enter),
      scale var(--enter);
  }

  dialog[open]:not(.behind-another) {
    scale: none;
  }

  @starting-style {
    dialog[open]:not(.behind-another),
    dialog[open]::backdrop {
      opacity: 0;
    }

    dialog[open]:not(.behind-another) {
      scale: 0.97;
    }
  }

  dialog.behind-another,
  dialog:not([open]) {
    pointer-events: none;
  }

  dialog.over-another[open] {
    transition-delay: var(--exit-time);
  }

  dialog.over-another::backdrop {
    background: transparent;
  }

  @media (prefers-reduced-motion: reduce) {
    dialog,
    dialog::backdrop {
      --enter: 0s;
      --exit-time: 0s;
    }
  }
</style>
