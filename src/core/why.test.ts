import assert from 'node:assert/strict'
import { test } from 'node:test'

import { FORWARD, LEFT, RESPAWN, RIGHT } from './move.ts'
import type { Input } from './move.ts'
import { makeBot, makeCourse } from './play.ts'
import { createRun, createRunner } from './run.ts'
import type { Run } from './run.ts'
import { clonePreset } from './settings.ts'
import type { PresetId } from './settings.ts'
import { createWitness } from './why.ts'
import type { Fall } from './why.ts'

/** An expert who makes one mistake on purpose, until the first falls on First Light. */
const spoiled = (preset: PresetId, spoil: (run: Run, input: Input) => void, most = 6): (Fall | null)[] => {
    const settings = clonePreset(preset)
    const course = makeCourse('first-light', settings)
    const falls: (Fall | null)[] = []
    for (let seed = 1; seed <= 6 && falls.length < most; seed += 1) {
        const run = createRun(course, settings)
        const step = createRunner(course, settings)
        const witness = createWitness(course, settings)
        const bot = makeBot(settings, 'expert', seed)
        while (run.phase !== 'finished' && run.tick < 6000 && falls.length < most) {
            const input = { ...bot(run) }
            spoil(run, input)
            step(run, input)
            const fall = witness.after(run, input)
            if (run.news === 'fall') {
                falls.push(fall)
            } else {
                assert.equal(fall, null)
            }
        }
    }
    assert.ok(falls.length > 0, 'the mistake makes nobody fall')
    return falls
}
const turned = (input: Input, degrees: number): void => {
    input.yaw = (input.yaw + Math.round((degrees / 360) * 65_536) + 65_536) % 65_536
}
const all = (falls: (Fall | null)[], why: Fall['why']): void =>
    assert.deepEqual(
        falls.map((fall) => fall?.why),
        falls.map(() => why),
    )

test('a fall says the mistake that was made', () => {
    // The second ramp is on the right of the player, and wants D.
    const falls = spoiled('easy', (run, input) => {
        input.keys = run.section === 1 ? 0 : input.keys
    })
    all(falls, 'key')
    assert.equal(falls[0]?.key, RIGHT)
    all(
        spoiled('source', (run, input) => {
            input.keys = run.section === 1 && run.mover.onRamp ? LEFT : input.keys
        }),
        'key',
    )
    all(
        spoiled('source', (_, input) => {
            input.keys = FORWARD
        }),
        'forward',
    )
    all(
        spoiled('source', (run, input) => {
            // Straight off the side of the platform.
            input.yaw = run.section === 0 && run.lineIndex === 0 ? 16_384 : input.yaw
        }, 1),
        'start',
    )
    all(
        spoiled('source', (run, input) => {
            turned(input, run.section === 1 ? 26 : 0)
        }, 1),
        'bottom',
    )
    all(
        spoiled('source', (run, input) => {
            turned(input, run.section === 1 ? -34 : 0)
        }, 1),
        'top',
    )
    all(
        spoiled('source', (run, input) => {
            turned(input, run.section === 1 ? 9 : 0)
        }, 1),
        'low',
    )
})

test('back to the checkpoint from a ramp, because the player wants to, is no mistake', () => {
    let pressed = 0
    const falls = spoiled('easy', (run, input) => {
        if (run.section === 1 && run.mover.onRamp && pressed < 2) {
            pressed += 1
            input.keys |= RESPAWN
        }
    }, 1)
    assert.deepEqual(falls, [null])
})
