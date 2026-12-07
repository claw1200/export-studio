import { getState, setState } from '../settings'

export type Percent = number

export function clampUnit(n: number): number {
  return Math.min(1, Math.max(0, n))
}

export function storedVolume(): number {
  const raw = getState('volume')
  if (raw == null) return 1
  const n = Number(raw)
  return Number.isFinite(n) ? clampUnit(n) : 1
}

export function stateFlag(key: string, fallback = false): boolean {
  const value = getState(key)
  if (value == null) return fallback
  return value === '1'
}

export function storeStateFlag(key: string, on: boolean): void {
  setState(key, on ? '1' : '0')
}
