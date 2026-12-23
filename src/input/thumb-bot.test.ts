import assert from 'node:assert/strict'
import { test } from 'node:test'

import { stepsFromRadians } from '../core/math.ts'
import { LEFT, RIGHT } from '../core/move.ts'
import { makeCourse, playBot } from '../core/play.ts'
import type { CourseId } from '../core/play.ts'
import { createRun, createRunner } from '../core/run.ts'
import type { Run } from '../core/run.ts'
import { clonePreset } from '../core/settings.ts'
import { createHands, helpTurn } from './steer.ts'
import { playThumb, SMALL_PHONE } from './thumb-bot.ts'

const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1)
const isClean = (run: Run): boolean => run.phase === 'finished' && run.falls === 0
const share = (runs: Run[]): number => runs.filter((run) => isClean(run)).length / runs.length

for (const oneThumb of [false, true]) {
    test(`on Easy, a beginner's ${oneThumb ? 'one thumb does' : 'two thumbs do'} as well as a beginner's mouse`, () => {
        const settings = clonePreset('easy')
        const mouse = share(SEEDS.map((seed) => playBot('first-light', settings, 'beginner', seed)))
        const options = { screen: SMALL_PHONE, oneThumb }
        const thumb = share(SEEDS.map((seed) => playThumb('first-light', settings, 'beginner', seed, options)))
        assert.ok(thumb >= mouse, `${thumb} against ${mouse}`)
    })
}

/** A thumb that holds the right button and slides back and forth, 4 degrees each way, looking at nothing. */
const wiggle = (id: CourseId, seed: number, degrees: number): Run => {
    const settings = clonePreset('easy')
    const course = makeCourse(id, settings)
    const run = createRun(course, settings)
    const step = createRunner(course, settings)
    const hands = createHands()
    const dt = 1 / settings.difficulty.tickHz
    const pace = 2 * Math.PI * (0.5 + (seed % 5) * 0.4)
    let yaw = 0
    for (let i = 0; i < 90 / dt && run.phase !== 'finished' && run.falls === 0; i += 1) {
        const side = course.line.slice(run.lineIndex).find((point) => point.side !== 0)?.side
        const keys = hands.keysFor(run, { keys: side === -1 ? RIGHT : LEFT, touching: true }, false, 0)
        yaw += helpTurn(run, yaw, ((degrees * Math.PI) / 180) * pace * Math.cos(pace * i * dt + seed) * dt)
        step(run, { yaw: stepsFromRadians(yaw), keys })
    }
    return run
}

test('the help does not play the game: without steering nobody finishes', () => {
    const seeds = SEEDS.slice(0, 40)
    assert.equal(share(seeds.map((seed) => wiggle('first-light', seed, 0))), 0, 'a thumb that lies still')
    assert.equal(share(seeds.map((seed) => wiggle('long-water', seed, 4))), 0, 'one that wiggles')
    assert.ok(share(seeds.map((seed) => wiggle('first-light', seed, 4))) < 0.5, 'and rarely the lesson')
})

test('without the strafe assist, on skis and on the platform, a drag turns just what it says', () => {
    const at = (preset: 'easy' | 'source' | 'ski', phase: Run['phase']): number => {
        const settings = clonePreset(preset)
        const run = createRun(makeCourse(preset === 'ski' ? 'open-hills' : 'first-light', settings), settings)
        run.phase = phase
        return helpTurn(run, 0.2, 0.01)
    }
    assert.equal(at('source', 'running'), 0.01)
    assert.equal(at('ski', 'running'), 0.01)
    assert.equal(at('easy', 'ready'), 0.01)
    assert.ok(at('easy', 'running') < 0.01)
})

test('a thumb between two buttons keeps the strafe it had, and a moment later it does not', () => {
    const settings = clonePreset('easy')
    const run = createRun(makeCourse('first-light', settings), settings)
    run.phase = 'running'
    run.placed = null
    const hands = createHands()
    const lifted = { keys: 0, touching: false }
    assert.equal(hands.keysFor(run, { keys: LEFT, touching: true }, false, 0), LEFT)
    assert.equal(hands.keysFor(run, lifted, false, 0), LEFT)
    for (let i = 0; i < settings.difficulty.tickHz * 0.4; i += 1) {
        hands.keysFor(run, lifted, false, 0)
    }
    assert.equal(hands.keysFor(run, lifted, false, 0), 0)
})
