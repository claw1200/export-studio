<script lang="ts">
  import { LoaderCircle, Redo2, Undo2, WandSparkles } from '@lucide/svelte'
  import type { Component } from 'svelte'
  import { getPlayer } from '$lib/deck/context'
  import { PHRASE_KINDS } from '$lib/phraseKinds'
  import { segmentButton, segmentGroup } from './segment'

  const player = getPlayer()
  const phrases = player.phrases
  const BAR_BEATS = 4
  const move = (direction: -1 | 1, e: MouseEvent): void => phrases.move(direction * (e.shiftKey ? BAR_BEATS : 1))
</script>

{#snippet tool(
  content: string | Component<{ class?: string }>,
  title: string,
  onclick: (e: MouseEvent) => void,
  disabled = false
)}
  <button class={segmentButton(false)} disabled={player.editing || disabled} aria-label={title} {title} {onclick}>
    {#if typeof content === 'string'}
      {content}
    {:else}
      {@const Icon = content}
      <Icon class="size-3.5" />
    {/if}
  </button>
{/snippet}

<div class="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Phrase editor">
  <div class={segmentGroup} role="group" aria-label="Kind of the phrase at the playhead">
    {#each PHRASE_KINDS as { kind, name, meaning } (kind)}
      <button
        class={segmentButton(phrases.currentKind === kind, 'accent')}
        disabled={player.editing}
        aria-pressed={phrases.currentKind === kind}
        title="Make the phrase at the playhead {name} ({meaning.toLowerCase()})"
        onclick={() => phrases.setKind(kind)}>{name}</button
      >
    {/each}
  </div>

  <div class={segmentGroup} role="group" aria-label="Phrase starts">
    {@render tool('SPLIT', 'Start a phrase on the beat nearest the playhead', () => phrases.split())}
    {@render tool(
      'JOIN',
      'Join the phrase at the playhead onto the one before',
      () => phrases.join(),
      phrases.current < 0
    )}
  </div>
  <div class={segmentGroup} role="group" aria-label="Move the start of the phrase at the playhead">
    {@render tool(
      '←',
      'Move this phrase’s start a beat earlier (Shift: a bar)',
      (e) => move(-1, e),
      phrases.current < 0
    )}
    {@render tool('→', 'Move this phrase’s start a beat later (Shift: a bar)', (e) => move(1, e), phrases.current < 0)}
  </div>
  <div class={segmentGroup} role="group" aria-label="History">
    {@render tool(Undo2, 'Undo', () => phrases.undo(), !phrases.canUndo)}
    {@render tool(Redo2, 'Redo', () => phrases.redo(), !phrases.canRedo)}
  </div>
  <div class={segmentGroup}>
    <button
      class={[...segmentButton(false), 'gap-1 px-2']}
      disabled={player.editing || phrases.finding}
      title="Replace these phrases with the ones our analysis finds (can be undone)"
      onclick={() => void phrases.fillFromAnalysis()}
    >
      {#if phrases.finding}<LoaderCircle class="size-3 animate-spin" />{:else}<WandSparkles class="size-3" />{/if}
      ANALYSE
    </button>
  </div>
  {#if phrases.error}
    <span class="text-[11px] text-warn">{phrases.error}</span>
  {/if}

  <div class="flex items-center gap-1">
    <button
      class="h-6 rounded border border-line px-2 text-[10.5px] font-bold tracking-wide text-muted transition hover:bg-hover hover:text-fg disabled:opacity-40"
      disabled={player.editing}
      onclick={() => phrases.cancel()}
      title="Discard phrase changes (Esc)">CANCEL</button
    >
    <button
      class="flex h-6 items-center gap-1 rounded bg-accent px-2.5 text-[10.5px] font-bold tracking-wide text-on-accent transition hover:brightness-110 disabled:opacity-40"
      disabled={player.editing}
      onclick={() => void phrases.save()}
      title={phrases.dirty
        ? 'Save these phrases to the track. Analysing it with “Detect phrases” on replaces them.'
        : 'No changes to save; close the editor'}
    >
      {#if player.editing}<LoaderCircle class="size-3 animate-spin" />{/if}
      SAVE
    </button>
  </div>
</div>
