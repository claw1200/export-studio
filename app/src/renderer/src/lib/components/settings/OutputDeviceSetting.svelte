<script lang="ts">
  import { onMount } from 'svelte'
  import { getApp } from '$lib/context'
  import { ipcErrorMessage } from '$lib/ipcError'
  import type { Choice } from './choice'
  import SettingMenu from './SettingMenu.svelte'

  const { library, decks } = getApp()
  const output = decks.output

  const SYSTEM_DEFAULT = ''

  let connected = $state<string[]>([])
  const savedButMissing = $derived(
    output.deviceName && !connected.includes(output.deviceName) ? output.deviceName : null
  )
  const options = $derived<Choice[]>([
    { id: SYSTEM_DEFAULT, label: 'System default' },
    ...connected.map((name) => ({ id: name, label: name })),
    ...(savedButMissing ? [{ id: savedButMissing, label: `${savedButMissing} (not connected)` }] : [])
  ])

  onMount(async () => {
    connected = await window.audio.outputDevices()
  })

  async function pick(id: string): Promise<void> {
    try {
      await output.switchDevice(id === SYSTEM_DEFAULT ? null : id)
    } catch (err) {
      library.notify(ipcErrorMessage(err), 'error')
    }
  }
</script>

<SettingMenu
  label="Output device"
  description="Where the decks and preview play. Switching keeps every track playing."
  {options}
  current={output.deviceName ?? SYSTEM_DEFAULT}
  onpick={(id) => void pick(id)}
/>
