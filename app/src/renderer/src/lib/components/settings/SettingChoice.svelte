<script lang="ts" generics="Id extends string">
  import type { Choice } from './choice'
  import ChoiceButtons from './ChoiceButtons.svelte'
  import SettingText from './SettingText.svelte'

  let {
    label,
    description,
    options,
    current,
    onpick
  }: { label: string; description: string; options: Choice<Id>[]; current: Id; onpick: (id: Id) => void } = $props()
</script>

<div class="flex items-start gap-3 rounded-md px-2 py-2">
  <SettingText {label} {description} />
  <ChoiceButtons {label} {options} {current} {onpick} />
</div>
