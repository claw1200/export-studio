import { defineSetting, flag } from './settings'

const ENABLED = defineSetting('devOptions', { tab: 'developer', parse: flag, default: false })

class DevOptions {
  enabled = $state(ENABLED.value)

  setEnabled(on: boolean): void {
    this.enabled = on
    ENABLED.set(on)
  }
}

export const devOptions = new DevOptions()
