import { screen, type BrowserWindow, type Rectangle } from 'electron'
import { readSetting, writeSetting } from './settings'

const SETTING_KEY = 'window.bounds'

type SavedBounds = Rectangle & { maximized: boolean }

const DEFAULT_WINDOW_SIZE = { width: 1440, height: 900 }

function isRectangle(value: unknown): value is Rectangle {
  if (!value || typeof value !== 'object') return false
  const { x, y, width, height } = value as Record<string, unknown>
  return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))
}

function overlapsAnyDisplay(bounds: Rectangle): boolean {
  return screen.getAllDisplays().some(({ workArea }) => {
    const overlapWidth = Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - Math.max(bounds.x, workArea.x)
    const overlapHeight =
      Math.min(bounds.y + bounds.height, workArea.y + workArea.height) - Math.max(bounds.y, workArea.y)
    return overlapWidth > 0 && overlapHeight > 0
  })
}

function loadSavedBounds(): SavedBounds | null {
  const raw = readSetting(SETTING_KEY)
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRectangle(parsed)) return null
    return { ...parsed, maximized: (parsed as Partial<SavedBounds>).maximized === true }
  } catch {
    return null
  }
}

/** A window whose saved position is on a since-disconnected display reopens centred instead. */
export function restoredWindowBounds(): { bounds: Partial<Rectangle>; maximized: boolean } {
  const saved = loadSavedBounds()
  if (!saved) return { bounds: DEFAULT_WINDOW_SIZE, maximized: false }
  const { maximized, ...rectangle } = saved
  const size = { width: rectangle.width, height: rectangle.height }
  return { bounds: overlapsAnyDisplay(rectangle) ? rectangle : size, maximized }
}

export function rememberWindowBounds(win: BrowserWindow): void {
  win.on('close', () => {
    const saved: SavedBounds = { ...win.getNormalBounds(), maximized: win.isMaximized() }
    writeSetting(SETTING_KEY, JSON.stringify(saved))
  })
}
