/**
 * Film the bot: npm run film -- --course long-water --preset easy --bot alien --out /tmp/alien.mp4. Needs ffmpeg.
 * The pictures are taken one by one, so a machine without a graphics card makes the same film, only later.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { chromium } from 'playwright'
import { createServer } from 'vite'

const { values } = parseArgs({
    options: {
        course: { type: 'string', default: 'long-water' },
        preset: { type: 'string', default: 'easy' },
        bot: { type: 'string', default: 'alien' },
        from: { type: 'string', default: '0' },
        seconds: { type: 'string', default: '30' },
        out: { type: 'string', default: 'film.mp4' },
        pages: { type: 'string', default: '4' },
    },
})
const FPS = 30
const frames = Math.round(Number(values.seconds) * FPS)
const pages = Number(values.pages)
const folder = mkdtempSync(path.join(tmpdir(), 'film-'))
const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'error',
    server: { port: 5198 },
})
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

/** Each page films its own stretch: the run is the same every time, so the stretches fit together. */
const film = async (part: number): Promise<void> => {
    const first = Math.floor((frames * part) / pages)
    const last = Math.floor((frames * (part + 1)) / pages)
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.setDefaultTimeout(60_000)
    const { course, preset, bot, from } = values
    const at = (Number(from) + first / FPS).toFixed(4)
    const query = new URLSearchParams({ gl: '1', course, preset, bot, at, pitch: '-0.14' })
    await page.goto(`http://localhost:5198/?${query.toString()}`)
    await page.waitForSelector('html[data-ready="1"]')
    for (let i = first; i < last; i += 1) {
        /* oxlint-disable no-await-in-loop -- one picture after the other is what a film is */
        await page.evaluate((ms) => {
            const advance: unknown = Reflect.get(globalThis, 'advance')
            if (typeof advance === 'function') {
                advance(ms)
            }
        }, 1000 / FPS)
        await page.screenshot({
            path: path.join(folder, `${String(i).padStart(5, '0')}.jpg`),
            type: 'jpeg',
            quality: 90,
        })
        /* oxlint-enable no-await-in-loop */
    }
    await page.close()
}
await Promise.all(Array.from({ length: pages }, (_, part) => film(part)))
await browser.close()
await server.close()
const made = spawnSync(
    'ffmpeg',
    [
        ...['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(folder, '%05d.jpg')],
        ...['-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', values.out],
    ],
    { stdio: 'inherit' },
)
rmSync(folder, { recursive: true })
process.exitCode = made.status ?? 1
