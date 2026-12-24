import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { FORWARD, LEFT, RIGHT } from '../core/move.ts'
import type { Input } from '../core/move.ts'
import { makeBot, makeCourse } from '../core/play.ts'
import type { CourseId } from '../core/play.ts'
import { createRun, createRunner, replay } from '../core/run.ts'
import type { Run } from '../core/run.ts'
import { PRESETS } from '../core/settings.ts'
import type { PresetId } from '../core/settings.ts'
import { unpackSteps } from '../ladder/plans.ts'
import type { PlanFile } from '../ladder/plans.ts'
import { createLesson } from './lesson.ts'
import type { Note } from './lesson.ts'
import { copyRun, restOf } from './moment.ts'
import { noteText } from './words.ts'

interface Said {
    note: Note
    /** The clock, the side of the course beside it, and whether they were on a ramp half a second later. */
    timeMs: number
    lineIndex: number
}
const watch = (course: CourseId, preset: PresetId, each: (run: Run, keys: number, turn: number) => void): Said[] => {
    const settings = PRESETS[preset]
    const run = createRun(makeCourse(course, settings), settings)
    const step = createRunner(run.course, settings)
    const bot = makeBot(settings, 'expert', 1)
    const lesson = createLesson()
    lesson.begin(900)
    const said: Said[] = []
    let last: Note | null = null
    while (run.phase !== 'finished') {
        const input = bot(run)
        step(run, input)
        lesson.after(run, input)
        const note = lesson.note()
        if (note !== null && note !== last) {
            said.push({ note, timeMs: run.timeMs, lineIndex: run.lineIndex })
        }
        last = note
        each(run, lesson.keys(), lesson.takeTurn())
    }
    return said
}

test('a course has two or three things to say, each once and at its moment', () => {
    for (const preset of ['easy', 'source', 'cs16'] as const) {
        for (const course of ['first-light', 'long-water'] as const) {
            const said = watch(course, preset, () => {})
            assert.deepEqual(said.map(({ note }) => note), ['press', 'land', 'bend'], `${course}, ${preset}`)
            const { line } = makeCourse(course, PRESETS[preset])
            const [press, land, bend] = said.map(({ lineIndex }) => lineIndex)
            assert.equal(line[press ?? 0]?.section, 0)
            // Before the edge, and not far before it.
            const edge = line.findIndex(({ side }, i) => i > (press ?? 0) && side === 0)
            assert.ok((land ?? 0) < edge && (line[edge]?.s ?? 0) - (line[land ?? 0]?.s ?? 0) < 1500)
            const turns = Math.abs((line[(bend ?? 0) + 4]?.heading ?? 0) - (line[bend ?? 0]?.heading ?? 0))
            assert.ok(turns > 0.02, `${course}, ${preset}: the ramp bends where that is said`)
        }
    }
    assert.deepEqual(watch('open-hills', 'ski', () => {}).map(({ note }) => note), ['glide', 'jet'])
})

test('what the hands show is what they did, without the flicker', () => {
    const times = { left: 0, right: 0, forward: 0 }
    let changes = 0
    let before = 0
    let turned = 0
    watch('first-light', 'easy', (run, keys, turn) => {
        times.left += keys & LEFT ? 1 : 0
        times.right += keys & RIGHT ? 1 : 0
        times.forward += run.timeMs > 400 && keys & FORWARD ? 1 : 0
        changes += (keys & (LEFT | RIGHT)) === before ? 0 : 1
        before = keys & (LEFT | RIGHT)
        turned += turn
        assert.notEqual(keys & (LEFT | RIGHT), LEFT | RIGHT)
    })
    assert.ok(times.left > 100 && times.right > 100 && times.forward === 0)
    assert.ok(changes <= 6, `${changes} changes`)
    // The third ramp turns 45 degrees to the left and the fourth 40 to the right.
    assert.ok(Math.abs(turned - 5) < 6, `turned ${turned}`)
})

test('every note is said in the words of the hand, and names no key a hand does not have', () => {
    for (const note of ['press', 'land', 'bend', 'glide', 'jet'] as const) {
        for (const hand of ['keys', 'touch', 'thumb', 'gamepad'] as const) {
            const text = noteText(hand, note, LEFT)
            assert.ok(text.length > 20 && text.length < 90, text)
            assert.ok(hand === 'keys' || !/\b[WD]\b|\bA\b(?= p)|Space|Shift/u.test(text), text)
            assert.ok(hand === 'touch' || !/\b(LEFT|RIGHT|SKI)\b/u.test(text), text)
        }
    }
})

test('a run taken over in the middle goes on to the last bit as it would have', () => {
    const file = JSON.parse(
        readFileSync(new URL('../ladder/plans/long-water-cs16.json', import.meta.url), 'utf8'),
    ) as PlanFile
    const inputs = unpackSteps(file.plans.at(-1)?.steps ?? '')
    const settings = PRESETS.cs16
    const course = makeCourse('long-water', settings)
    const steps: Input[] = []
    for (let i = 0; i + 2 < inputs.length; i += 3) {
        for (let n = inputs[i] ?? 0; n > 0; n -= 1) {
            steps.push({ yaw: inputs[i + 1] ?? 0, keys: inputs[i + 2] ?? 0 })
        }
    }
    const run = createRun(course, settings)
    const step = createRunner(course, settings)
    const who = ({ tick }: Run): Input => steps[tick] ?? { yaw: 0, keys: 0 }
    let from: Run | null = null
    while (run.phase !== 'finished') {
        step(run, who(run))
        if (run.section === 3 && from === null) {
            from = copyRun(run)
        }
    }
    assert.ok(from !== null)
    const kept = JSON.stringify([from.mover, from.splitsMs])
    const { inputs: rest, splitsMs } = restOf(from, who)
    assert.deepEqual(splitsMs, run.splitsMs)
    // More than once, and the moment stays as it was.
    for (let i = 0; i < 2; i += 1) {
        const again = copyRun(from)
        const next = replay(rest, createRunner(course, settings), again)
        while (next()) {
            // To its end.
        }
        assert.deepEqual([again.timeMs, again.mover], [run.timeMs, run.mover])
    }
    assert.equal(JSON.stringify([from.mover, from.splitsMs]), kept)
})
