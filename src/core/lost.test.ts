import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createLookout } from './lost.ts'
import { createRandom } from './math.ts'
import { BACK, FORWARD, LEFT, RIGHT } from './move.ts'
import { makeBot, makeCourse } from './play.ts'
import type { CourseId } from './play.ts'
import { copyRun, createRun, createRunner } from './run.ts'
import type { Run } from './run.ts'
import { clonePreset, steppingOf } from './settings.ts'
import type { PresetId } from './settings.ts'

const FALLS: [CourseId, PresetId, number][] = [
    ['first-light', 'source', 16],
    ['first-light', 'cs16', 10],
    ['first-light', 'easy', 30],
    ['long-water', 'easy', 5],
]

test('a lost run is told long before the fall is called, and no hand could have saved it', () => {
    const random = createRandom(11)
    const some = [FORWARD, BACK, LEFT, RIGHT, FORWARD | LEFT, FORWARD | RIGHT]
    const soonerMs: number[] = []
    for (const [id, preset, seeds] of FALLS) {
        const settings = clonePreset(preset)
        const course = makeCourse(id, settings)
        const { wallMs } = steppingOf(settings)
        const step = createRunner(course, settings)
        const isLost = createLookout(course, settings)
        /** Turns and strafes to get back, for as long as the fall takes. */
        const tries = (from: Run): boolean => {
            const run = copyRun(from)
            let yaw = random() * 65_536
            let keys = some[Math.floor(random() * some.length)] ?? LEFT
            const spin = (random() - 0.5) * 110_000 * (wallMs / 1000)
            for (let ms = 0; ms < 3000; ms += wallMs) {
                yaw = (yaw + spin + 65_536) % 65_536
                keys = random() < 0.01 ? (some[Math.floor(random() * some.length)] ?? LEFT) : keys
                step(run, { yaw: Math.floor(yaw), keys })
                if (run.news === 'fall') {
                    return false
                }
                if (run.mover.onRamp || run.phase === 'finished') {
                    return true
                }
            }
            return false
        }
        for (let seed = 1; seed <= seeds; seed += 1) {
            const run = createRun(course, settings)
            const bot = makeBot(settings, 'beginner', seed)
            let lostAt: number | null = null
            while (run.phase !== 'finished' && run.tick * wallMs < 40_000) {
                step(run, bot(run))
                if (run.news === 'fall') {
                    soonerMs.push(lostAt === null ? 0 : (run.tick - lostAt) * wallMs)
                    lostAt = null
                } else if (lostAt !== null) {
                    assert.ok(!run.mover.onRamp, `${id} ${preset} ${seed} at ${run.tick}`)
                } else if (isLost(run)) {
                    lostAt = run.tick
                    assert.ok(![1, 2, 3, 4, 5, 6].some(() => tries(run)), `${id} ${preset} ${seed} at ${run.tick}`)
                }
            }
            assert.ok(run.phase !== 'finished' || lostAt === null)
        }
    }
    soonerMs.sort((a, b) => a - b)
    assert.ok(soonerMs.length > 40)
    assert.ok((soonerMs[Math.floor(soonerMs.length / 2)] ?? 0) > 700)
})

test('an expert is never lost', () => {
    for (const [id, preset] of FALLS) {
        const settings = clonePreset(preset)
        const course = makeCourse(id, settings)
        const run = createRun(course, settings)
        const step = createRunner(course, settings)
        const isLost = createLookout(course, settings)
        const bot = makeBot(settings, 'expert', 3)
        while (run.phase !== 'finished' && run.tick < 20_000 && run.falls === 0) {
            step(run, bot(run))
            assert.ok(!isLost(run) || run.falls > 0, `${id} ${preset} at ${run.tick}`)
        }
        assert.equal(run.phase, 'finished')
    }
})
