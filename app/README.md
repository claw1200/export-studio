# app

An Electron application with Svelte and TypeScript

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode) + [Svelte](https://marketplace.visualstudio.com/items?itemName=svelte.svelte-vscode)

## Project Setup

### Install

```bash
$ npm install
```

### Development

```bash
$ npm run dev
```

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```

## Plugins

A plugin is a folder in `plugins/`, which git ignores, so it can be its own private repository. Every plugin found there is compiled in by `npm run dev` and the build commands. Restart after adding or removing one.

```
plugins/notes/
  renderer/index.ts   default export: definePlugin(…)
  main/index.ts       default export: defineMainPlugin(…), if it needs the main process
  shared/             code both halves use
```

Both halves use the same `id`. The plugin appears under Settings › Experiments, and its sidebar sections show while its experiment is on. The contracts are in `src/renderer/src/lib/plugins/plugin.ts` and `src/main/mainPlugin.ts`.

```ts
// plugins/notes/renderer/index.ts
import { NotebookPen } from '@lucide/svelte'
import { definePlugin } from '$lib/plugins/plugin'
import { defineSetting, flag } from '$lib/settings'
import NotesView from './NotesView.svelte'

const NOTES = defineSetting('notes.enabled', {
  tab: 'experiments',
  label: 'Notes',
  description: 'Keep notes beside your library.',
  parse: flag,
  default: false
})

export default definePlugin({
  id: 'notes',
  experiment: { enabled: NOTES },
  sidebar: [
    { id: 'notes', title: 'Notes', items: [{ id: 'today', title: 'Today', icon: NotebookPen, view: NotesView }] }
  ]
})
```

```ts
// plugins/notes/main/index.ts
import { defineMainPlugin } from '../../../src/main/mainPlugin'

export default defineMainPlugin({
  id: 'notes',
  methods: {
    save: async (send, text: string) => {
      send({ saving: text.length })
      return text.trim()
    }
  }
})
```

The view gets its `itemId` as a prop and calls the main half by name:

```ts
const saved = await window.plugins.call<string>('notes', 'save', text)
const unsubscribe = window.plugins.onEvent('notes', (event) => console.log(event))
```

A call rejects with the message the method threw. `send` reaches `onEvent` in the window that made the call. Arguments, results and events must be plain data, so pass Svelte state through `$state.snapshot`. Methods can be called even while the experiment is off.
