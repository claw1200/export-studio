<script lang="ts">
  import { getApp } from '$lib/context'
  import {
    AUTO_MASTER,
    BASS_SWAP_TIMING,
    CROSSFADER_CURVE,
    CURVES,
    DEFAULT_AUTO_MASTER,
    DEFAULT_CURVE_ID,
    DEFAULT_KEY_HIGHLIGHT_ID,
    DEFAULT_MIXER_LAYOUT_ID,
    DEFAULT_SWAP_TIMING_ID,
    KEY_HIGHLIGHT,
    KEY_HIGHLIGHTS,
    MIXER_LAYOUT,
    MIXER_LAYOUTS,
    SWAP_TIMINGS
  } from '$lib/mix/prefs.svelte'
  import MixCurvePreview from '../mix/MixCurvePreview.svelte'
  import { allOf, setting } from './resettable'
  import SettingChoice from './SettingChoice.svelte'
  import SettingsPage from './SettingsPage.svelte'
  import SettingToggle from './SettingToggle.svelte'

  let { title }: { title: string } = $props()

  const { decks } = getApp()
  const mixPrefs = decks.mixPrefs

  const defaults = allOf(
    setting(
      () => mixPrefs.mixerLayoutId,
      DEFAULT_MIXER_LAYOUT_ID,
      (id) => mixPrefs.setMixerLayout(id)
    ),
    setting(
      () => mixPrefs.curveId,
      DEFAULT_CURVE_ID,
      (id) => mixPrefs.setCurve(id)
    ),
    setting(
      () => mixPrefs.swapTimingId,
      DEFAULT_SWAP_TIMING_ID,
      (id) => mixPrefs.setSwapTiming(id)
    ),
    setting(
      () => mixPrefs.autoMaster,
      DEFAULT_AUTO_MASTER,
      (on) => mixPrefs.setAutoMaster(on)
    ),
    setting(
      () => mixPrefs.keyHighlightId,
      DEFAULT_KEY_HIGHLIGHT_ID,
      (id) => mixPrefs.setKeyHighlight(id)
    )
  )
</script>

<SettingsPage {title} {defaults}>
  <MixCurvePreview curve={mixPrefs.curve} range={mixPrefs.swapRange} />
  <div class="flex flex-col gap-1">
    <SettingChoice
      label={MIXER_LAYOUT.label}
      description={MIXER_LAYOUT.description}
      options={MIXER_LAYOUTS}
      current={mixPrefs.mixerLayoutId}
      onpick={(id) => mixPrefs.setMixerLayout(id)}
    />
    <SettingChoice
      label={CROSSFADER_CURVE.label}
      description={CROSSFADER_CURVE.description}
      options={CURVES}
      current={mixPrefs.curveId}
      onpick={(id) => mixPrefs.setCurve(id)}
    />
    <SettingChoice
      label={BASS_SWAP_TIMING.label}
      description={BASS_SWAP_TIMING.description}
      options={SWAP_TIMINGS}
      current={mixPrefs.swapTimingId}
      onpick={(id) => mixPrefs.setSwapTiming(id)}
    />
    <SettingToggle
      label={AUTO_MASTER.label}
      description={AUTO_MASTER.description}
      on={mixPrefs.autoMaster}
      onflip={() => mixPrefs.setAutoMaster(!mixPrefs.autoMaster)}
    />
    <SettingChoice
      label={KEY_HIGHLIGHT.label}
      description={KEY_HIGHLIGHT.description}
      options={KEY_HIGHLIGHTS}
      current={mixPrefs.keyHighlightId}
      onpick={(id) => mixPrefs.setKeyHighlight(id)}
    />
  </div>
</SettingsPage>
