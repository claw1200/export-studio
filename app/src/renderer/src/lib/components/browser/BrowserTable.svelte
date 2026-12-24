<script lang="ts" generics="Row extends { id: string }, Sort extends string = string">
  import type { Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { ArrowUp, ArrowDown } from '@lucide/svelte'
  import type { Column, ColumnSort } from '$lib/browserColumns'
  import type { ColumnLayout } from '$lib/columnLayout.svelte'
  import { menuAt, SEPARATOR, type MenuEntry, type MenuRequest } from '$lib/menu'
  import ContextMenu from '../ContextMenu.svelte'

  type RowAttributes = HTMLAttributes<HTMLDivElement>
  type DropHandlers = Pick<RowAttributes, 'ondragover' | 'ondragleave' | 'ondrop'>

  let {
    layout,
    rows,
    rowHeight,
    fontSize,
    cell,
    rowAttributes,
    emptyMessage,
    sorting,
    dropIndex = null,
    viewportDrop,
    rowsDrop
  }: {
    layout: ColumnLayout<Sort>
    rows: Row[]
    rowHeight: number
    fontSize: number
    cell: Snippet<[column: Column<Sort>, row: Row, index: number]>
    rowAttributes?: (row: Row) => RowAttributes
    emptyMessage?: string
    sorting?: { current: ColumnSort<Sort> | null; toggle: (key: Sort) => void }
    /** Draws the drop line before the row at this index. */
    dropIndex?: number | null
    viewportDrop?: DropHandlers
    rowsDrop?: DropHandlers
  } = $props()

  const HEADER_HEIGHT = 32
  const OVERSCAN = 4
  const MOVE_THRESHOLD = 4
  const AUTOSCROLL_EDGE = 40
  const AUTOSCROLL_STEP = 14

  let viewport = $state<HTMLDivElement>()
  let headerEl = $state<HTMLDivElement>()
  let rowsEl = $state<HTMLDivElement>()
  let scrollTop = $state(0)
  let height = $state(0)

  const first = $derived(Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN))
  const last = $derived(Math.min(rows.length, Math.ceil((scrollTop + height) / rowHeight) + OVERSCAN))
  const mounted = $derived(rows.slice(first, last))

  export function mountedRows(): Row[] {
    return mounted
  }

  export function ensureVisible(index: number): void {
    if (!viewport) return
    const top = index * rowHeight
    const visibleHeight = viewport.clientHeight - HEADER_HEIGHT
    if (top < viewport.scrollTop) viewport.scrollTop = top
    else if (top + rowHeight > viewport.scrollTop + visibleHeight) viewport.scrollTop = top + rowHeight - visibleHeight
  }

  export function scrollToTop(): void {
    if (viewport) viewport.scrollTop = 0
  }

  export function dropIndexAt(clientY: number): number | null {
    if (!rowsEl) return null
    const { top } = rowsEl.getBoundingClientRect()
    return Math.max(0, Math.min(rows.length, Math.round((clientY - top) / rowHeight)))
  }

  export function scrollNearEdge(clientY: number): void {
    if (!viewport) return
    const { top, bottom } = viewport.getBoundingClientRect()
    if (clientY < top + HEADER_HEIGHT + AUTOSCROLL_EDGE) viewport.scrollTop -= AUTOSCROLL_STEP
    else if (clientY > bottom - AUTOSCROLL_EDGE) viewport.scrollTop += AUTOSCROLL_STEP
  }

  let resizeStartX = 0

  function startResize(e: PointerEvent, column: Column<Sort>): void {
    if (e.button !== 0 || e.detail > 1) return
    e.preventDefault()
    e.stopPropagation()
    const handle = e.currentTarget as HTMLElement
    handle.setPointerCapture(e.pointerId)
    resizeStartX = e.clientX
    layout.startResize(column, handle.parentElement!.getBoundingClientRect().width)
  }

  function resetWidth(e: MouseEvent, column: Column<Sort>): void {
    e.preventDefault()
    e.stopPropagation()
    layout.resetWidth(column)
  }

  let moving = $state<{
    id: string
    startX: number
    startY: number
    active: boolean
    gap: number
    lineX: number
  } | null>(null)
  let suppressSort = false

  function startMove(e: PointerEvent): void {
    if (e.button !== 0 || layout.resizingId) return
    const target = e.target
    if (!(target instanceof Element) || target.closest('[role="separator"]')) return
    const id = target.closest<HTMLElement>('[data-column]')?.dataset.column
    if (!id) return
    moving = { id, startX: e.clientX, startY: e.clientY, active: false, gap: 0, lineX: 0 }
  }

  function headingGapAt(clientX: number, header: HTMLElement): { gap: number; lineX: number } {
    const headings = [...header.querySelectorAll('[data-column]')].map((heading) => heading.getBoundingClientRect())
    const headerLeft = header.getBoundingClientRect().left
    const following = headings.findIndex((rect) => clientX < rect.left + rect.width / 2)
    if (following >= 0) return { gap: following, lineX: headings[following].left - headerLeft }
    return { gap: headings.length, lineX: (headings.at(-1)?.right ?? headerLeft) - headerLeft }
  }

  function onPointerMove(e: PointerEvent): void {
    layout.resizeBy(e.clientX - resizeStartX)
    if (!moving || !headerEl) return
    const distance = Math.hypot(e.clientX - moving.startX, e.clientY - moving.startY)
    if (!moving.active && distance < MOVE_THRESHOLD) return
    moving = { ...moving, active: true, ...headingGapAt(e.clientX, headerEl) }
  }

  function suppressSortForThisClick(): void {
    suppressSort = true
    setTimeout(() => {
      suppressSort = false
    }, 0)
  }

  function endPointer(): void {
    layout.endResize()
    const move = moving
    moving = null
    if (!move?.active) return
    suppressSortForThisClick()
    layout.move(move.id, move.gap)
  }

  let columnMenu = $state<MenuRequest | null>(null)

  function columnItems(): MenuEntry[] {
    return [
      { kind: 'header', label: 'Columns' },
      ...layout.ordered.map((column) => ({
        label: column.name,
        checked: !layout.isHidden(column.id),
        keepOpen: true,
        onselect: () => layout.toggle(column.id)
      })),
      SEPARATOR,
      { label: 'Reset columns', keepOpen: true, onselect: () => layout.reset() }
    ]
  }

  function openColumnMenu(e: MouseEvent): void {
    e.preventDefault()
    if (!layout.resizingId && !moving?.active) columnMenu = menuAt(e, 'Columns', columnItems)
  }
</script>

<svelte:window onpointermove={onPointerMove} onpointerup={endPointer} onpointercancel={endPointer} />

{#snippet heading(column: Column<Sort>, index: number)}
  {@const offset = layout.headingOffset(index)}
  {@const marginLeft = offset ? `${offset}px` : undefined}
  {#if sorting && column.sort}
    {@const key = column.sort}
    {@const direction = sorting.current?.key === key ? sorting.current.dir : undefined}
    <button
      class={[
        'flex h-full min-w-0 flex-1 cursor-grab items-center gap-1 px-2 hover:text-fg',
        column.align === 'right' && 'flex-row-reverse',
        column.align === 'center' && 'justify-center',
        direction && 'text-fg'
      ]}
      style:margin-left={marginLeft}
      onclick={() => {
        if (!suppressSort) sorting.toggle(key)
      }}
    >
      <span class="truncate">{column.label}</span>
      {#if direction === 1}
        <ArrowUp class="size-3 shrink-0 text-accent" />
      {:else if direction === -1}
        <ArrowDown class="size-3 shrink-0 text-accent" />
      {/if}
    </button>
  {:else}
    <span
      class={[
        'min-w-0 flex-1 truncate px-2',
        column.align === 'right' && 'text-right',
        column.align === 'center' && 'text-center'
      ]}
      style:margin-left={marginLeft}
    >
      {column.label}
    </span>
  {/if}
{/snippet}

<div
  bind:this={viewport}
  bind:clientHeight={height}
  class="tabular relative h-full overflow-auto"
  role="presentation"
  onscroll={(e) => (scrollTop = e.currentTarget.scrollTop)}
  {...viewportDrop}
>
  <div style:min-width="max(100%, {layout.minWidth}px)">
    <div
      bind:this={headerEl}
      class="sticky top-0 z-10 grid cursor-grab items-center border-b border-line-soft bg-bg/95 text-[11px] font-medium text-faint backdrop-blur select-none"
      style:height="{HEADER_HEIGHT}px"
      style:grid-template-columns={layout.template}
      role="row"
      tabindex="-1"
      onpointerdown={startMove}
      oncontextmenu={openColumnMenu}
    >
      {#each layout.shown as column, index (column.id)}
        <div
          class={[
            'relative flex h-full min-w-0 items-center',
            moving?.active && moving.id === column.id && 'opacity-40'
          ]}
          data-column={column.id}
        >
          {@render heading(column, index)}
          {#if !column.fixed}
            <div
              class="group/resize absolute top-0 -right-1 z-20 h-full w-2 cursor-col-resize touch-none"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize {column.name}"
              title="Drag to resize. Double-click to reset."
              onpointerdown={(e) => startResize(e, column)}
              ondblclick={(e) => resetWidth(e, column)}
            >
              <span
                class={[
                  'pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2',
                  layout.resizingId === column.id ? 'bg-accent' : 'bg-faint/55 group-hover/resize:bg-muted'
                ]}
              ></span>
            </div>
          {/if}
        </div>
      {/each}
      {#if moving?.active}
        <div
          class="pointer-events-none absolute inset-y-0 z-30 w-0.5 bg-accent"
          style:grid-column="1 / -1"
          style:grid-row="1"
          style:left="{moving.lineX}px"
        ></div>
      {/if}
    </div>

    <div bind:this={rowsEl} class="relative" style:height="{rows.length * rowHeight}px" role="rowgroup" {...rowsDrop}>
      <div class="absolute inset-x-0 top-0" style:transform="translateY({first * rowHeight}px)">
        {#each mounted as row, i (`${row.id}:${first + i}`)}
          {@const attributes = rowAttributes?.(row)}
          <div
            {...attributes}
            class={['grid cursor-default items-center', attributes?.class]}
            style:grid-template-columns={layout.template}
            style:height="{rowHeight}px"
            style:font-size="{fontSize}px"
            role="row"
            tabindex="-1"
          >
            {#each layout.shown as column (column.id)}
              <div
                class={[
                  'flex min-w-0 items-center overflow-hidden px-2 whitespace-nowrap',
                  column.align === 'right' && 'justify-end',
                  column.align === 'center' && 'justify-center',
                  column.cellClass
                ]}
              >
                {@render cell(column, row, first + i)}
              </div>
            {/each}
          </div>
        {/each}
      </div>
      {#if dropIndex !== null}
        <div
          class="pointer-events-none absolute inset-x-0 z-10 h-0.5 rounded-full bg-accent"
          style:top="{dropIndex * rowHeight - 1}px"
        ></div>
      {/if}
    </div>

    {#if emptyMessage && rows.length === 0}
      <div class="absolute inset-x-0 top-24 text-center text-[13px] text-faint">{emptyMessage}</div>
    {/if}
  </div>
</div>

{#if layout.resizingId || moving?.active}
  <div class={['fixed inset-0 z-50', layout.resizingId ? 'cursor-col-resize' : 'cursor-grabbing']}></div>
{/if}

{#if columnMenu}
  <ContextMenu menu={columnMenu} onclose={() => (columnMenu = null)} />
{/if}
