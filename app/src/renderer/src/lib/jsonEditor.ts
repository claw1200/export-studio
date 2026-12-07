import { basicSetup } from 'codemirror'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { type Diagnostic, linter, lintGutter } from '@codemirror/lint'
import { EditorView } from '@codemirror/view'
import { json5 } from 'codemirror-json5'
import { tags } from '@lezer/highlight'
import type { Attachment } from 'svelte/attachments'
import { parseJsonc } from '../../../shared/jsonc'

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
    '.cm-panels': { backgroundColor: 'var(--color-raised)', color: 'var(--color-fg)' }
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

function jsoncDiagnostics(view: EditorView): Diagnostic[] {
  const text = view.state.doc.toString()
  return parseJsonc(text).problems.map(({ from, to, message }) => ({
    from: Math.min(from, text.length),
    to: Math.min(Math.max(to, from), text.length),
    severity: 'error',
    message
  }))
}

export function jsonEditor(doc: string, onedit: (text: string) => void): Attachment<HTMLElement> {
  return (parent) => {
    const view = new EditorView({
      parent,
      doc,
      extensions: [
        basicSetup,
        json5(),
        linter(jsoncDiagnostics),
        lintGutter(),
        appTheme,
        syntaxHighlighting(jsonHighlighting),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onedit(update.state.doc.toString())
        })
      ]
    })
    return () => view.destroy()
  }
}
