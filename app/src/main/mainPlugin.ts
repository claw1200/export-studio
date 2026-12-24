export type SendEvent = (event: unknown) => void

export type MainPlugin = {
  id: string
  /** Called by name from the plugin's renderer side. `send` reaches the window that called. */
  methods: Record<string, (send: SendEvent, ...args: never[]) => unknown>
}

export function defineMainPlugin(plugin: MainPlugin): MainPlugin {
  return plugin
}
