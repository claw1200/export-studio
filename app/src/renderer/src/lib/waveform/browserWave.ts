import type { BrowserWave } from '$lib/browserPreview.svelte'
import type { Seconds } from '$lib/deck/clock'
import type { WaveformPrefs } from '$lib/deck/display.svelte'
import { drawRgbOverview, drawStackedBands } from './analysis'
import { drawAtHeightScale } from './canvas'

function rgbColors(prefs: WaveformPrefs, wave: BrowserWave, duration: Seconds): Uint8Array | undefined {
  const { rgbLength, bands, bandLength } = wave
  const timedBands = duration > 0 ? bands : undefined
  return prefs.rgbColors(wave.colors, rgbLength / duration, rgbLength, timedBands, bandLength / duration)
}

export function drawBrowserWave(
  ctx: CanvasRenderingContext2D,
  wave: BrowserWave,
  prefs: WaveformPrefs,
  duration: Seconds
): void {
  const { width: pw, height: ph } = ctx.canvas
  const bands = prefs.mode === '3band' ? wave.bands : null
  const colors = rgbColors(prefs, wave, duration)
  drawAtHeightScale(ctx, ph, prefs.heightScales.overview, 'bottom', (scaledPh) => {
    if (bands) drawStackedBands(ctx, bands, pw, scaledPh)
    else if (wave.heights && colors) drawRgbOverview(ctx, wave.heights, colors, wave.rgbLength, pw, scaledPh)
    else if (wave.bands) drawStackedBands(ctx, wave.bands, pw, scaledPh)
  })
}
