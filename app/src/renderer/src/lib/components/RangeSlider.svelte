<script lang="ts">
  import type { ClassValue, HTMLInputAttributes } from 'svelte/elements'

  let {
    min,
    max,
    step,
    value,
    label,
    valueText,
    class: klass,
    onchange,
    ...attributes
  }: Omit<HTMLInputAttributes, 'class' | 'value' | 'onchange'> & {
    min: number
    max: number
    step: number
    value: number
    label: string
    valueText: string
    class?: ClassValue
    onchange: (value: number) => void
  } = $props()

  const filledPercent = $derived((100 * (value - min)) / (max - min))
</script>

<input
  {...attributes}
  class={['range-slider', klass]}
  type="range"
  {min}
  {max}
  {step}
  {value}
  aria-label={label}
  aria-valuetext={valueText}
  style:--filled="{filledPercent}%"
  oninput={(e) => onchange(Number(e.currentTarget.value))}
/>
