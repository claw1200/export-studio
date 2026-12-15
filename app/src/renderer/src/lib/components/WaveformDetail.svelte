<script lang="ts">
  import { getPlayer } from '$lib/deck/context'
  import type { TempoMap } from '$lib/tempo-map'
  import { setupCanvas } from '$lib/waveform/canvas'
  import { drawDetail } from '$lib/waveform/detail'
  import { gridHandleIndex } from '$lib/waveform/markers'

  const player = getPlayer()

  let width = $state(0)
  let height = $state(0)
  let drag: { x: number; position: number } | null = null
  let gridDrag: {
    x: number
    dragStart: TempoMap
    section: number
    step: number
    beatMs: number
    stretch: boolean
  } | null = null
  let movingGrid = $state(false)
  let scrubbing = $state(false)
  let pointer = $state.raw<{ x: number; y: number } | null>(null)

  const secondsPerPixel = (): number => (player.waveform ? 1 / (player.waveform.rate * player.display.zoom) : 0)

  $effect.pre(() => {
    player.display.window.follow({
      position: player.position,
      visibleSpan: width * secondsPerPixel(),
      scrubbing: player.scrubbing
    })
  })

  function pointOf(e: PointerEvent): { x: number; y: number } | null {
    if (!(e.currentTarget instanceof HTMLElement)) return null
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  function handleAt(point: { x: number; y: number } | null): number {
    const wf = player.waveform
    if (!player.grid.editing || !wf || !point || !width || !height) return -1
    return gridHandleIndex(
      wf,
      player.display.window.start,
      player.display.zoom,
      player.displayGrid,
      width,
      height,
      point.x,
      point.y
    )
  }

  const hotGridIndex = $derived(scrubbing ? -1 : handleAt(pointer))

  function paint(canvas: HTMLCanvasElement): void {
    if (!width || !height) return
    const ctx = setupCanvas(canvas, width, height)
    const wf = player.waveform
    if (!wf) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      return
    }
    drawDetail(
      ctx,
      wf,
      player.display.mode,
      {
        position: player.position,
        windowStart: player.display.window.start,
        playheadAt: player.display.window.playheadAt,
        zoom: player.display.zoom,
        cues: player.displayCues,
        beatgrid: player.displayGrid,
        cuePoint: player.track ? player.cuePoint : null,
        loop: player.loop,
        gridEditing: player.grid.editing,
        hotGridIndex,
        tempoFlags: player.grid.flagMarks,
        phrases: player.phraseSections
      },
      canvas.width,
      canvas.height,
      window.devicePixelRatio || 1,
      player.display.paintSamples,
      player.display.paintQuality,
      player.display.paintFall,
      player.display.rgbColors(wf),
      player.display.heightScales.detail
    )
  }

  function onwheel(e: WheelEvent): void {
    if (!player.waveform) return
    e.preventDefault()
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    player.display.setZoom(player.display.zoom * Math.exp(-delta * 0.01))
  }

  function release(): void {
    gridDrag = null
    movingGrid = false
    scrubbing = false
    if (!drag) return
    drag = null
    player.endScrub()
  }
</script>

<div
  class={[
    'relative h-full w-full touch-none',
    movingGrid || hotGridIndex >= 0 ? 'cursor-ew-resize' : 'cursor-grab active:cursor-grabbing'
  ]}
  bind:clientWidth={width}
  bind:clientHeight={height}
  role="slider"
  tabindex="-1"
  aria-label={player.grid.editing
    ? 'Waveform. Drag a beat handle to move its section; Alt-drag to stretch its tempo.'
    : 'Waveform'}
  title={hotGridIndex >= 0 && !movingGrid
    ? 'Drag to move this section. Alt-drag to stretch its tempo so this beat lands where you drop it.'
    : undefined}
  aria-valuenow={Math.round(player.position)}
  {onwheel}
  onpointerdown={(e) => {
    if (!player.waveform || e.button !== 0) return
    const point = pointOf(e)
    if (!point) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointer = point
    const handle = handleAt(point)
    const { map, draft } = player.grid
    if (map && draft && handle >= 0) {
      const step = draft.stepInSection[handle]
      gridDrag = {
        x: e.clientX,
        dragStart: map,
        section: draft.sectionOfBeat[handle],
        step,
        beatMs: draft.times[handle],
        stretch: e.altKey && step !== 0
      }
      movingGrid = true
      return
    }
    drag = { x: e.clientX, position: player.position }
    scrubbing = true
    player.scrub(drag.position, e.timeStamp)
  }}
  onpointermove={(e) => {
    const point = pointOf(e)
    if (point) pointer = point
    if (gridDrag) {
      const { section, step, beatMs, stretch, dragStart } = gridDrag
      const ms = (e.clientX - gridDrag.x) * secondsPerPixel() * 1000
      if (stretch) player.grid.stretch(section, step, beatMs + ms, dragStart)
      else player.grid.shiftSection(section, ms, dragStart)
      return
    }
    if (!drag) return
    player.scrub(drag.position - (e.clientX - drag.x) * secondsPerPixel(), e.timeStamp)
  }}
  onpointerleave={() => {
    if (!gridDrag && !drag) pointer = null
  }}
  onpointerup={release}
  onpointercancel={release}
  onlostpointercapture={release}
>
  <canvas {@attach paint} class="absolute inset-0 size-full"></canvas>
</div>
