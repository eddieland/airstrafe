import { createRunner, record } from '../core/run.ts'
import type { Run } from '../core/run.ts'
import type { Input } from '../core/move.ts'
import { steppingOf } from '../core/settings.ts'

/** The run as it is now, to go on from more than once. The course and the ramps in it are shared, and never change. */
export const copyRun = (run: Run): Run => {
    const { mover } = run
    return {
        ...run,
        mover: {
            ...mover,
            position: { ...mover.position },
            velocity: { ...mover.velocity },
            rampNormal: { ...mover.rampNormal },
        },
        fallsBySection: [...run.fallsBySection],
        splitsMs: [...run.splitsMs],
    }
}

/** Nobody is followed for longer than this. */
const MOST_MS = 150_000

/** What is still to come of somebody's run, from this moment to its end: for the ghost that goes on as they did. */
export const restOf = (from: Run, who: (run: Run) => Input): { inputs: number[]; splitsMs: number[] } => {
    const run = copyRun(from)
    const step = createRunner(run.course, run.settings)
    const inputs: number[] = []
    const most = run.tick + MOST_MS / steppingOf(run.settings).wallMs
    while (run.phase !== 'finished' && run.tick < most) {
        const input = who(run)
        record(inputs, input)
        step(run, input)
    }
    return { inputs, splitsMs: run.splitsMs }
}
