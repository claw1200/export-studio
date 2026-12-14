<script lang="ts" generics="Id extends string">
  import type { Choice } from './choice'
  import ChoiceButtons from './ChoiceButtons.svelte'
  import ChoiceMenu from './ChoiceMenu.svelte'

  let {
    label,
    options,
    current,
    onpick,
    fillWidth = false
  }: { label: string; options: Choice<Id>[]; current: Id; onpick: (id: Id) => void; fillWidth?: boolean } = $props()

  const MAX_BUTTON_CHOICES = 3
</script>

{#if options.length > MAX_BUTTON_CHOICES}
  <ChoiceMenu {label} {options} {current} {onpick} {fillWidth} />
{:else}
  <ChoiceButtons {label} {options} {current} {onpick} {fillWidth} />
{/if}
