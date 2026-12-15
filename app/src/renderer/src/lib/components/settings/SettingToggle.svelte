<script lang="ts">
  import SettingText from './SettingText.svelte'
  import SwitchTrack from './SwitchTrack.svelte'

  let { label, description, on, onflip }: { label: string; description: string; on: boolean; onflip: () => void } =
    $props()
</script>

<button
  type="button"
  class="flex w-full items-start gap-3 rounded-md px-2 py-2 text-left enabled:hover:bg-hover"
  role="switch"
  aria-checked={on}
  onclick={onflip}
>
  <SettingText {label} {description} />
  <span class="mt-0.5"><SwitchTrack {on} /></span>
</button>
