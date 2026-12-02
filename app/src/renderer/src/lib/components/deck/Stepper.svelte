<script lang="ts" module>
  export type Reading = { text: string; meaning: string; stepSize: string; onstep: (steps: number) => void }
</script>

<script lang="ts">
  import { Minus, Plus } from '@lucide/svelte'
  import { getApp } from '$lib/context'
  import { layerModifierName } from '$lib/keymap'
  import { layerModifierHeld } from '$lib/layerModifierHeld.svelte'
  import DragReadout from './DragReadout.svelte'
  import { stepperFrame, stepperSideButton } from './stepper'

  let {
    name,
    reading,
    modifiedReading,
    edited,
    title,
    disabled = false,
    onreset,
    class: className = ''
  }: {
    name: string
    reading: Reading
    modifiedReading: Reading
    edited: boolean
    title: string
    disabled?: boolean
    onreset: () => void
    class?: string
  } = $props()

  const asSentence = (text: string): string => text.replace(/\.?$/, '.')
  const { keybinds } = getApp()
  const shown = $derived(layerModifierHeld(keybinds.layerModifier) ? modifiedReading : reading)
  const tooltip = $derived(
    `${name}: ${asSentence(title)} Drag up or down to change it. Hold ${layerModifierName(keybinds.layerModifier)} to see and change ${modifiedReading.meaning}.`
  )
</script>

{#snippet stepButton(by: -1 | 1)}
  {@const direction = by < 0 ? 'down' : 'up'}
  <button
    class={stepperSideButton}
    {disabled}
    aria-label="{name} {direction}"
    title="{name} {direction} {shown.stepSize}"
    onclick={() => shown.onstep(by)}
  >
    {#if by < 0}<Minus class="size-3" />{:else}<Plus class="size-3" />{/if}
  </button>
{/snippet}

<div class={[stepperFrame(disabled), className]}>
  {@render stepButton(-1)}
  <DragReadout
    {name}
    text={shown.text}
    {edited}
    {tooltip}
    ariaLabel="{name} {reading.text}, {modifiedReading.text}"
    {disabled}
    onstep={shown.onstep}
    onclick={onreset}
  />
  {@render stepButton(1)}
</div>
