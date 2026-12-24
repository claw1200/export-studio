import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    resolve: {
      alias: { $main: resolve('src/main') }
    }
  },
  preload: {},
  renderer: {
    resolve: {
      alias: { $lib: resolve('src/renderer/src/lib') }
    },
    plugins: [svelte(), tailwindcss()]
  }
})
