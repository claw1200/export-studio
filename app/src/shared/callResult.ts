export type CallError = { message: string; type: string }

/** Electron rewrites the message of an error thrown over IPC, so a failure crosses as a value. */
export type CallResult = { ok: true; result: unknown } | { ok: false; error: CallError }

export async function callResultOf(run: () => unknown): Promise<CallResult> {
  try {
    return { ok: true, result: await run() }
  } catch (thrown) {
    const error: Partial<CallError> = thrown instanceof Error ? thrown : new Error(String(thrown))
    return { ok: false, error: { message: error.message ?? '', type: error.type ?? 'Error' } }
  }
}

export function resultOrThrow<T>(outcome: CallResult): T {
  if (outcome.ok === false) throw Object.assign(new Error(outcome.error.message), { type: outcome.error.type })
  return outcome.result as T
}
