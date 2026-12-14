import { BEAT_LOOP_BEATS } from './deck/transport'
import { HOT_CUE_LETTERS } from './format'

export type ActionGroup = 'Playback' | 'Cues' | 'Beatgrid' | 'Library' | 'App'

export interface ActionSpec {
  label: string
  group: ActionGroup
  hold?: boolean
  repeat?: boolean
  /**
   * Where the shortcut still fires when focus is in a form field.
   * `never`: only outside fields. `controls`: also in sliders and other non-text controls.
   * `always`: also in text fields, but only for chords that cannot type a character.
   */
  fields?: 'never' | 'controls' | 'always'
}

export const HOT_CUE_ACTIONS = [
  'cue.hot1',
  'cue.hot2',
  'cue.hot3',
  'cue.hot4',
  'cue.hot5',
  'cue.hot6',
  'cue.hot7',
  'cue.hot8'
] as const

type HotCueAction = (typeof HOT_CUE_ACTIONS)[number]

const hotCueSpecs = Object.fromEntries(
  HOT_CUE_ACTIONS.map((id, i) => [
    id,
    { label: `Hot cue ${HOT_CUE_LETTERS[i]}`, group: 'Cues', hold: true, fields: 'controls' } satisfies ActionSpec
  ])
) as Record<HotCueAction, ActionSpec>

export const ACTIONS = {
  'deck.playPause': { label: 'Play / pause', group: 'Playback', fields: 'controls' },
  'mix.playBoth': { label: 'Play / stop both decks (mix)', group: 'Playback', fields: 'controls' },
  'deck.cue': { label: 'Cue', group: 'Playback', hold: true, fields: 'controls' },
  'deck.loopIn': { label: 'Loop in', group: 'Playback', fields: 'controls' },
  'deck.loopOut': { label: 'Loop out', group: 'Playback', fields: 'controls' },
  'deck.reloopExit': { label: 'Reloop / exit', group: 'Playback', fields: 'controls' },
  'deck.beatLoop': { label: `${BEAT_LOOP_BEATS}-beat loop`, group: 'Playback', fields: 'controls' },
  'deck.loopHalve': { label: 'Halve loop', group: 'Playback', fields: 'controls' },
  'deck.loopDouble': { label: 'Double loop', group: 'Playback', fields: 'controls' },
  'deck.beatJumpBack': { label: 'Beat jump back', group: 'Playback', repeat: true, fields: 'controls' },
  'deck.beatJumpForward': { label: 'Beat jump forward', group: 'Playback', repeat: true, fields: 'controls' },
  'deck.quantise': { label: 'Toggle quantise', group: 'Playback', fields: 'controls' },
  'edit.metronome': { label: 'Toggle metronome (edit)', group: 'Playback', fields: 'controls' },
  'deck.gridEdit': { label: 'Toggle beatgrid editing', group: 'Playback', fields: 'controls' },
  'deck.seekBack': { label: 'Seek back 2s', group: 'Playback', repeat: true },
  'deck.seekForward': { label: 'Seek forward 2s', group: 'Playback', repeat: true },
  'deck.seekBackFar': { label: 'Seek back 10s', group: 'Playback', repeat: true },
  'deck.seekForwardFar': { label: 'Seek forward 10s', group: 'Playback', repeat: true },
  ...hotCueSpecs,
  'cue.previousMemory': { label: 'Previous memory cue', group: 'Cues', repeat: true },
  'cue.nextMemory': { label: 'Next memory cue', group: 'Cues', repeat: true },
  'cue.addMemory': { label: 'Add memory cue', group: 'Cues', fields: 'controls' },
  'cue.deleteAtPlayhead': { label: 'Delete cue at playhead', group: 'Cues', fields: 'controls' },
  'grid.addFlag': { label: 'Add tempo flag', group: 'Beatgrid', fields: 'controls' },
  'grid.previousFlag': { label: 'Previous tempo flag', group: 'Beatgrid', repeat: true, fields: 'controls' },
  'grid.nextFlag': { label: 'Next tempo flag', group: 'Beatgrid', repeat: true, fields: 'controls' },
  'grid.undo': { label: 'Undo grid edit', group: 'Beatgrid', repeat: true },
  'grid.redo': { label: 'Redo grid edit', group: 'Beatgrid', repeat: true },
  'library.next': { label: 'Next track', group: 'Library', repeat: true, fields: 'always' },
  'library.previous': { label: 'Previous track', group: 'Library', repeat: true, fields: 'always' },
  'library.extendDown': { label: 'Extend selection down', group: 'Library', repeat: true, fields: 'always' },
  'library.extendUp': { label: 'Extend selection up', group: 'Library', repeat: true, fields: 'always' },
  'library.loadSelected': { label: 'Load and play selected track', group: 'Library', fields: 'always' },
  'library.search': { label: 'Search', group: 'Library', fields: 'always' },
  'library.reload': { label: 'Reload library', group: 'Library', fields: 'always' },
  'library.selectAll': { label: 'Select all tracks', group: 'Library' },
  'library.editInfo': { label: 'Edit track info', group: 'Library' },
  'library.removeFromPlaylist': { label: 'Remove from playlist', group: 'Library' },
  'library.removeFromCollection': { label: 'Remove from collection', group: 'Library' },
  'library.import': { label: 'Import tracks', group: 'Library', fields: 'always' },
  'library.analyse': { label: 'Analyse selected tracks', group: 'Library' },
  'app.settings': { label: 'Settings', group: 'App', fields: 'always' }
} satisfies Record<string, ActionSpec>

export type ActionId = keyof typeof ACTIONS

export const ACTION_IDS = Object.keys(ACTIONS) as ActionId[]

export const DEFAULT_BINDINGS: Record<ActionId, readonly string[]> = {
  'deck.playPause': ['Space'],
  'mix.playBoth': ['KeyB'],
  'deck.cue': ['KeyC'],
  'deck.loopIn': ['KeyI'],
  'deck.loopOut': ['KeyO'],
  'deck.reloopExit': ['KeyP'],
  'deck.beatLoop': ['KeyL'],
  'deck.loopHalve': ['BracketLeft'],
  'deck.loopDouble': ['BracketRight'],
  'deck.beatJumpBack': ['Comma'],
  'deck.beatJumpForward': ['Period'],
  'deck.quantise': ['KeyQ'],
  'edit.metronome': [],
  'deck.gridEdit': [],
  'deck.seekBack': [],
  'deck.seekForward': [],
  'deck.seekBackFar': ['Shift+ArrowLeft'],
  'deck.seekForwardFar': ['Shift+ArrowRight'],
  'cue.hot1': ['Digit1'],
  'cue.hot2': ['Digit2'],
  'cue.hot3': ['Digit3'],
  'cue.hot4': ['Digit4'],
  'cue.hot5': ['Digit5'],
  'cue.hot6': ['Digit6'],
  'cue.hot7': ['Digit7'],
  'cue.hot8': ['Digit8'],
  'cue.previousMemory': ['ArrowLeft'],
  'cue.nextMemory': ['ArrowRight'],
  'cue.addMemory': ['KeyM'],
  'cue.deleteAtPlayhead': ['Backspace'],
  'grid.addFlag': ['KeyT'],
  'grid.previousFlag': ['Shift+Comma'],
  'grid.nextFlag': ['Shift+Period'],
  'grid.undo': ['Mod+KeyZ'],
  'grid.redo': ['Mod+Shift+KeyZ'],
  'library.next': ['ArrowDown'],
  'library.previous': ['ArrowUp'],
  'library.extendDown': ['Shift+ArrowDown'],
  'library.extendUp': ['Shift+ArrowUp'],
  'library.loadSelected': ['Enter'],
  'library.search': ['Mod+KeyF'],
  'library.reload': ['Mod+KeyR'],
  'library.selectAll': ['Mod+KeyA'],
  'library.editInfo': ['Mod+KeyI'],
  'library.removeFromPlaylist': ['Mod+Backspace', 'Delete'],
  'library.removeFromCollection': ['Mod+Shift+Backspace'],
  'library.import': ['Mod+KeyO'],
  'library.analyse': [],
  'app.settings': ['Mod+Comma']
}

const isMac = window.api.platform === 'darwin'

const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
  'Fn'
])

export function chordFromEvent(e: KeyboardEvent): string | null {
  if (!e.code || MODIFIER_CODES.has(e.code)) return null
  const parts: string[] = []
  if (isMac ? e.metaKey : e.ctrlKey) parts.push('Mod')
  if (isMac ? e.ctrlKey : e.metaKey) parts.push(isMac ? 'Ctrl' : 'Meta')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  parts.push(e.code)
  return parts.join('+')
}

function splitChord(chord: string): { modifiers: string[]; code: string } {
  const parts = chord.split('+')
  return { modifiers: parts.slice(0, -1), code: parts[parts.length - 1] }
}

export type LayerModifier = 'Shift' | 'Alt' | 'Ctrl'

export const DEFAULT_LAYER_MODIFIER: LayerModifier = 'Shift'

export const LAYER_MODIFIERS: readonly LayerModifier[] = isMac ? ['Shift', 'Alt', 'Ctrl'] : ['Shift', 'Alt']

const LAYER_MODIFIER_NAMES: Record<LayerModifier, string> = isMac
  ? { Shift: 'Shift', Alt: 'Option', Ctrl: 'Control' }
  : { Shift: 'Shift', Alt: 'Alt', Ctrl: 'Ctrl' }

const LAYER_MODIFIER_FLAGS: Record<LayerModifier, 'shiftKey' | 'altKey' | 'ctrlKey'> = {
  Shift: 'shiftKey',
  Alt: 'altKey',
  Ctrl: 'ctrlKey'
}

const CHORD_MODIFIER_ORDER = ['Mod', 'Ctrl', 'Meta', 'Alt', 'Shift']

export function layerModifierName(modifier: LayerModifier): string {
  return LAYER_MODIFIER_NAMES[modifier]
}

export function layerModifierPressed(e: KeyboardEvent, modifier: LayerModifier): boolean {
  return e[LAYER_MODIFIER_FLAGS[modifier]]
}

export function isLayerModifier(value: unknown): value is LayerModifier {
  return LAYER_MODIFIERS.includes(value as LayerModifier)
}

/** `chord` with `modifier` added, in the order `chordFromEvent` writes it. Null if it already has it. */
export function withModifier(chord: string, modifier: LayerModifier): string | null {
  const { modifiers, code } = splitChord(chord)
  if (modifiers.includes(modifier)) return null
  const ordered = CHORD_MODIFIER_ORDER.filter((m) => m === modifier || modifiers.includes(m))
  return [...ordered, code].join('+')
}

/** `chord` without `modifier`. Null if it has none. */
export function withoutModifier(chord: string, modifier: LayerModifier): string | null {
  const parts = chord.split('+')
  if (!parts.slice(0, -1).includes(modifier)) return null
  return parts.filter((part) => part !== modifier).join('+')
}

const NON_TEXT_KEYS = /^(Arrow|F\d|Page|Home$|End$|Enter$|NumpadEnter$|Escape$|Tab$|Insert$)/

export function chordTypesText(chord: string): boolean {
  const { modifiers, code } = splitChord(chord)
  if (modifiers.some((m) => m !== 'Shift')) return false
  return !NON_TEXT_KEYS.test(code)
}

const KEY_LABELS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Space: 'Space',
  Backspace: isMac ? '⌫' : 'Backspace',
  Delete: isMac ? '⌦' : 'Del',
  Enter: isMac ? '↩' : 'Enter',
  NumpadEnter: isMac ? '⌤' : 'Enter',
  Escape: 'Esc',
  Tab: isMac ? '⇥' : 'Tab',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`'
}

const MODIFIER_LABELS: Record<string, string> = isMac
  ? { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' }
  : { Mod: 'Ctrl', Meta: 'Win', Alt: 'Alt', Shift: 'Shift' }

const MODIFIER_ORDER = isMac ? ['Ctrl', 'Alt', 'Shift', 'Mod'] : ['Mod', 'Meta', 'Alt', 'Shift']

function keyLabel(code: string): string {
  if (KEY_LABELS[code]) return KEY_LABELS[code]
  const key = /^Key([A-Z])$/.exec(code) ?? /^Digit(\d)$/.exec(code)
  if (key) return key[1]
  const numpad = /^Numpad(\w+)$/.exec(code)
  if (numpad) return `Num ${numpad[1]}`
  return code
}

/** Each key of `chord` as printed on the keyboard, modifiers first. */
export function chordKeys(chord: string): string[] {
  const { modifiers, code } = splitChord(chord)
  const mods = MODIFIER_ORDER.filter((m) => modifiers.includes(m)).map((m) => MODIFIER_LABELS[m] ?? m)
  return [...mods, keyLabel(code)]
}

export function chordLabel(chord: string): string {
  return chordKeys(chord).join(isMac ? '' : '+')
}

/** " (⌘Z)" for the end of a title, or nothing when the action is unbound. */
export function shortcutHint(chords: readonly string[], layerModifier: LayerModifier | null = null): string {
  const chord = chords.map((c) => (layerModifier ? withModifier(c, layerModifier) : c)).find((c) => c != null)
  return chord ? ` (${chordLabel(chord)})` : ''
}
