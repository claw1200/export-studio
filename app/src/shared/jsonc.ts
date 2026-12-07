import { applyEdits, modify, parse, type ParseError, printParseErrorCode } from 'jsonc-parser'

export type JsoncProblem = { from: number; to: number; message: string }

const PARSE_OPTIONS = { allowTrailingComma: true, disallowComments: false }

const MESSAGES: Partial<Record<ReturnType<typeof printParseErrorCode>, string>> = {
  InvalidSymbol: 'Unexpected character',
  InvalidNumberFormat: 'Invalid number',
  PropertyNameExpected: 'Expected a setting name in double quotes',
  ValueExpected: 'Expected a value',
  ColonExpected: 'Expected a colon',
  CommaExpected: 'Expected a comma',
  CloseBraceExpected: 'Expected a closing brace',
  CloseBracketExpected: 'Expected a closing bracket',
  EndOfFileExpected: 'Expected the end of the file',
  UnexpectedEndOfComment: 'Unclosed comment',
  UnexpectedEndOfString: 'Unclosed string'
}

function problemFrom({ error, offset, length }: ParseError): JsoncProblem {
  const code = printParseErrorCode(error)
  return { from: offset, to: offset + length, message: MESSAGES[code] ?? code }
}

/** JSON that may hold comments and trailing commas, as VS Code allows in its settings. */
export function parseJsonc(text: string): { value: unknown; problems: JsoncProblem[] } {
  const errors: ParseError[] = []
  const value: unknown = parse(text, errors, PARSE_OPTIONS)
  return { value, problems: errors.map(problemFrom) }
}

export function lineOf(text: string, offset: number): number {
  return text.slice(0, offset).split('\n').length
}

const FORMATTING = { insertSpaces: true, tabSize: 2, eol: '\n' }

function withSortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withSortedKeys)
  if (!value || typeof value !== 'object') return value
  const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return Object.fromEntries(entries.map(([key, inner]) => [key, withSortedKeys(inner)]))
}

/** Equal as JSON, whatever order object keys are in. */
export function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(withSortedKeys(a)) === JSON.stringify(withSortedKeys(b))
}

/**
 * Edits `text` so its top-level object holds `next`, keeping comments and the layout of untouched values.
 * A new key goes before the first existing key that `next` lists after it.
 */
export function withTopLevelValues(text: string, next: Record<string, unknown>): string {
  const current = parseJsonc(text).value
  const before = current && typeof current === 'object' && !Array.isArray(current) ? current : {}
  const order = Object.keys(next)
  let edited = text.trim() ? text : '{}\n'
  const edit = (key: string, value: unknown): void => {
    const position = order.indexOf(key)
    const edits = modify(edited, [key], value, {
      formattingOptions: FORMATTING,
      getInsertionIndex: (existing) => {
        const later = existing.findIndex((other) => order.indexOf(other) > position)
        return later === -1 ? existing.length : later
      }
    })
    edited = applyEdits(edited, edits)
  }
  for (const key of Object.keys(before)) if (!(key in next)) edit(key, undefined)
  for (const key of order) {
    if (!sameJson((before as Record<string, unknown>)[key], next[key])) edit(key, next[key])
  }
  return edited
}
