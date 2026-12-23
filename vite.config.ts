import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vite'

const config = defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: './',
    build: { target: 'es2023' },
})

// oxlint-disable-next-line import/no-default-export -- how Vite finds its config
export default config
