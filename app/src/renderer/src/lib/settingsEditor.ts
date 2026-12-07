import { basicSetup } from 'codemirror'
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { type Diagnostic, linter, lintGutter } from '@codemirror/lint'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, hoverTooltip } from '@codemirror/view'
import { json5 } from 'codemirror-json5'
import { tags } from '@lezer/highlight'
import type { Attachment } from 'svelte/attachments'
import { completionsAt, settingAt, settingsFileProblems } from './settingsFile'

const appTheme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--color-wave)', color: 'var(--color-fg)', fontSize: '11.5px' },
    '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
    '.cm-content': { caretColor: 'var(--color-accent)', userSelect: 'text' },
    '.cm-cursor': { borderLeftColor: 'var(--color-accent)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: 'var(--color-select-strong)'
    },
    '.cm-gutters': { backgroundColor: 'var(--color-wave)', color: 'var(--color-faint)', border: 'none' },
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--color-accent-soft)' },
    '.cm-matchingBracket': { backgroundColor: 'var(--color-select)', outline: 'none' },
    '.cm-tooltip': { backgroundColor: 'var(--color-raised)', border: '1px solid var(--color-line)' },
    '.cm-panels': { backgroundColor: 'var(--color-raised)', color: 'var(--color-fg)' },
    '.cm-setting-tooltip': {
      maxWidth: '360px',
      padding: '6px 8px',
      fontFamily: 'var(--font-sans)',
      lineHeight: '1.45'
    },
    '.cm-setting-tooltip p': { margin: '0 0 4px' },
    '.cm-setting-tooltip p:first-child': { fontWeight: '600' },
    '.cm-setting-tooltip p:last-child': { margin: '0', color: 'var(--color-muted)' },
    '.cm-tooltip-autocomplete ul li[aria-selected]': {
      backgroundColor: 'var(--color-select)',
      color: 'var(--color-fg)'
    }
  },
  { dark: true }
)

const jsonHighlighting = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--color-accent)' },
  { tag: tags.string, color: 'var(--color-ok)' },
  { tag: tags.number, color: 'var(--color-cue)' },
  { tag: [tags.bool, tags.null], color: 'var(--color-flag)' },
  { tag: tags.punctuation, color: 'var(--color-muted)' },
  { tag: [tags.lineComment, tags.blockComment], color: 'var(--color-faint)', fontStyle: 'italic' }
])

function diagnostics(view: EditorView): Diagnostic[] {
  const text = view.state.doc.toString()
  return settingsFileProblems(text).map(({ from, to, severity, message }) => ({
    from: Math.min(from, text.length),
    to: Math.min(Math.max(to, from), text.length),
    severity,
    message
  }))
}

function completions(context: CompletionContext): CompletionResult | null {
  const typed = context.matchBefore(/"?[\w.-]*/)
  if (!typed || (typed.from === typed.to && !context.explicit)) return null
  const options = completionsAt(context.state.doc.toString(), context.pos)
  if (options.length === 0) return null
  const closingQuote = typed.text.startsWith('"') && context.state.sliceDoc(context.pos, context.pos + 1) === '"'
  return {
    from: typed.from,
    to: closingQuote ? context.pos + 1 : context.pos,
    filter: true,
    options: options.map(({ label, detail, info, insert }) => ({ label, detail, info, apply: insert }))
  }
}

const settingTooltip = hoverTooltip((view, pos) => {
  const setting = settingAt(view.state.doc.toString(), pos)
  if (!setting) return null
  return {
    pos,
    above: true,
    create: () => {
      const dom = document.createElement('div')
      dom.className = 'cm-setting-tooltip'
      const lines = [
        setting.label,
        setting.description,
        setting.valueHint,
        `Default: ${JSON.stringify(setting.default)}`
      ]
      for (const line of lines) {
        if (!line) continue
        const p = document.createElement('p')
        p.textContent = line
        dom.append(p)
      }
      return { dom }
    }
  }
})

const sharedExtensions: Extension[] = [
  basicSetup,
  json5(),
  appTheme,
  syntaxHighlighting(jsonHighlighting),
  settingTooltip
]

function mount(doc: string, extensions: Extension[]): Attachment<HTMLElement> {
  return (parent) => {
    const view = new EditorView({ parent, doc, extensions: [...sharedExtensions, ...extensions] })
    return () => view.destroy()
  }
}

export function settingsFileEditor(doc: string, onedit: (text: string) => void): Attachment<HTMLElement> {
  return mount(doc, [
    linter(diagnostics),
    lintGutter(),
    EditorState.languageData.of(() => [{ autocomplete: completions }]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onedit(update.state.doc.toString())
    })
  ])
}

export function readOnlySettingsView(doc: string): Attachment<HTMLElement> {
  return mount(doc, [EditorState.readOnly.of(true)])
}
