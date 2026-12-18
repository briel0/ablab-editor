import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Dev-only endpoints used by /tools/thumbs.html to write catalog thumbnails
// and the catalog index. Never part of the production build.
function catalogWriter(): Plugin {
  const ID = /^[a-z0-9-]{1,40}$/
  return {
    name: 'ablab-catalog-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__ablab/', (req, res) => {
        if (req.method !== 'POST') return res.writeHead(405).end()
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          const body = Buffer.concat(chunks)
          const url = new URL(req.url ?? '', 'http://x')
          if (url.pathname === '/thumb') {
            const id = url.searchParams.get('id') ?? ''
            if (!ID.test(id) || body.toString('ascii', 1, 4) !== 'PNG') return res.writeHead(400).end()
            mkdirSync(resolve('public/thumbs'), { recursive: true })
            writeFileSync(resolve('public/thumbs', `${id}.png`), body)
          } else if (url.pathname === '/catalog') {
            JSON.parse(body.toString('utf8')) // must be valid JSON
            writeFileSync(resolve('src/catalog/catalog.json'), body)
          } else return res.writeHead(404).end()
          res.writeHead(204).end()
        })
      })
    },
  }
}

// Gives @react-three/fiber only the three.js classes the app uses, so the rest
// is left out of the bundle (src/scene/r3fThree.ts). Build only: the dev server
// pre-bundles fiber with the whole of three.
function slimThree(): Plugin {
  return {
    name: 'ablab-slim-three',
    apply: 'build',
    enforce: 'pre',
    resolveId(id, importer) {
      if (id === 'three' && importer?.replace(/\\/g, '/').includes('/@react-three/fiber/'))
        return resolve('src/scene/r3fThree.ts')
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), slimThree(), catalogWriter()],
})
