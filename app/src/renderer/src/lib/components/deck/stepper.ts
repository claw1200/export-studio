export function stepperFrame(disabled: boolean): (string | false)[] {
  return ['flex h-6 items-center rounded border border-line-soft', disabled && 'opacity-40']
}

export const stepperSideButton =
  'grid h-full w-5 shrink-0 place-items-center text-faint hover:bg-hover hover:text-fg disabled:pointer-events-none'
