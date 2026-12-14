<script lang="ts">
  import { RotateCcw } from '@lucide/svelte'
  import { api } from '$lib/api'
  import { DEFAULT_BACKUP_SETTINGS } from '$lib/backups.svelte'
  import { getApp } from '$lib/context'
  import {
    DEFAULT_METRONOME,
    METRONOME_LEVEL,
    METRONOME_SOUND,
    METRONOME_SOUND_CHOICES
  } from '$lib/deck/metronome.svelte'
  import { DEFAULT_NORMALISATION, NORMALISATION, type Normalisation } from '$lib/deck/output.svelte'
  import {
    CUE_PLACEMENT,
    DEFAULT_DECK_PREFS,
    LOAD_AT_FIRST_CUE,
    QUANTISE,
    QUANTISE_STEP,
    QUANTISE_STEP_CHOICES,
    TEMPO_READOUT,
    type CuePlacement,
    type TempoReadout
  } from '$lib/deck/prefs.svelte'
  import { formatLevel } from '$lib/format'
  import { layerModifierName } from '$lib/keymap'
  import { DEFAULT_LIBRARY_PREFS, DOUBLE_CLICK_TO_LOAD } from '$lib/library.svelte'
  import { resetSettings } from '$lib/settings'
  import ConfirmDialog from '../ConfirmDialog.svelte'
  import type { Choice } from './choice'
  import OutputDeviceSetting from './OutputDeviceSetting.svelte'
  import { allOf, setting } from './resettable'
  import SettingChoice from './SettingChoice.svelte'
  import SettingsGroup from './SettingsGroup.svelte'
  import SettingSlider from './SettingSlider.svelte'
  import SettingsPage from './SettingsPage.svelte'
  import SettingText from './SettingText.svelte'
  import SettingToggle from './SettingToggle.svelte'

  let { title }: { title: string } = $props()

  const { library, decks, keybinds, backups } = getApp()
  const prefs = decks.prefs
  const output = decks.output
  const metronome = decks.metronome

  const PLACEMENTS: Choice<CuePlacement>[] = [
    { id: 'playhead', label: 'Playhead' },
    { id: 'cuePoint', label: 'Cue point' }
  ]
  const TEMPO_READOUTS: Choice<TempoReadout>[] = [
    { id: 'absolute', label: 'Value' },
    { id: 'relative', label: 'Change' }
  ]
  const NORMALISATION_CHOICES: Choice<Normalisation>[] = [
    { id: 'off', label: 'Off' },
    { id: '0', label: '0 dB' },
    { id: '-3', label: '−3 dB' },
    { id: '-6', label: '−6 dB' }
  ]

  const defaults = allOf(
    setting(
      () => library.doubleClickToLoad,
      DEFAULT_LIBRARY_PREFS.doubleClickToLoad,
      (on) => library.setDoubleClickToLoad(on)
    ),
    setting(
      () => prefs.quantise,
      DEFAULT_DECK_PREFS.quantise,
      (on) => prefs.setQuantise(on)
    ),
    setting(
      () => prefs.quantiseStep,
      DEFAULT_DECK_PREFS.quantiseStep,
      (step) => prefs.setQuantiseStep(step)
    ),
    setting(
      () => prefs.loadAtFirstCue,
      DEFAULT_DECK_PREFS.loadAtFirstCue,
      (on) => prefs.setLoadAtFirstCue(on)
    ),
    setting(
      () => prefs.cuePlacement,
      DEFAULT_DECK_PREFS.cuePlacement,
      (p) => prefs.setCuePlacement(p)
    ),
    setting(
      () => prefs.tempoReadout,
      DEFAULT_DECK_PREFS.tempoReadout,
      (r) => prefs.setTempoReadout(r)
    ),
    setting(
      () => output.normalisation,
      DEFAULT_NORMALISATION,
      (n) => output.setNormalisation(n)
    ),
    setting(
      () => metronome.sound,
      DEFAULT_METRONOME.sound,
      (sound) => metronome.setSound(sound)
    ),
    setting(
      () => metronome.linearGain,
      DEFAULT_METRONOME.linearGain,
      (gain) => metronome.setLinearGain(gain)
    )
  )

  let confirmingFactoryReset = $state(false)

  async function factoryReset(): Promise<void> {
    // Straight to the engine: backups.setSettings can re-list every backup, which only slows the quit.
    if (!backups.settingsAreDefault) await api.setBackupSettings(DEFAULT_BACKUP_SETTINGS).catch(() => {})
    resetSettings()
  }
</script>

<SettingsPage {title} {defaults}>
  <div class="flex flex-col gap-1">
    <SettingToggle
      label={DOUBLE_CLICK_TO_LOAD.label}
      description={DOUBLE_CLICK_TO_LOAD.description}
      on={library.doubleClickToLoad}
      onflip={() => library.setDoubleClickToLoad(!library.doubleClickToLoad)}
    />
    <SettingToggle
      label={QUANTISE.label}
      description={QUANTISE.description}
      on={prefs.quantise}
      onflip={() => prefs.setQuantise(!prefs.quantise)}
    />
    <SettingChoice
      label={QUANTISE_STEP.label}
      description={QUANTISE_STEP.description}
      options={QUANTISE_STEP_CHOICES}
      current={prefs.quantiseStep}
      onpick={(step) => prefs.setQuantiseStep(step)}
    />
    <SettingToggle
      label={LOAD_AT_FIRST_CUE.label}
      description={LOAD_AT_FIRST_CUE.description}
      on={prefs.loadAtFirstCue}
      onflip={() => prefs.setLoadAtFirstCue(!prefs.loadAtFirstCue)}
    />
    <SettingChoice
      label={CUE_PLACEMENT.label}
      description={CUE_PLACEMENT.description}
      options={PLACEMENTS}
      current={prefs.cuePlacement}
      onpick={(p) => prefs.setCuePlacement(p)}
    />
    <SettingChoice
      label={TEMPO_READOUT.label}
      description="Show the current BPM and key, or the change. Hold {layerModifierName(
        keybinds.layerModifier
      )} to switch."
      options={TEMPO_READOUTS}
      current={prefs.tempoReadout}
      onpick={(r) => prefs.setTempoReadout(r)}
    />
    <OutputDeviceSetting />
    <SettingChoice
      label={NORMALISATION.label}
      description={NORMALISATION.description}
      options={NORMALISATION_CHOICES}
      current={output.normalisation}
      onpick={(n) => output.setNormalisation(n)}
    />
    <SettingChoice
      label={METRONOME_SOUND.label}
      description={METRONOME_SOUND.description}
      options={METRONOME_SOUND_CHOICES}
      current={metronome.sound}
      onpick={(sound) => metronome.setSound(sound)}
    />
    <SettingSlider
      label={METRONOME_LEVEL.label}
      description={METRONOME_LEVEL.description}
      min={0}
      max={1}
      step={0.01}
      value={metronome.linearGain}
      valueText={formatLevel(metronome.linearGain)}
      onchange={(gain) => metronome.setLinearGain(gain)}
    />
  </div>

  <SettingsGroup title="Reset">
    <div class="flex items-start gap-3 rounded-md px-2 py-2">
      <SettingText
        label="Factory settings"
        description="Reset every setting, shortcut and layout. Your library and backups are kept."
      />
      <button
        class="flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-danger/50 px-3 text-[12px] font-medium text-danger hover:bg-danger/10"
        onclick={() => (confirmingFactoryReset = true)}
      >
        <RotateCcw class="size-3.5" />
        Reset…
      </button>
    </div>
  </SettingsGroup>
</SettingsPage>

{#if confirmingFactoryReset}
  <ConfirmDialog
    title="Restart to reset settings"
    message="Quit to reset all settings to their defaults. Your rekordbox library and backups are kept."
    confirmLabel="Quit"
    danger
    onconfirm={() => void factoryReset()}
    onclose={() => (confirmingFactoryReset = false)}
  />
{/if}
