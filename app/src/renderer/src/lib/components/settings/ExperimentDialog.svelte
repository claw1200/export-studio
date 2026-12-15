<script lang="ts">
  import type { SettingsPageComponent } from './experiments'
  import Modal from '../Modal.svelte'

  let { title, page: Page, onclose }: { title: string; page: SettingsPageComponent; onclose: () => void } = $props()
</script>

<Modal label="{title} settings" class="w-[560px] overflow-hidden" {onclose}>
  <div class="flex max-h-[calc(100vh-48px)]">
    <Page {title} />
  </div>
</Modal>
