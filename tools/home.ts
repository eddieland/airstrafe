/**
 * The first screen, as a player meets it: on every screen it fits without scrolling, it stays the same when the game
 * grows, and it answers to a finger, a mouse, keys and a controller. `node tools/home.ts [words]` plays the ones whose
 * name has that in it. `--shots <folder>` keeps pictures. CI runs it.
 */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'
import type { BrowserContext, Page } from 'playwright'
import { createServer } from 'vite'

import { likeAnIphone } from './without.ts'

const failed: string[] = []
const only = process.argv.slice(2).find((word, i, all) => !word.startsWith('--') && all[i - 1] !== '--shots') ?? ''
const shotsAt = process.argv.indexOf('--shots')
const folder = shotsAt === -1 ? null : (process.argv[shotsAt + 1] ?? null)
if (folder !== null) {
    mkdirSync(folder, { recursive: true })
}

const root = fileURLToPath(new URL('..', import.meta.url))
const server = await createServer({ root, logLevel: 'error', server: { port: 5196 } })
await server.listen()
const [address = ''] = server.resolvedUrls?.local ?? []
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

interface Screen {
    name: string
    width: number
    height: number
    /** What the notch and the home bar take. */
    safe?: { top: number; right: number; bottom: number; left: number }
    desk?: true
}
const PHONE: Screen = { name: 'iPhone upright', width: 393, height: 689 }
const DESK: Screen = { name: 'desktop', width: 1280, height: 720, desk: true }
// Phones with the browser's bars showing.
const SCREENS: Screen[] = [
    PHONE,
    { name: 'iPhone sideways', width: 852, height: 330, safe: { top: 0, right: 59, bottom: 21, left: 59 } },
    { name: 'iPhone from the home screen', width: 393, height: 852, safe: { top: 59, right: 0, bottom: 34, left: 0 } },
    { name: 'small iPhone upright', width: 320, height: 454 },
    { name: 'small iPhone sideways', width: 568, height: 232 },
    { name: 'tablet', width: 820, height: 1106 },
    DESK,
    { name: 'low window', width: 1100, height: 420, desk: true },
]

const open = async (screen: Screen, before?: (context: BrowserContext) => Promise<void>): Promise<Page> => {
    const phone = screen.desk !== true
    const { width, height } = screen
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone })
    await before?.(context)
    const page = await context.newPage()
    page.setDefaultTimeout(20_000)
    page.on('pageerror', (error) => failed.push(`${screen.name}: ${error.message}`))
    if (phone) {
        await page.addInitScript(likeAnIphone)
        const cdp = await context.newCDPSession(page)
        await cdp.send('Emulation.setSafeAreaInsetsOverride', {
            insets: screen.safe ?? { top: 0, right: 0, bottom: 0, left: 0 },
        })
    }
    await page.goto(`${address}?gl=1`)
    await page.waitForSelector('html[data-ready="1"]')
    return page
}
const shot = async (page: Page, name: string): Promise<void> => {
    if (folder !== null) {
        await page.screenshot({ path: `${folder}/${name.replaceAll(/\W+/gu, '-')}.png` })
    }
}
const title = (page: Page): Promise<string> => page.locator('#home h1').innerText()
const line = (page: Page): Promise<string> => page.locator('.line').innerText()
const running = async (page: Page): Promise<void> => {
    await page.waitForSelector('#home', { state: 'hidden' })
    await page.waitForFunction(() => Number(document.querySelector('.clock')?.textContent) > 0.3)
}

/** The game two courses, two modes and ten rivals from now. Only the lists are longer. */
const grow = async (context: BrowserContext): Promise<void> => {
    const add = async (file: string, more: string): Promise<void> => {
        await context.route(`**/src/${file}*`, async (route) => {
            const response = await route.fetch()
            await route.fulfill({ response, body: `${await response.text()}\n${more}` })
        })
    }
    await add(
        'app/lists.ts',
        `PLACES.push({ ...PLACES[1], id: 'night-harbor', name: 'Night Harbor' },
                     { ...PLACES[1], id: 'glass', name: 'Glass' })
         MODES.push({ id: 'relay', name: 'Relay', about: 'Hand it on at each gate.' },
                    { id: 'still', name: 'Still', about: 'The slowest clean run.' })`,
    )
    await add(
        'ladder/people.ts',
        `PEOPLE.push(...Array.from({ length: 10 }, (_, i) =>
                     ({ ...PEOPLE[1], id: 'new' + i, name: 'Newcomer ' + (i + 1) })))`,
    )
}

/** Where everything on the first screen is, and nothing about what it says. */
const layout = (page: Page): Promise<{ what: string; box: number[] }[]> =>
    page.evaluate(() =>
        [...document.querySelectorAll('#home :is(h1, p, button, .marks), #corners > *')].map((element) => {
            const { left, top, right, bottom } = element.getBoundingClientRect()
            const what = `${element.tagName.toLowerCase()}.${element.className}`
            return { what, box: [left, top, right, bottom].map(Math.round) }
        }),
    )

const fits = async (screen: Screen): Promise<void> => {
    const page = await open(screen)
    const { width, height, safe = { top: 0, right: 0, bottom: 0, left: 0 } } = screen
    const now = await layout(page)
    for (const { what, box } of now) {
        const [left = 0, top = 0, right = 0, bottom = 0] = box
        // Around an icon there is room to press, which may reach a little under the notch.
        const air = what.includes('icon') ? 11 : 0
        const inside =
            left >= safe.left - air &&
            top >= safe.top - air &&
            right <= width - safe.right + air &&
            bottom <= height - safe.bottom + air
        assert.ok(inside, `${what} is out of sight or under the notch: ${box.join(', ')}`)
        assert.ok(!what.startsWith('button') || (right - left >= 44 && bottom - top >= 44), `${what} is small`)
    }
    for (const [i, a] of now.entries()) {
        for (const b of now.slice(i + 1)) {
            const [al = 0, at = 0, ar = 0, ab = 0] = a.box
            const [bl = 0, bt = 0, br = 0, bb = 0] = b.box
            assert.ok(ar <= bl || br <= al || ab <= bt || bb <= at, `${a.what} lies over ${b.what}`)
        }
    }
    assert.ok(
        await page.evaluate(() => {
            const { scrollHeight, scrollWidth, clientHeight, clientWidth } = document.querySelector('#home') as Element
            return scrollHeight <= clientHeight && scrollWidth <= clientWidth
        }),
        'nothing to scroll',
    )
    await shot(page, `${screen.name} now`)
    await page.context().close()

    const later = await open(screen, grow)
    assert.deepEqual(await layout(later), now, 'the same with five places, five modes and seventeen rivals')
    await shot(later, `${screen.name} grown`)
    await later.locator('.line').click()
    assert.equal(await later.locator('.modes .option').count(), 5)
    await later.waitForFunction(() => document.querySelectorAll('.rival').length >= 18)
    // The sheet has slid in.
    await later.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)))
    // Play stays in reach under the longer lists.
    const play = await later.locator('.sheet[open] .play').boundingBox()
    assert.ok(play !== null && play.y + play.height <= height - safe.bottom)
    await shot(later, `${screen.name} grown sheet`)
    await later.context().close()
}

const swipe = async (page: Page, from: [number, number], by: number): Promise<void> => {
    const cdp = await page.context().newCDPSession(page)
    const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number): Promise<void> => {
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ id: 1, x, y: from[1] }] })
    }
    await send('touchStart', from[0])
    for (let i = 1; i <= 5; i += 1) {
        await send('touchMove', from[0] + (by * i) / 5)
    }
    await send('touchEnd', from[0] + by)
}

const plug = (page: Page): Promise<void> =>
    page.evaluate(() => {
        const pad = {
            index: 0,
            connected: true,
            mapping: 'standard',
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        }
        Object.assign(globalThis, { madeUpPad: pad })
        navigator.getGamepads = () => [pad] as unknown as (Gamepad | null)[]
    })
const press = async (page: Page, ...buttons: number[]): Promise<void> => {
    for (const button of buttons) {
        for (const pressed of [true, false]) {
            await page.evaluate(
                async ([at, down]) => {
                    const { madeUpPad } = globalThis as unknown as { madeUpPad: { buttons: { pressed: boolean }[] } }
                    Object.assign(madeUpPad.buttons[at] ?? {}, { pressed: down })
                    // Read once a frame.
                    for (let i = 0; i < 2; i += 1) {
                        await new Promise((done) => requestAnimationFrame(done))
                    }
                },
                [button, pressed] as const,
            )
        }
    }
}
const [BOTTOM, RIGHT_FACE, START, UP, DOWN, RIGHT] = [0, 1, 9, 12, 13, 15]

const CASES: [string, () => Promise<void>][] = [
    ...SCREENS.map((screen): [string, () => Promise<void>] => [screen.name, () => fits(screen)]),
    [
        'one tap and a new player surfs',
        async () => {
            const page = await open(PHONE)
            assert.equal(await title(page), 'First Light')
            await page.tap('.play')
            await running(page)
            await page.context().close()
        },
    ],
    [
        'swiping',
        async () => {
            const page = await open(PHONE)
            await swipe(page, [300, 350], -160)
            assert.equal(await title(page), 'Long Water')
            await swipe(page, [100, 350], 160)
            assert.equal(await title(page), 'First Light')
            await swipe(page, [100, 350], 160)
            assert.equal(await title(page), 'Open Hills')
            const play = await page.locator('#home .play').boundingBox()
            assert.ok(play)
            await swipe(page, [300, play.y + 30], -160)
            assert.equal(await title(page), 'First Light')
            assert.ok(await page.locator('#home').isVisible(), 'a swipe over Play does not play')
            await swipe(page, [200, 350], -30)
            assert.equal(await title(page), 'First Light', 'a short one goes back')
            await page.context().close()
        },
    ],
    [
        'what was chosen is remembered',
        async () => {
            const page = await open(PHONE)
            await page.tap('[aria-label="The next place"]')
            await page.tap('.settings-door')
            await page.tap('.settings :text("Modern")')
            await page.tap('.settings header .icon')
            await page.tap('.line')
            await page.tap('.rival[data-who="sable"]')
            await page.tap('.plays header .icon')
            await page.reload()
            await page.waitForSelector('html[data-ready="1"]')
            assert.equal(await title(page), 'Long Water')
            assert.match(await line(page), /^Against Sable/u)
            await page.tap('.settings-door')
            assert.match(await page.locator('.settings [aria-pressed="true"]').last().innerText(), /^Modern/u)
            await page.context().close()
        },
    ],
    [
        'keys',
        async () => {
            const page = await open(DESK)
            await page.keyboard.press('ArrowRight')
            assert.equal(await title(page), 'Long Water')
            await page.keyboard.press('ArrowLeft')
            await page.click('.line')
            await page.keyboard.press('ArrowRight')
            await page.keyboard.press('Escape')
            assert.equal(await title(page), 'First Light', 'the arrows belong to the sheet while it is open')
            await page.locator('.play').first().focus()
            await page.keyboard.press('Enter')
            await page.waitForSelector('#home', { state: 'hidden' })
            await page.context().close()
        },
    ],
    [
        'a controller',
        async () => {
            const page = await open(DESK)
            await plug(page)
            await press(page, RIGHT)
            assert.equal(await title(page), 'Long Water')
            // Up from the first thing to the message of the day, which no press may play through.
            await page.locator('.notice-door').focus()
            await press(page, BOTTOM)
            await page.waitForSelector('.notice[open]')
            await press(page, START)
            assert.equal(await page.locator('.notice').count(), 0)
            assert.ok(await page.locator('#home').isVisible(), 'Start closes the board and plays nothing')
            await page.locator('.line').focus()
            await press(page, BOTTOM)
            await page.waitForSelector('.plays[open]')
            await press(page, UP, UP, DOWN, RIGHT_FACE)
            assert.equal(await page.locator('.plays[open]').count(), 0)
            await press(page, START)
            await page.waitForSelector('#home', { state: 'hidden' })
            await page.context().close()
        },
    ],
]

const waiting = CASES.filter(([name]) => name.includes(only))
/** Side by side, as many as a small machine can draw. */
await Promise.all(
    Array.from({ length: 4 }, async () => {
        for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
            const [name, play] = next
            try {
                await play()
                process.stdout.write(`${name}\n`)
            } catch (error) {
                failed.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
            }
        }
    }),
)
await browser.close()
await server.close()
for (const text of failed) {
    process.stdout.write(`FAILED ${text}\n`)
}
process.exitCode = failed.length === 0 ? 0 : 1
