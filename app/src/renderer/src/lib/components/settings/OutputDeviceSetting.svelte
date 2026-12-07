<script lang="ts">
  import { onMount } from 'svelte'
  import { getApp } from '$lib/context'
  import { OUTPUT_DEVICE } from '$lib/deck/output.svelte'
  import { ipcErrorMessage } from '$lib/ipcError'
  import type { OutputDevice } from '../../../../../shared/engine'
  import type { Choice } from './choice'
  import SettingMenu from './SettingMenu.svelte'

  const { library, decks } = getApp()
  const output = decks.output

  const SYSTEM_DEFAULT = ''

  let connected = $state<OutputDevice[]>([])
  const chosenButUnplugged = $derived(
    output.device && !connected.some((device) => device.id === output.device?.id) ? output.device : null
  )
  const options = $derived<Choice[]>([
    { id: SYSTEM_DEFAULT, label: 'System default' },
    ...connected.map((device) => ({ id: device.id, label: device.name })),
    ...(chosenButUnplugged ? [{ id: chosenButUnplugged.id, label: `${chosenButUnplugged.name} (not connected)` }] : [])
  ])

  onMount(async () => {
    connected = await window.audio.outputDevices()
  })

  async function pick(id: string): Promise<void> {
    try {
      await output.switchDevice(connected.find((device) => device.id === id) ?? null)
    } catch (err) {
      library.notify(ipcErrorMessage(err), 'error')
    }
  }
</script>

<SettingMenu
  label={OUTPUT_DEVICE.label}
  description={OUTPUT_DEVICE.description}
  {options}
  current={output.device?.id ?? SYSTEM_DEFAULT}
  onpick={(id) => void pick(id)}
/>
