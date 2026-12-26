import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import express from 'express'
import { afterAll, describe, expect, it } from 'vitest'
import { createAdminRouter } from '../../src/server/api/admin.js'
import type { Mailer } from '../../src/server/mailer.js'

describe('admin SPA shell', () => {
  const made: string[] = []
  afterAll(async () => {
    await Promise.all(made.map((dir) => rm(dir, { recursive: true, force: true })))
  })

  it('is served when installed under a dot folder', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'mailery-'))
    made.push(root)
    const spaDir = path.join(root, '.hidden', 'spa')
    await mkdir(spaDir, { recursive: true })
    await writeFile(path.join(spaDir, 'index.html'), '<title>shell</title>')

    const app = express()
    // The shell reads nothing from the mailer; the API routes are not asked for.
    app.use('/admin/mailer', createAdminRouter({ collections: {}, config: {} } as unknown as Mailer, { spaDir }))
    const server = app.listen(0)
    try {
      const { port } = server.address() as { port: number }
      const res = await fetch(`http://127.0.0.1:${port}/admin/mailer/flows`)
      expect(res.status).toBe(200)
      expect(await res.text()).toContain('shell')
    } finally {
      server.close()
    }
  })
})
