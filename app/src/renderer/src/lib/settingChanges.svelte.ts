import { untrack } from 'svelte'
import { sameJson } from '../../../shared/jsonc'
import type { Setting } from './settings'

/** Runs `apply` after each change to the setting, whether made in the app or in settings.json. */
export function whenSettingChanges<T>(
  setting: Pick<Setting<T>, 'value'>,
  apply: (value: T, previous: T) => void
): void {
  let previous = setting.value
  $effect.root(() => {
    $effect(() => {
      const value = setting.value
      if (sameJson(value, previous)) return
      const was = previous
      previous = value
      untrack(() => apply(value, was))
    })
  })
}
