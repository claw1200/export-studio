export interface PluginsApi {
  /** Calls a method of the plugin's main half. Rejects with the message it threw. */
  call<T = unknown>(pluginId: string, method: string, ...args: unknown[]): Promise<T>
  /** Returns the unsubscribe function. */
  onEvent(pluginId: string, listener: (event: unknown) => void): () => void
}
