import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { register } from 'node:module'
import type { DuplicateRules, Track } from '../src/renderer/src/lib/types.ts'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { DUPLICATE_PRESETS, defaultDuplicateRules, duplicateGroups, presetOf, rankCopies } =
  await import('../src/renderer/src/lib/library/duplicates.ts')
const { artistNames, artistWords, normalizeMatchText, titleWithoutRemixer, titleWithoutVersion } =
  await import('../src/renderer/src/lib/library/trackNames.ts')
const { keepViews } = await import('../src/renderer/src/lib/library/views.ts')

function track(row: Partial<Track> & Pick<Track, 'id' | 'title'>): Track {
  return {
    artist: '',
    album: '',
    genre: '',
    label: '',
    remixer: '',
    originalArtist: '',
    composer: '',
    key: '',
    bpm: 0,
    duration: 0,
    rating: 0,
    color: 0,
    comment: '',
    year: 0,
    dateAdded: '',
    dateCreated: '',
    playCount: 0,
    bitrate: 0,
    sampleRate: 0,
    bitDepth: 0,
    fileType: '',
    storedType: null,
    path: '',
    missing: false,
    streaming: false,
    fileSize: 0,
    hasArtwork: false,
    trackNo: 0,
    analysed: false,
    myTags: [],
    cueStars: 0,
    cueCount: 0,
    phrase: false,
    ...row
  }
}

const titleOnly: DuplicateRules = { ...defaultDuplicateRules(), artist: 'off', durationTolerance: null }

function groupedIds(tracks: Track[], rules: DuplicateRules): string[][] {
  return duplicateGroups(tracks, rules).map((group) => group.map((item) => item.id).sort())
}

function presetRules(id: string): DuplicateRules {
  const preset = DUPLICATE_PRESETS.find((item) => item.id === id)
  assert.ok(preset)
  return preset.rules
}

describe('normalizeMatchText', () => {
  it('folds case and punctuation and keeps mix names', () => {
    assert.equal(normalizeMatchText('  Hello, WORLD! '), 'hello world')
    assert.equal(normalizeMatchText('A & B'), normalizeMatchText('A and B'))
    assert.notEqual(normalizeMatchText('Track (Original Mix)'), normalizeMatchText('Track (Dub Mix)'))
  })
})

describe('titleWithoutVersion', () => {
  for (const title of [
    'Song',
    'Song (Original Mix)',
    'Song (Extended Mix)',
    'Song [Extended]',
    'Song (Ext Mix)',
    'Song - Radio Edit',
    'Song - Extended Mix - Remastered 2011',
    'Song (12" Version)',
    'Song (Intro - Clean)',
    'Song Extended Mix',
    'Song feat. Singer',
    'Song ft Singer (Extended Mix)',
    'Song (feat. Singer) [Club Mix]',
    'Song featuring Singer - Extended Mix'
  ]) {
    it(`reads ${title} as Song`, () => assert.equal(titleWithoutVersion(title), 'song'))
  }

  for (const title of [
    'Song (X Remix)',
    'Song [X Remix]',
    'Song - X Remix',
    'Song (X Extended Remix)',
    'Song (X Ext Remix)',
    'Song (X Remix Extended)',
    'Song - X Extended Remix',
    'Song (X Remix) [Extended Mix]',
    'Song (X Remix - Radio Edit)'
  ]) {
    it(`reads ${title} as the X remix`, () => assert.equal(titleWithoutVersion(title), 'song x remix'))
  }

  it('keeps words that are part of the title', () => {
    assert.equal(titleWithoutVersion('Extended Mix'), 'extended mix')
    assert.equal(titleWithoutVersion('(Original Mix)'), 'original mix')
    assert.equal(titleWithoutVersion('Prince - 1999'), 'prince 1999')
    assert.equal(titleWithoutVersion('Song (Part 2)'), 'song part 2')
    assert.equal(titleWithoutVersion('6 Ft Under'), '6 ft under')
    assert.equal(titleWithoutVersion('Song (Dub Mix)'), 'song dub mix')
  })
})

describe('titleWithoutRemixer', () => {
  for (const title of ['Song (X Remix)', 'Song - X Remix', 'Song (Dub)', 'Song [VIP Mix]', 'Song (Extended Mix)']) {
    it(`reads ${title} as Song`, () => assert.equal(titleWithoutRemixer(title), 'song'))
  }

  it('keeps other bracketed and dashed text', () => {
    assert.equal(titleWithoutRemixer('Song (Part 2)'), 'song part 2')
    assert.equal(titleWithoutRemixer('Artist - Live Forever'), 'artist live forever')
  })
})

describe('artistNames', () => {
  it('splits collaborations and featured artists', () => {
    assert.deepEqual(artistNames('A & B, C feat. D'), ['a', 'b', 'c', 'd'])
    assert.deepEqual(artistNames('A x B vs. C'), ['a', 'b', 'c'])
  })

  it('keeps separators inside a name', () => {
    assert.deepEqual(artistNames('Malcolm X'), ['malcolm x'])
    assert.deepEqual(artistNames('Sandy'), ['sandy'])
  })
})

describe('artistWords', () => {
  it('leaves out words many artists share', () => {
    assert.deepEqual(artistWords('DJ Swisherman & The Sniffers'), ['swisherman', 'sniffers'])
  })

  it('keeps a name made only of common words', () => {
    assert.deepEqual(artistWords('The The'), ['the the'])
  })
})

describe('duplicateGroups', () => {
  it('does not link artists by a shared word when only the artist identifies the song', () => {
    const tracks = [
      track({ id: 'a', title: 'One', artist: 'Sam Smith' }),
      track({ id: 'b', title: 'Two', artist: 'Sam Gellaitry' })
    ]
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, title: 'off', artist: 'shared' }), [])
  })

  it('matches the same artists in any order', () => {
    const tracks = [
      track({ id: 'a', title: 'Star (A & B Remix)', artist: 'Skream & Benga Fred again.. Amyl and The Sniffers' }),
      track({ id: 'b', title: 'Star (A and B Remix)', artist: 'Fred again.. Amyl and The Sniffers Skream & Benga' })
    ]
    assert.deepEqual(groupedIds(tracks, presetRules('copies')), [['a', 'b']])
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, title: 'off', artist: 'shared' }), [['a', 'b']])
  })

  it('groups an edit and an extended mix whose artists were run together', () => {
    const tracks = [
      track({ id: 'edit', title: 'Yosemite (Edit)', artist: 'Kettama; Interplanetary Criminal', bpm: 144 }),
      track({ id: 'extended', title: 'Yosemite (Extended)', artist: 'Interplanetary Criminal Kettama', bpm: 144 })
    ]
    assert.deepEqual(groupedIds(tracks, presetRules('versions')), [['edit', 'extended']])
    assert.deepEqual(groupedIds(tracks, presetRules('remixes')), [['edit', 'extended']])
  })

  it('groups the same title and artist within the duration tolerance', () => {
    const tracks = [
      track({ id: 'a', title: 'Song', artist: 'DJ', duration: 180 }),
      track({ id: 'b', title: 'song', artist: 'dj', duration: 182 }),
      track({ id: 'c', title: 'Song', artist: 'DJ', duration: 190 }),
      track({ id: 'd', title: 'Other', artist: 'DJ', duration: 180 })
    ]
    assert.deepEqual(groupedIds(tracks, defaultDuplicateRules()), [['a', 'b']])
  })

  it('matches every pair of durations within the tolerance', () => {
    for (let start = 180; start < 190; start++) {
      const tracks = [
        track({ id: 'a', title: 'Song', duration: start }),
        track({ id: 'b', title: 'Song', duration: start + 2 })
      ]
      assert.deepEqual(groupedIds(tracks, defaultDuplicateRules()), [['a', 'b']], `${start}s`)
    }
  })

  it('leaves a blank title out when title matching is on', () => {
    const tracks = [track({ id: 'a', title: '  ', artist: 'DJ' }), track({ id: 'b', title: '', artist: 'DJ' })]
    assert.deepEqual(groupedIds(tracks, defaultDuplicateRules()), [])
  })

  it('splits on file size and skips an unknown size', () => {
    const tracks = [
      track({ id: 'a', title: 'Song', fileSize: 10 }),
      track({ id: 'b', title: 'Song', fileSize: 10 }),
      track({ id: 'c', title: 'Song', fileSize: 11 }),
      track({ id: 'd', title: 'Song', fileSize: 0 }),
      track({ id: 'e', title: 'Song', fileSize: 0 })
    ]
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, fileSize: true }), [['a', 'b']])
  })

  it('needs a field that identifies the song', () => {
    const tracks = [track({ id: 'a', title: 'Song', bpm: 128 }), track({ id: 'b', title: 'Song', bpm: 128 })]
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, title: 'off', bpmTolerance: 1 }), [])
  })

  it('leaves a blank artist out when only the artist identifies the song', () => {
    const tracks = [track({ id: 'a', title: 'One' }), track({ id: 'b', title: 'Two' })]
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, title: 'off', artist: 'exact' }), [])
  })

  it('compares BPM within the tolerance and skips an unknown BPM', () => {
    const tracks = [
      track({ id: 'a', title: 'Song', bpm: 127.8 }),
      track({ id: 'b', title: 'Song', bpm: 128.3 }),
      track({ id: 'half', title: 'Song', bpm: 64 }),
      track({ id: 'unknown', title: 'Song', bpm: 0 })
    ]
    const rules = { ...titleOnly, bpmTolerance: 0.5 }
    assert.deepEqual(groupedIds(tracks, rules), [['a', 'b']])
    assert.deepEqual(groupedIds(tracks, { ...rules, halfAndDoubleTime: true }), [['a', 'b', 'half']])
  })

  it('compares keys across notations up to the loosest match', () => {
    const tracks = [
      track({ id: 'a', title: 'Song', key: '8A' }),
      track({ id: 'same', title: 'Song', key: 'Am' }),
      track({ id: 'relative', title: 'Song', key: '8B' }),
      track({ id: 'adjacent', title: 'Song', key: '7A' }),
      track({ id: 'far', title: 'Song', key: '2A' }),
      track({ id: 'unknown', title: 'Song' })
    ]
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, key: 'same' }), [['a', 'same']])
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, key: 'relative' }), [['a', 'relative', 'same']])
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, key: 'adjacent' }), [['a', 'adjacent', 'relative', 'same']])
  })

  it('lists a track once when it shares several artists', () => {
    const tracks = [
      track({ id: 'both', title: 'Song', artist: 'A & B' }),
      track({ id: 'a', title: 'Song', artist: 'A' }),
      track({ id: 'b', title: 'Song', artist: 'B' }),
      track({ id: 'c', title: 'Song', artist: 'C' })
    ]
    assert.deepEqual(groupedIds(tracks, { ...titleOnly, artist: 'shared' }), [['a', 'b', 'both']])
  })
})

describe('duplicate presets', () => {
  const tracks = [
    track({ id: 'original', title: 'Song (Original Mix)', artist: 'A', bpm: 126, duration: 210 }),
    track({ id: 'extended', title: 'Song (Extended Mix)', artist: 'A feat. B', bpm: 126, duration: 380 }),
    track({ id: 'remix', title: 'Song (X Remix)', artist: 'A', bpm: 174, duration: 240 })
  ]

  it('widens from copies to versions to remixes', () => {
    assert.deepEqual(groupedIds(tracks, presetRules('copies')), [])
    assert.deepEqual(groupedIds(tracks, presetRules('versions')), [['extended', 'original']])
    assert.deepEqual(groupedIds(tracks, presetRules('remixes')), [['extended', 'original', 'remix']])
  })

  it('recognises a preset until a field changes', () => {
    assert.equal(presetOf(defaultDuplicateRules()), 'copies')
    assert.equal(presetOf({ ...defaultDuplicateRules(), key: 'same' }), null)
  })
})

describe('saved duplicate views', () => {
  it('upgrades a view saved with on and off fields', () => {
    const stored = {
      id: 'v',
      name: 'Mine',
      type: 'duplicates',
      match: { title: true, artist: false, duration: true, fileSize: true },
      durationSlack: 5
    }
    const upgraded = {
      id: 'v',
      name: 'Mine',
      type: 'duplicates',
      rules: { ...titleOnly, durationTolerance: 5, fileSize: true }
    }
    assert.deepEqual(keepViews([stored]), [upgraded])
    assert.deepEqual(keepViews([upgraded]), [upgraded])
  })

  it('drops a view with unknown rules', () => {
    const view = { id: 'v', name: 'Mine', type: 'duplicates', rules: { ...titleOnly, title: 'fuzzy' } }
    assert.deepEqual(keepViews([view]), [])
  })
})

describe('rankCopies', () => {
  it('puts the higher quality analysed copy first', () => {
    const ranked = rankCopies(
      [
        track({ id: 'mp3', title: 'Song', bitrate: 320, analysed: false, cueCount: 4, path: 'b.mp3' }),
        track({ id: 'wav', title: 'Song', bitrate: 1411, analysed: true, cueCount: 0, path: 'a.wav' })
      ],
      new Set(['mp3'])
    )
    assert.deepEqual(
      ranked.map((item) => item.id),
      ['wav', 'mp3']
    )
  })

  it('keeps the copies of each version together', () => {
    const ranked = rankCopies(
      [
        track({ id: 'extended-mp3', title: 'Song (Extended Mix)', bitrate: 320 }),
        track({ id: 'original', title: 'Song', bitrate: 900 }),
        track({ id: 'extended-wav', title: 'Song (Extended Mix)', bitrate: 1411 })
      ],
      new Set()
    )
    assert.deepEqual(
      ranked.map((item) => item.id),
      ['extended-wav', 'extended-mp3', 'original']
    )
  })
})
