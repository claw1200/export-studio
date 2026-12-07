import { untrack } from 'svelte'
import {
  bassSwap,
  crossfade,
  FADER_CENTRE,
  faderPosition,
  rebaseBassSwap,
  soleAudible,
  startBassSwap,
  type BassSwap
} from './crossfade'
import { Deck } from './deck/deck.svelte'
import {
  bandGains,
  bassSwapKnob,
  EQ_BANDS,
  FLAT_EQ,
  isFlat,
  KNOB_UNITY,
  knobWithDetent,
  type DeckEq,
  type EqBand,
  type KnobPosition
} from './mix/eq'
import type { MixPrefs } from './mix/prefs.svelte'
import { Player } from './player.svelte'
import { getSetting, setSetting } from './settings'

type BeatsForSync = { timesMs: number[]; bpms: number[] }

function beatsForSync(player: Player): BeatsForSync {
  const grid = player.displayGrid
  if (grid?.times.length) return { timesMs: grid.times, bpms: grid.bpms }
  const bpm = player.track?.bpm ?? 0
  return bpm > 0 ? { timesMs: [0], bpms: [bpm] } : { timesMs: [], bpms: [] }
}

function storedCrossfader(): number {
  const raw = getSetting('crossfader')
  const n = raw == null ? NaN : Number(raw)
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : FADER_CENTRE
}

export class Mixer {
  crossfader = $state(storedCrossfader())
  master: Player
  synced = $state(false)
  swapBass = $state(getSetting('swapBass') === 'true')
  private bassShares = $state.raw<[a: number, b: number]>([1, 1])
  eqs = $state.raw<[a: DeckEq, b: DeckEq]>([FLAT_EQ, FLAT_EQ])

  private readonly players: readonly [Player, Player]
  private swap: BassSwap = startBassSwap(this.crossfader)

  constructor(
    readonly a: Player,
    readonly b: Player,
    readonly prefs: MixPrefs
  ) {
    this.players = [a, b]
    this.master = $state.raw(a)
    this.applyFader()
    this.shareSync()
    $effect(() => this.applyPrefs())
    $effect(() => this.shareBeatgrids())
    $effect(() => this.makeSoleAudibleDeckMaster())
    $effect(() => {
      if (this.synced && !this.canSync) this.setSynced(false)
    })
    // The engine outlives the mixer: leaving mix mode must not leave the decks synced.
    $effect(() => () => this.setSynced(false))
  }

  get follower(): Player {
    return this.master === this.a ? this.b : this.a
  }

  label(player: Player): 'A' | 'B' {
    return player === this.a ? 'A' : 'B'
  }

  private side(player: Player): 0 | 1 {
    return player === this.a ? 0 : 1
  }

  swapDrivesKnob(band: EqBand): boolean {
    return this.swapBass && band === 'low'
  }

  eqKnob(player: Player, band: EqBand): KnobPosition {
    const side = this.side(player)
    if (this.swapDrivesKnob(band)) return bassSwapKnob(this.bassShares[side])
    return this.prefs.hasEqKnobs ? this.eqs[side][band] : KNOB_UNITY
  }

  setEq(player: Player, band: EqBand, position: KnobPosition): void {
    const side = this.side(player)
    const eqs: [DeckEq, DeckEq] = [...this.eqs]
    eqs[side] = { ...eqs[side], [band]: knobWithDetent(position) }
    this.eqs = eqs
    this.applyIsolators()
  }

  private deckEq(player: Player): DeckEq {
    return Object.fromEntries(EQ_BANDS.map(({ id }) => [id, this.eqKnob(player, id)])) as DeckEq
  }

  get canSync(): boolean {
    return this.players.every((player) => player.track && player.trackBpmAtPlayhead > 0)
  }

  following(player: Player): boolean {
    return this.synced && player === this.follower
  }

  get playing(): boolean {
    return this.players.some((player) => player.playing)
  }

  get playable(): boolean {
    return this.players.some((player) => player.playable)
  }

  setMaster(player: Player): void {
    this.master = player
    this.shareSync()
  }

  private makeSoleAudibleDeckMaster(): void {
    if (!this.prefs.autoMaster) return
    const playing = this.players.map((player) => player.playing) as [boolean, boolean]
    const sole = soleAudible(playing, crossfade(this.crossfader, this.prefs.curve))
    if (sole == null) return
    const player = this.players[sole]
    untrack(() => {
      if (this.master !== player) this.setMaster(player)
    })
  }

  setSynced(on: boolean): void {
    this.synced = on && this.canSync
    this.shareSync()
  }

  private shareBeatgrids(): void {
    for (const player of this.players) {
      const { timesMs, bpms } = beatsForSync(player)
      player.deck.setBeatgrid(timesMs, bpms)
    }
  }

  setSwapBass(on: boolean): void {
    this.swapBass = on
    setSetting('swapBass', String(on))
    this.swap = startBassSwap(this.crossfader, this.prefs.swapRange)
    this.applyFader()
  }

  setCrossfader(position: number): void {
    this.crossfader = faderPosition(position)
    this.applyFader()
  }

  saveCrossfader(): void {
    setSetting('crossfader', String(this.crossfader))
  }

  play(): void {
    if (!this.playable) return
    this.applyFader()
    Player.playTogether(this.players)
  }

  stop(): void {
    for (const player of this.players) player.returnToCue()
  }

  toggle(): void {
    if (this.playing) this.stop()
    else this.play()
  }

  private applyPrefs(): void {
    void this.prefs.curve
    void this.prefs.swapRange
    void this.prefs.hasEqKnobs
    untrack(() => {
      // Rebased, not restarted, so the bass does not jump.
      this.swap = rebaseBassSwap(this.swap.share, this.swap.position)
      this.applyFader()
    })
  }

  private shareSync(): void {
    for (const player of this.players) player.tempo.lockedToMaster = this.following(player)
    Deck.setSync(this.synced ? { master: this.master.deck, follower: this.follower.deck } : null)
  }

  private applyFader(): void {
    const [a, b] = crossfade(this.crossfader, this.prefs.curve)
    this.a.deck.setGain(a)
    this.b.deck.setGain(b)
    if (this.swapBass) {
      this.swap = bassSwap(this.swap, this.crossfader, this.prefs.swapRange)
      this.bassShares = [1 - this.swap.share, this.swap.share]
    }
    this.applyIsolators()
  }

  /** A flat deck leaves the isolator's path, whose crossovers would still shift its phase. */
  private applyIsolators(): void {
    for (const player of this.players) {
      const eq = this.deckEq(player)
      if (this.swapBass || !isFlat(eq)) player.deck.setIsolator(bandGains(eq))
      else player.deck.bypassIsolator()
    }
  }
}
