<script lang="ts">
  let {
    name,
    text,
    edited,
    tooltip,
    ariaLabel,
    disabled = false,
    onstep,
    onclick
  }: {
    name: string
    text: string
    edited: boolean
    tooltip: string
    ariaLabel: string
    disabled?: boolean
    onstep: (steps: number) => void
    onclick: () => void
  } = $props()

  const DRAG_PX_PER_STEP = 8
  let drag: { pointer: number; y: number; moved: boolean } | null = null

  function dragStart(e: PointerEvent): void {
    if (e.button !== 0) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag = { pointer: e.pointerId, y: e.clientY, moved: false }
  }

  function dragMove(e: PointerEvent): void {
    if (!drag || drag.pointer !== e.pointerId) return
    const steps = Math.trunc((drag.y - e.clientY) / DRAG_PX_PER_STEP)
    if (!steps) return
    drag.y -= steps * DRAG_PX_PER_STEP
    drag.moved = true
    onstep(steps)
  }

  function clickUnlessDragged(): void {
    const dragged = drag?.moved
    drag = null
    if (!dragged) onclick()
  }
</script>

<button
  class={[
    'tabular flex h-full min-w-0 flex-1 cursor-ns-resize touch-none items-center justify-center gap-1 px-1 font-mono text-[11.5px] font-semibold hover:bg-hover disabled:pointer-events-none',
    edited ? 'text-accent' : 'text-fg'
  ]}
  {disabled}
  aria-label={ariaLabel}
  title={tooltip}
  onpointerdown={dragStart}
  onpointermove={dragMove}
  onpointercancel={() => (drag = null)}
  onclick={clickUnlessDragged}
>
  <span class="font-sans text-[9px] font-semibold tracking-wide text-faint uppercase" aria-hidden="true">{name}</span>
  {text}
</button>
