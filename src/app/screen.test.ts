import assert from 'node:assert/strict'
import { test } from 'node:test'

import { verticalFov } from './lens.ts'
import { createPace, LEAST } from './pace.ts'

/** Play a phone whose frame takes `fixedMs` plus time for its pixels, and never less than its screen's own beat. */
const phone = (seconds: number, fixedMs: number, pixelMs: (t: number) => number, beatMs = 1000 / 60): number[] => {
    const pace = createPace()
    const shares = [1]
    for (let t = 0; t < seconds * 1000; ) {
        const share = shares.at(-1) ?? 1
        const work = fixedMs + pixelMs(t / 1000) * share * share
        const ms = Math.max(1, Math.ceil(work / beatMs)) * beatMs
        t += ms
        const next = pace.frame(ms)
        if (next !== null) {
            shares.push(next)
        }
    }
    return shares
}

test('a fast phone stays sharp', () => {
    assert.deepEqual(phone(60, 4, () => 9), [1])
})

test('a slow phone settles at fewer pixels, and does not keep changing', () => {
    const shares = phone(120, 4, () => 19)
    const last = shares.at(-1) ?? 1
    assert.ok(last < 1 && last > LEAST * 0.99)
    assert.ok(shares.length <= 12, shares.join(' '))
})

test('a phone that was only hot for a while gets its sharpness back', () => {
    const shares = phone(180, 4, (t) => (t < 20 ? 24 : 8))
    assert.ok(Math.min(...shares) < 1)
    assert.equal(shares.at(-1), 1)
})

test('where the pixels are not what is slow, it stays sharp', () => {
    assert.equal(phone(120, 4, () => 5, 1000 / 30).at(-1), 1, 'low power mode')
    assert.equal(phone(120, 40, () => 1).at(-1), 1, 'a slow processor')
})

test('a phone far too slow for the game still gets all the help there is', () => {
    assert.equal(phone(240, 10, () => 400).at(-1)?.toFixed(3), LEAST.toFixed(3))
})

test('a pause is not a slow frame', () => {
    const pace = createPace()
    for (let i = 0; i < 500; i += 1) {
        assert.equal(pace.frame(i % 10 === 0 ? 4000 : 16), null)
    }
})

const sideToSide = (vertical: number, aspect: number): number =>
    (Math.atan(Math.tan((vertical * Math.PI) / 360) * aspect) * 360) / Math.PI

test('the field of view fits a phone both ways up, and a monitor sees what it always did', () => {
    for (const fov of [95, 119]) {
        const upright = verticalFov(fov, 440 / 796, true)
        assert.ok(sideToSide(upright, 440 / 796) >= 60 && upright < 108, `${upright}`)
        assert.ok(sideToSide(verticalFov(fov, 956 / 390, true), 956 / 390) <= 122.01)
        assert.ok(Math.abs(sideToSide(verticalFov(fov, 4 / 3, false), 4 / 3) - fov) < 1e-9)
    }
})
