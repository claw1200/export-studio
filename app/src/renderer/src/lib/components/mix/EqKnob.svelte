<script lang="ts">
  import { clampKnob, KNOB_UNITY, knobDecibels, type KnobPosition } from '$lib/mix/eq'

  /** Without `onturn` it only shows a level something else sets, such as the bass swap. */
  let {
    name,
    position,
    caption,
    active = true,
    onturn
  }: {
    name: string
    position: KnobPosition
    caption?: string
    active?: boolean
    onturn?: (position: KnobPosition) => void
  } = $props()

  const SWEEP_DEGREES = 135
  const R = 13
  const C = 16
  const DRAG_PX_PER_FULL_TURN = 160
  const KEY_STEP = 0.05
  const WHEEL_PX_PER_FULL_TURN = 1000

  function at(degreesFromNoon: number, radius = R): [number, number] {
    const rad = (degreesFromNoon * Math.PI) / 180
    return [C + radius * Math.sin(rad), C - radius * Math.cos(rad)]
  }

  function arc(from: number, to: number): string {
    const [x0, y0] = at(from)
    const [x1, y1] = at(to)
    const large = Math.abs(to - from) > 180 ? 1 : 0
    const sweep = to > from ? 1 : 0
    return `M ${x0} ${y0} A ${R} ${R} 0 ${large} ${sweep} ${x1} ${y1}`
  }

  const knob = $derived(clampKnob(position))
  const angle = $derived(SWEEP_DEGREES * ((knob - KNOB_UNITY) / KNOB_UNITY))
  const db = $derived.by(() => {
    const v = Math.round(knobDecibels(knob))
    if (v === -Infinity) return '−∞'
    return v === 0 ? '0' : v > 0 ? `+${v}` : `−${-v}`
  })
  const pointer = $derived([at(angle, 4), at(angle, R - 3)])

  const wrapper = $derived(['flex flex-col items-center gap-0.5 transition-opacity', !active && 'opacity-40'])

  let dragFrom: { y: number; position: KnobPosition } | null = $state(null)

  function onpointerdown(e: PointerEvent): void {
    if (e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragFrom = { y: e.clientY, position: knob }
  }

  function onpointermove(e: PointerEvent): void {
    if (dragFrom) onturn?.(dragFrom.position + (dragFrom.y - e.clientY) / DRAG_PX_PER_FULL_TURN)
  }

  function endDrag(): void {
    dragFrom = null
  }

  function onkeydown(e: KeyboardEvent): void {
    const step = { ArrowUp: KEY_STEP, ArrowRight: KEY_STEP, ArrowDown: -KEY_STEP, ArrowLeft: -KEY_STEP }[e.key]
    const to = { Home: 0, End: 1 }[e.key]
    if (step == null && to == null) return
    e.preventDefault()
    e.stopPropagation()
    onturn?.(to ?? knob + step!)
  }

  function onwheel(e: WheelEvent): void {
    e.preventDefault()
    const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY
    onturn?.(knob - px / WHEEL_PX_PER_FULL_TURN)
  }
</script>

{#snippet face()}
  <svg viewBox="0 0 32 32" class="size-8" aria-hidden="true">
    <path
      d={arc(-SWEEP_DEGREES, SWEEP_DEGREES)}
      fill="none"
      stroke="var(--color-raised)"
      stroke-width="2.5"
      stroke-linecap="round"
    />
    {#if knob !== KNOB_UNITY}
      <path
        d={arc(Math.min(angle, 0), Math.max(angle, 0))}
        fill="none"
        stroke="var(--color-accent)"
        stroke-width="2.5"
        stroke-linecap="round"
      />
    {/if}
    <line x1={C} y1={C - R - 2} x2={C} y2={C - R + 1} stroke="var(--color-line)" stroke-width="1" />
    <circle
      cx={C}
      cy={C}
      r={R - 3.5}
      fill="var(--color-surface)"
      stroke={dragFrom ? 'var(--color-accent)' : 'var(--color-line)'}
      stroke-width="1"
    />
    <line
      x1={pointer[0][0]}
      y1={pointer[0][1]}
      x2={pointer[1][0]}
      y2={pointer[1][1]}
      stroke="var(--color-fg)"
      stroke-width="1.75"
      stroke-linecap="round"
    />
  </svg>
  {#if caption}
    <span class="text-[9px] font-semibold tracking-wide text-faint uppercase">{caption}</span>
  {/if}
  <span class="tabular font-mono text-[10px] text-muted">{db}</span>
{/snippet}

{#if onturn}
  <div
    class={[wrapper, 'cursor-ns-resize touch-none outline-none focus-visible:ring-1 focus-visible:ring-accent/60']}
    role="slider"
    tabindex="0"
    aria-label={name}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(knob * 100)}
    aria-valuetext="{db} dB"
    title="{name} at {db} dB. Drag or scroll to turn, double-click to reset."
    {onpointerdown}
    {onpointermove}
    onpointerup={endDrag}
    onpointercancel={endDrag}
    ondblclick={() => onturn(KNOB_UNITY)}
    {onkeydown}
    {onwheel}
  >
    {@render face()}
  </div>
{:else}
  <div class={wrapper} role="img" aria-label="{name}: {db} dB" title="{name} at {db} dB">
    {@render face()}
  </div>
{/if}
