import { whenSettingChanges } from './settingChanges.svelte'
import { defineSetting, type Parse } from './settings'

/** The highlight used until a custom color is saved. */
export const DEFAULT_ACCENT = '#00aaff'

/** Previous default. A saved copy of it is treated as unset so the new default applies. */
const RETIRED_ACCENT = '#00d7e8'

const HEX = /^#[0-9a-f]{6}$/

const parseAccent: Parse<string> = (raw) => {
  if (typeof raw !== 'string') return undefined
  const hex = raw.toLowerCase()
  return HEX.test(hex) && hex !== RETIRED_ACCENT ? hex : undefined
}

export const ACCENT_COLOR = defineSetting('theme.accentColor', {
  tab: 'theme',
  label: 'Accent color',
  description: 'Buttons, highlights, and progress.',
  format: 'A hex color such as "#00aaff".',
  parse: parseAccent,
  default: DEFAULT_ACCENT,
  formerKeys: ['accentColor']
})

/** Paints the highlight. The default leaves the stylesheet color in place. */
function paint(color: string): void {
  const root = document.documentElement
  if (color === DEFAULT_ACCENT) {
    root.style.removeProperty('--color-accent')
    return
  }
  root.style.setProperty('--color-accent', color)
}

/** The highlight color, kept between sessions. */
export class Accent {
  constructor() {
    paint(this.color)
    whenSettingChanges(ACCENT_COLOR, paint)
  }

  get color(): string {
    return ACCENT_COLOR.value
  }

  set(color: string): void {
    const hex = color.toLowerCase()
    if (HEX.test(hex)) ACCENT_COLOR.set(hex)
  }
}

export const accent = new Accent()
