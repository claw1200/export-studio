import { defineSetting, flag } from './settings'

export const DEVELOPER_OPTIONS = defineSetting('developer.enabled', {
  tab: 'developer',
  label: 'Enable developer options',
  description: 'Settings for testing and troubleshooting.',
  parse: flag,
  default: false,
  formerKeys: ['devOptions']
})

class DevOptions {
  get enabled(): boolean {
    return DEVELOPER_OPTIONS.value
  }

  setEnabled(on: boolean): void {
    DEVELOPER_OPTIONS.set(on)
  }
}

export const devOptions = new DevOptions()
