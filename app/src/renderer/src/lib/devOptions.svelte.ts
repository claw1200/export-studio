import { defineSetting, flag } from './settings'

const ENABLED = defineSetting('developer.enabled', {
  tab: 'developer',
  parse: flag,
  default: false,
  formerKeys: ['devOptions']
})

class DevOptions {
  enabled = $state(ENABLED.value)

  setEnabled(on: boolean): void {
    this.enabled = on
    ENABLED.set(on)
  }
}

export const devOptions = new DevOptions()
