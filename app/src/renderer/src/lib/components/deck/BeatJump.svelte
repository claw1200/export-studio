<script lang="ts">
  import { ChevronLeft, ChevronRight } from '@lucide/svelte'
  import { getPlayer } from '$lib/deck/context'
  import { useShortcut } from '$lib/deck/shortcut'
  import { DEFAULT_BEAT_JUMP } from '$lib/deck/transport'
  import { formatBeatLength } from '$lib/format'
  import DragReadout from './DragReadout.svelte'
  import { stepperFrame, stepperSideButton } from './stepper'

  const player = getPlayer()
  const shortcut = useShortcut()
  const size = $derived(player.beatJumpSize)
  const distance = $derived(formatBeatLength(size))
  const disabled = $derived(!player.playable)
  const tooltip = $derived(
    `Beat jump: ${distance}. Drag up or down to change it. Click to go back to ${formatBeatLength(DEFAULT_BEAT_JUMP)}.`
  )
</script>

{#snippet jumpButton(direction: -1 | 1)}
  {@const label = direction < 0 ? `Jump back ${distance}` : `Jump forward ${distance}`}
  <button
    class={stepperSideButton}
    {disabled}
    aria-label={label}
    title="{label}{shortcut(direction < 0 ? 'deck.beatJumpBack' : 'deck.beatJumpForward')}"
    onclick={() => player.beatJump(direction)}
  >
    {#if direction < 0}<ChevronLeft class="size-3" />{:else}<ChevronRight class="size-3" />{/if}
  </button>
{/snippet}

<div class={[stepperFrame(disabled), 'w-[96px]']}>
  {@render jumpButton(-1)}
  <DragReadout
    name="Jump"
    text={String(size)}
    edited={size !== DEFAULT_BEAT_JUMP}
    {tooltip}
    ariaLabel="Beat jump {distance}"
    {disabled}
    onstep={(steps) => player.stepBeatJumpSize(steps)}
    onclick={() => player.resetBeatJumpSize()}
  />
  {@render jumpButton(1)}
</div>
