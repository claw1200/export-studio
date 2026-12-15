<script lang="ts">
  import type { Experiment } from './experiments'
  import Modal from '../Modal.svelte'

  let { experiment, onclose }: { experiment: Experiment; onclose: () => void } = $props()

  const title = $derived(experiment.enabled.label)
</script>

<Modal label="{title} settings" class="w-[560px] overflow-hidden" {onclose}>
  <div class="flex max-h-[calc(100vh-48px)]">
    <experiment.page {title} />
  </div>
</Modal>
