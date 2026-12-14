<script lang="ts">
  import { MAX_ANALYSIS_CONCURRENCY } from '../../../../../shared/analysis'
  import {
    AUTO_ANALYSE,
    BPM_RANGE,
    BPM_RANGES,
    ANALYSIS_CONCURRENCY,
    ANALYSIS_RAISE_PRIORITY,
    DETECT_KEY,
    DETECT_PHRASES,
    GRID_MODE,
    HIGH_PRECISION,
    ROUND_BPM
  } from '$lib/analysis.svelte'
  import { getApp } from '$lib/context'
  import { DEFAULT_LIBRARY_PREFS, IMPORT_ARTWORK } from '$lib/library.svelte'
  import type { GridMode } from '../../../../../preload/analysis'
  import type { Choice } from './choice'
  import { allOf, setting } from './resettable'
  import SettingChoice from './SettingChoice.svelte'
  import SettingsGroup from './SettingsGroup.svelte'
  import SettingsPage from './SettingsPage.svelte'
  import SettingToggle from './SettingToggle.svelte'

  let { title }: { title: string } = $props()

  const { library, analysis } = getApp()
  const s = $derived(analysis.settings)

  const GRID_MODES: Choice<GridMode>[] = [
    { id: 'normal', label: 'Normal' },
    { id: 'dynamic', label: 'Dynamic' }
  ]
  const RANGES: Choice[] = BPM_RANGES.map(([lo, hi]) => ({ id: `${lo}-${hi}`, label: `${lo}–${hi}` }))
  const CONCURRENCY: Choice[] = Array.from({ length: MAX_ANALYSIS_CONCURRENCY }, (_, i) => ({
    id: String(i + 1),
    label: String(i + 1)
  }))

  const defaults = allOf(
    { isDefault: () => analysis.settingsAreDefault, reset: () => analysis.resetSettings() },
    setting(
      () => library.importArtwork,
      DEFAULT_LIBRARY_PREFS.importArtwork,
      (on) => library.setImportArtwork(on)
    ),
    setting(
      () => analysis.raisePriority,
      ANALYSIS_RAISE_PRIORITY.default,
      (on) => analysis.setRaisePriority(on)
    )
  )

  function setRange(id: string): void {
    const [lo, hi] = id.split('-').map(Number)
    analysis.setRange(lo, hi)
  }
</script>

<SettingsPage {title} {defaults}>
  <SettingsGroup title="Import">
    <SettingToggle
      label={AUTO_ANALYSE.label}
      description={AUTO_ANALYSE.description}
      on={s.auto}
      onflip={() => analysis.set('auto', !s.auto)}
    />
    <SettingToggle
      label={IMPORT_ARTWORK.label}
      description={IMPORT_ARTWORK.description}
      on={library.importArtwork}
      onflip={() => library.setImportArtwork(!library.importArtwork)}
    />
  </SettingsGroup>

  <SettingsGroup title="Beatgrid">
    <SettingChoice
      label={GRID_MODE.label}
      description={GRID_MODE.description}
      options={GRID_MODES}
      current={s.gridMode}
      onpick={(mode) => analysis.set('gridMode', mode)}
    />
    <SettingChoice
      label={BPM_RANGE.label}
      description={BPM_RANGE.description}
      options={RANGES}
      current="{s.minBpm}-{s.maxBpm}"
      onpick={setRange}
    />
    <SettingToggle
      label={HIGH_PRECISION.label}
      description={HIGH_PRECISION.description}
      on={s.highPrecision}
      onflip={() => analysis.set('highPrecision', !s.highPrecision)}
    />
    <SettingToggle
      label={ROUND_BPM.label}
      description={ROUND_BPM.description}
      on={s.roundBpm}
      onflip={() => analysis.set('roundBpm', !s.roundBpm)}
    />
  </SettingsGroup>

  <SettingsGroup title="Key and more">
    <SettingToggle
      label={DETECT_KEY.label}
      description={DETECT_KEY.description}
      on={s.key}
      onflip={() => analysis.set('key', !s.key)}
    />
    <SettingToggle
      label={DETECT_PHRASES.label}
      description={DETECT_PHRASES.description}
      on={s.phrases}
      onflip={() => analysis.set('phrases', !s.phrases)}
    />
  </SettingsGroup>

  <SettingsGroup title="Performance">
    <SettingChoice
      label={ANALYSIS_CONCURRENCY.label}
      description={ANALYSIS_CONCURRENCY.description}
      options={CONCURRENCY}
      current={String(s.concurrency)}
      onpick={(id) => analysis.set('concurrency', Number(id))}
    />
    <SettingToggle
      label={ANALYSIS_RAISE_PRIORITY.label}
      description={ANALYSIS_RAISE_PRIORITY.description}
      on={analysis.raisePriority}
      onflip={() => analysis.setRaisePriority(!analysis.raisePriority)}
    />
  </SettingsGroup>

  <p class="mt-5 px-2 text-[11px] leading-snug text-faint">
    This is Export Studio’s own analysis system, not rekordbox’s.
  </p>
</SettingsPage>
