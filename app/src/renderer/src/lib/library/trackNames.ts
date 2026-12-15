/** Case, punctuation, and extra whitespace. Mix names stay, so an original mix and a dub stay apart. */
export function normalizeMatchText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const EDIT_NAMES = new Set('mix edit version original extended ext remaster remastered clean dirty explicit'.split(' '))
const EDIT_DESCRIPTIONS = new Set('radio club album single short long full main intro outro digital inch'.split(' '))
const VINYL_SIZE_OR_YEAR = /^(7|12|(19|20)\d\d)$/
const REMIX_NAMES = new Set(
  'mix edit version remix rmx rework bootleg flip dub vip instrumental acapella acappella acoustic live'.split(' ')
)

const BRACKETED = /\(([^()]*)\)|\[([^[\]]*)\]/g
const SPACED_DASH = /\s[-–—]\s/
const FEATURING = /^(feat|ft|featuring) /
const FEATURING_OUTSIDE_BRACKETS = /(?<!\d)\s(?:feat|ft|featuring)\b\.?\s.*?(?=\s[-–—]\s|[([]|$)/gi
const TRAILING_EDIT = / (original|extended|ext|radio|club) (mix|edit|version)$/

function namesAnEdit(words: string[]): boolean {
  return (
    words.some((word) => EDIT_NAMES.has(word)) &&
    words.every((word) => EDIT_NAMES.has(word) || EDIT_DESCRIPTIONS.has(word) || VINYL_SIZE_OR_YEAR.test(word))
  )
}

/** "X Extended Remix" and "X Remix (Radio Edit)" are both edits of "X Remix". */
function remixWithoutEdit(text: string): string {
  const isRemix = /\b(remix|rmx)\b/.test(text)
  const remix = isRemix ? text.replace(TRAILING_EDIT, '') : text
  return remix.replace(/\b(extended|ext)\b/, '')
}

type TitleParts = { ignoreRemixer: boolean }

function bracketedTextToKeep(text: string, { ignoreRemixer }: TitleParts): string {
  const normalized = normalizeMatchText(text)
  const words = normalized.split(' ')
  if (FEATURING.test(normalized) || namesAnEdit(words)) return ''
  if (!words.some((word) => REMIX_NAMES.has(word))) return normalized
  return ignoreRemixer ? '' : remixWithoutEdit(normalized)
}

function dashedTextToKeep(text: string, { ignoreRemixer }: TitleParts): string {
  const normalized = normalizeMatchText(text)
  const words = normalized.split(' ')
  if (namesAnEdit(words)) return ''
  if (!REMIX_NAMES.has(words[words.length - 1])) return normalized
  return ignoreRemixer ? '' : remixWithoutEdit(normalized)
}

function songTitle(title: string, parts: TitleParts): string {
  const [name, ...dashed] = title
    .normalize('NFKC')
    .replace(FEATURING_OUTSIDE_BRACKETS, ' ')
    .replace(
      BRACKETED,
      (_, round?: string, square?: string) => ` ${bracketedTextToKeep(round ?? square ?? '', parts)} `
    )
    .split(SPACED_DASH)
  const kept = [name, ...dashed.map((text) => dashedTextToKeep(text, parts))].join(' ')
  return normalizeMatchText(kept).replace(TRAILING_EDIT, '') || normalizeMatchText(title)
}

/** Original, extended and radio edits share a title. Named remixes and dubs keep theirs. */
export function titleWithoutVersion(title: string): string {
  return songTitle(title, { ignoreRemixer: false })
}

export function titleWithoutRemixer(title: string): string {
  return songTitle(title, { ignoreRemixer: true })
}

const ARTIST_SEPARATOR = /[,;&/+×]|\s(?:x|and|with|vs|feat|ft|featuring|pres|presents)\b\.?\s/i

export function artistNames(artist: string): string[] {
  const names = artist.normalize('NFKC').split(ARTIST_SEPARATOR).map(normalizeMatchText).filter(Boolean)
  return names.length ? [...new Set(names)] : [normalizeMatchText(artist)]
}

/** The same artists listed in another order give the same text. */
export function artistInAnyOrder(artist: string): string {
  return normalizeMatchText(artist)
    .split(' ')
    .filter((word) => word !== 'and')
    .sort()
    .join(' ')
}

const COMMON_ARTIST_WORDS = new Set('and dj feat featuring ft mc of the vs with x'.split(' '))

/** Rekordbox can store several artists with only spaces between them, so names can't always be told apart. */
export function artistWords(artist: string): string[] {
  const text = normalizeMatchText(artist)
  const words = text.split(' ').filter((word) => !COMMON_ARTIST_WORDS.has(word))
  return words.length ? [...new Set(words)] : [text]
}
