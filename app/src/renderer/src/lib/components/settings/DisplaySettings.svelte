<script lang="ts">
  import { ROW_HEIGHT_MAX, ROW_HEIGHT_MIN, ROW_HEIGHT_STEP } from '$lib/browserColumns'
  import { getApp } from '$lib/context'
  import {
    DEFAULT_FALL_BLOCKS_PER_QUALITY,
    DEFAULT_PLAYHEAD_MOVEMENT,
    DEFAULT_PLAYHEAD_PLACEMENT,
    DEFAULT_QUALITIES,
    FALL_BLOCKS_PER_QUALITY_STEP,
    MAX_FALL_BLOCKS_PER_QUALITY,
    MAX_QUALITY,
    PLAYHEAD_MOVEMENT,
    PLAYHEAD_PLACEMENT,
    THREE_BAND_SMOOTHING,
    WAVEFORM_QUALITIES,
    type PlayheadPlacement
  } from '$lib/deck/display.svelte'
  import { PLAYERS } from '$lib/hardware/players'
  import {
    BROWSER_ROW_HEIGHT,
    BROWSER_TRACK_STYLE,
    COMPATIBILITY_TARGET,
    DEFAULT_LIBRARY_PREFS,
    HIDE_PRESET_TRACKS,
    HIDE_STREAMING,
    type BrowserTrackStyle
  } from '$lib/library.svelte'
  import type { WaveformMode } from '$lib/waveform/data'
  import type { Choice } from './choice'
  import { allOf, setting } from './resettable'
  import SettingChoice from './SettingChoice.svelte'
  import SettingMenu from './SettingMenu.svelte'
  import SettingSlider from './SettingSlider.svelte'
  import SettingsGroup from './SettingsGroup.svelte'
  import SettingsPage from './SettingsPage.svelte'
  import SettingToggle from './SettingToggle.svelte'

  let { title }: { title: string } = $props()

  const { library, decks } = getApp()
  const waveform = decks.prefs.waveform

  const PLAYER_CHOICES: Choice[] = PLAYERS.map((player) => ({ id: player.id, label: player.name }))
  const TRACK_STYLES: Choice<BrowserTrackStyle>[] = [
    { id: 'standard', label: 'Standard' },
    { id: 'alternative', label: 'Alternative' }
  ]
  const PLAYHEAD_PLACEMENTS: Choice<PlayheadPlacement>[] = [
    { id: 'centre', label: 'Centre' },
    { id: 'leftThird', label: 'Left third' },
    { id: 'leftEdge', label: 'Left edge' }
  ]

  const defaults = allOf(
    setting(
      () => library.browserTrackStyle,
      DEFAULT_LIBRARY_PREFS.browserTrackStyle,
      (style) => library.setBrowserTrackStyle(style)
    ),
    setting(
      () => library.browserRowHeight,
      DEFAULT_LIBRARY_PREFS.browserRowHeight,
      (height) => library.setBrowserRowHeight(height)
    ),
    setting(
      () => library.hideStreaming,
      DEFAULT_LIBRARY_PREFS.hideStreaming,
      (on) => library.setHideStreaming(on)
    ),
    setting(
      () => library.hidePresetTracks,
      DEFAULT_LIBRARY_PREFS.hidePresetTracks,
      (on) => library.setHidePresetTracks(on)
    ),
    setting(
      () => library.hardwareGreen,
      DEFAULT_LIBRARY_PREFS.hardwareGreen,
      (id) => library.setHardwareGreen(id)
    ),
    setting(
      () => waveform.qualities.rgb,
      DEFAULT_QUALITIES.rgb,
      (q) => waveform.setQuality('rgb', q)
    ),
    setting(
      () => waveform.qualities['3band'],
      DEFAULT_QUALITIES['3band'],
      (q) => waveform.setQuality('3band', q)
    ),
    setting(
      () => waveform.fallBlocksPerQuality,
      DEFAULT_FALL_BLOCKS_PER_QUALITY,
      (blocks) => waveform.setFallBlocksPerQuality(blocks)
    ),
    setting(
      () => waveform.playheadMovement,
      DEFAULT_PLAYHEAD_MOVEMENT,
      (movement) => waveform.setPlayheadMovement(movement)
    ),
    setting(
      () => waveform.playheadPlacement,
      DEFAULT_PLAYHEAD_PLACEMENT,
      (placement) => waveform.setPlayheadPlacement(placement)
    )
  )
</script>

<SettingsPage {title} {defaults}>
  <SettingsGroup title="Browser">
    <SettingChoice
      label={BROWSER_TRACK_STYLE.label}
      description={BROWSER_TRACK_STYLE.description}
      options={TRACK_STYLES}
      current={library.browserTrackStyle}
      onpick={(style) => library.setBrowserTrackStyle(style)}
    />
    <SettingSlider
      label={BROWSER_ROW_HEIGHT.label}
      description={BROWSER_ROW_HEIGHT.description}
      min={ROW_HEIGHT_MIN}
      max={ROW_HEIGHT_MAX}
      step={ROW_HEIGHT_STEP}
      value={library.browserRowHeight}
      valueText="{library.browserRowHeight}px"
      onchange={(height) => library.setBrowserRowHeight(height)}
    />
    <SettingToggle
      label={HIDE_STREAMING.label}
      description={HIDE_STREAMING.description}
      on={library.hideStreaming}
      onflip={() => library.setHideStreaming(!library.hideStreaming)}
    />
    <SettingToggle
      label={HIDE_PRESET_TRACKS.label}
      description={HIDE_PRESET_TRACKS.description}
      on={library.hidePresetTracks}
      onflip={() => library.setHidePresetTracks(!library.hidePresetTracks)}
    />
  </SettingsGroup>

  <SettingsGroup title="Hardware">
    <SettingMenu
      label={COMPATIBILITY_TARGET.label}
      description={COMPATIBILITY_TARGET.description}
      options={PLAYER_CHOICES}
      current={library.hardwareGreen}
      onpick={(id) => library.setHardwareGreen(id)}
    />
  </SettingsGroup>

  <SettingsGroup title="Waveforms">
    <SettingSlider
      label={PLAYHEAD_MOVEMENT.label}
      description={PLAYHEAD_MOVEMENT.description}
      min={0}
      max={100}
      step={5}
      value={waveform.playheadMovement}
      valueText="{waveform.playheadMovement}%"
      onchange={(movement) => waveform.setPlayheadMovement(movement)}
    />
    <SettingChoice
      label={PLAYHEAD_PLACEMENT.label}
      description={PLAYHEAD_PLACEMENT.description}
      options={PLAYHEAD_PLACEMENTS}
      current={waveform.playheadPlacement}
      onpick={(placement) => waveform.setPlayheadPlacement(placement)}
    />
    {@render qualitySlider('rgb')}
    {@render qualitySlider('3band')}
    <SettingSlider
      label={THREE_BAND_SMOOTHING.label}
      description={THREE_BAND_SMOOTHING.description}
      min={0}
      max={MAX_FALL_BLOCKS_PER_QUALITY}
      step={FALL_BLOCKS_PER_QUALITY_STEP}
      value={waveform.fallBlocksPerQuality}
      valueText={waveform.fallBlocksPerQuality === 0 ? 'Off' : `${waveform.fallBlocksPerQuality.toFixed(2)}×`}
      onchange={(blocks) => waveform.setFallBlocksPerQuality(blocks)}
    />
  </SettingsGroup>
</SettingsPage>

{#snippet qualitySlider(mode: WaveformMode)}
  {@const quality = waveform.qualities[mode]}
  <SettingSlider
    label={WAVEFORM_QUALITIES[mode].label}
    description={WAVEFORM_QUALITIES[mode].description}
    min={0}
    max={MAX_QUALITY[mode]}
    step={1}
    value={quality}
    valueText={quality === 0 ? 'Off' : `${quality}%`}
    onchange={(q) => waveform.setQuality(mode, q)}
  />
{/snippet}
