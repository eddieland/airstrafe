/**
 * What the help is worth to somebody who does only what it says (tools/obedient.ts), without the light that shows where
 * they are going and with it: `node tools/teach.ts [--runs 100]`. The bots of `npm run measure` know the line by heart
 * and hide what a player is not told; this hand knows nothing.
 */
import type { CourseId } from '../src/core/play.ts'
import { clonePreset } from '../src/core/settings.ts'
import { obey } from './obedient.ts'

const at = process.argv.indexOf('--runs')
const RUNS = at === -1 ? 100 : Number(process.argv[at + 1])
// The strafe assist of Easy is 0.6. With half of it there is more to teach.
const ROWS: [CourseId, number, number][] = [
    ['first-light', 0.6, RUNS],
    ['first-light', 0.3, RUNS],
    ['long-water', 0.6, Math.ceil(RUNS / 4)],
]
process.stdout.write('| Course, Easy | Assist | Light | Clean | Finished | Falls a run |\n| --- | --- | --- | --- | --- | --- |\n')
for (const [id, assist, count] of ROWS) {
    for (const lights of [false, true]) {
        const settings = clonePreset('easy')
        settings.difficulty.strafeAssist = assist
        const runs = Array.from({ length: count }, (_, seed) => obey(id, settings, seed + 1, lights))
        const share = (is: (run: (typeof runs)[number]) => boolean): string => `${Math.round((runs.filter(is).length / count) * 100)}%`
        const falls = runs.reduce((sum, run) => sum + run.falls, 0) / count
        const cells = [
            id,
            assist,
            lights ? 'yes' : 'no',
            share((run) => run.phase === 'finished' && run.falls === 0),
            share((run) => run.phase === 'finished'),
            falls.toFixed(2),
        ]
        process.stdout.write(`| ${cells.join(' | ')} |\n`)
    }
}
