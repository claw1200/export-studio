<script lang="ts">
  import { DUPLICATE_PRESETS, presetOf, type DuplicatePresetId } from '$lib/library/duplicates'
  import type { DuplicateRules } from '$lib/types'
  import type { Choice } from './settings/choice'
  import ChoiceButtons from './settings/ChoiceButtons.svelte'
  import ChoiceMenu from './settings/ChoiceMenu.svelte'

  let { rules = $bindable() }: { rules: DuplicateRules } = $props()

  const OFF = 'off'

  const titles: Choice<DuplicateRules['title']>[] = [
    { id: 'off', label: 'Off' },
    { id: 'exact', label: 'Exact' },
    { id: 'anyVersion', label: 'Ignore version' },
    { id: 'anyRemix', label: 'Ignore version and remixer' }
  ]
  const artists: Choice<DuplicateRules['artist']>[] = [
    { id: 'off', label: 'Off' },
    { id: 'exact', label: 'Exact' },
    { id: 'shared', label: 'Any shared artist' }
  ]
  const musicalKeys: Choice<NonNullable<DuplicateRules['key']> | typeof OFF>[] = [
    { id: OFF, label: 'Off' },
    { id: 'same', label: 'Same' },
    { id: 'relative', label: 'Same or relative' },
    { id: 'adjacent', label: 'Compatible' }
  ]
  const bpmTolerances = toleranceChoices([0.5, 1, 3], (bpm) => `±${bpm}`)
  const durationTolerances = toleranceChoices([0, 1, 2, 5], (seconds) => (seconds ? `±${seconds}s` : 'Exact'))

  const preset = $derived<DuplicatePresetId | 'custom'>(presetOf(rules) ?? 'custom')
  const requiredTags = $derived([
    ...(rules.title !== 'off' ? ['title'] : []),
    ...(rules.key ? ['key'] : []),
    ...(rules.bpmTolerance != null ? ['BPM'] : []),
    ...(rules.fileSize ? ['file size'] : [])
  ])
  const anyOf = new Intl.ListFormat('en', { type: 'disjunction' })

  function toleranceChoices(tolerances: number[], label: (tolerance: number) => string): Choice[] {
    return [{ id: OFF, label: 'Off' }, ...tolerances.map((value) => ({ id: String(value), label: label(value) }))]
  }

  function toleranceId(tolerance: number | null): string {
    return tolerance == null ? OFF : String(tolerance)
  }

  function parseTolerance(id: string): number | null {
    return id === OFF ? null : Number(id)
  }

  function applyPreset(id: DuplicatePresetId | 'custom'): void {
    const picked = DUPLICATE_PRESETS.find((item) => item.id === id)
    if (picked) rules = { ...picked.rules }
  }
</script>

{#snippet field<Id extends string>(label: string, options: Choice<Id>[], current: Id, onpick: (id: Id) => void)}
  <div>
    <span class="mb-1 block text-[11px] font-medium text-faint">{label}</span>
    <ChoiceMenu {label} {options} {current} {onpick} fillWidth />
  </div>
{/snippet}

<div class="mt-4">
  <span class="mb-1.5 block text-[11px] font-medium text-faint">Find</span>
  <ChoiceButtons label="Find" options={[...DUPLICATE_PRESETS]} current={preset} onpick={applyPreset} fillWidth />
</div>

<div class="mt-4 grid grid-cols-2 gap-3">
  {@render field('Title', titles, rules.title, (id) => (rules.title = id))}
  {@render field('Artist', artists, rules.artist, (id) => (rules.artist = id))}
  {@render field('Key', musicalKeys, rules.key ?? OFF, (id) => (rules.key = id === OFF ? null : id))}
  {@render field('BPM', bpmTolerances, toleranceId(rules.bpmTolerance), (id) => {
    rules.bpmTolerance = parseTolerance(id)
  })}
  {@render field('Duration', durationTolerances, toleranceId(rules.durationTolerance), (id) => {
    rules.durationTolerance = parseTolerance(id)
  })}
  <label
    class={[
      'flex h-7 items-center gap-2 self-end text-[12.5px] text-muted',
      rules.bpmTolerance == null && 'opacity-50'
    ]}
  >
    <input
      type="checkbox"
      class="accent-accent"
      disabled={rules.bpmTolerance == null}
      bind:checked={rules.halfAndDoubleTime}
    />
    Match half and double BPM
  </label>
</div>

<label class="mt-3 flex items-center gap-2 text-[12.5px] text-muted">
  <input type="checkbox" class="accent-accent" bind:checked={rules.fileSize} />
  Same file size
</label>

{#if requiredTags.length}
  <p class="mt-3 text-[11.5px] leading-snug text-faint">
    Tracks with no {anyOf.format(requiredTags)} are left out.
  </p>
{/if}
