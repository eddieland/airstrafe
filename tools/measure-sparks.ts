/**
 * What sparks do to the bot: `node tools/measure-sparks.ts guide|dare|flow [--runs 200] [--preset easy]`.
 * `--course` and `--skill` do one part of the table, so that parts can run side by side.
 */
import { createBot, SKILLS } from '../src/core/bot.ts'
import type { SkillId } from '../src/core/bot.ts'
import type { Course } from '../src/core/course.ts'
import type { Input } from '../src/core/move.ts'
import { makeCourse } from '../src/core/play.ts'
import type { CourseId } from '../src/core/play.ts'
import { createRun, createRunner } from '../src/core/run.ts'
import type { Run } from '../src/core/run.ts'
import { clonePreset, steppingOf } from '../src/core/settings.ts'
import type { PresetId, Settings } from '../src/core/settings.ts'
import { chase, createNovice } from '../src/core/spark-bot.ts'
import { collect, createHaul, laySparks } from '../src/core/sparks.ts'
import type { Haul, Spark, SparkUse } from '../src/core/sparks.ts'

const argument = (name: string, fallback: string): string => {
    const at = process.argv.indexOf(`--${name}`)
    return at === -1 ? fallback : (process.argv[at + 1] ?? fallback)
}
const RUNS = Number(argument('runs', '200'))
const LIMIT_S = 240
/** Speed handed over with each spark. The game never does this: it is here to see what it would do. */
const gift = Number(argument('gift', '0'))
const onlySkill = argument('skill', '')
const SKILL_IDS = (['beginner', 'regular', 'expert'] satisfies SkillId[]).filter(
    (one) => onlySkill === '' || one === onlySkill,
)
const COURSES: CourseId[] = ['first-light', 'long-water']

interface Played {
    run: Run
    haul: Haul
}

const play = (course: Course, settings: Settings, sparks: readonly Spark[], bot: (run: Run) => Input): Played => {
    const run = createRun(course, settings)
    const step = createRunner(course, settings)
    const haul = createHaul(sparks, run)
    const most = (LIMIT_S * 1000) / steppingOf(settings).wallMs
    while (run.phase !== 'finished' && run.tick < most) {
        step(run, bot(run))
        collect(sparks, haul, run)
        if (gift > 0 && haul.took !== -1) {
            const v = run.mover.velocity
            const more = 1 + gift / Math.hypot(v.x, v.y, v.z)
            v.x *= more
            v.y *= more
            v.z *= more
        }
    }
    return { run, haul }
}

const seeds = Array.from({ length: RUNS }, (_, i) => i + 1)
const mean = (of: readonly number[]): number => of.reduce((sum, one) => sum + one, 0) / Math.max(1, of.length)
const middle = (of: readonly number[]): number => of.toSorted((a, b) => a - b)[Math.floor(of.length / 2)] ?? 0
const percent = (share: number): string => `${Math.round(share * 100)}%`
const row = (...cells: (string | number)[]): void => {
    process.stdout.write(`| ${cells.map((one) => (typeof one === 'number' ? one.toFixed(2) : one)).join(' | ')} |\n`)
}
const sums = (played: readonly Played[], sparks: readonly Spark[]): (string | number)[] => {
    const done = played.filter(({ run }) => run.phase === 'finished')
    return [
        percent(done.filter(({ run }) => run.falls === 0).length / played.length),
        percent(done.length / played.length),
        mean(played.map(({ run }) => run.falls)),
        middle(done.map(({ run }) => run.timeMs / 1000)),
        percent(mean(played.map(({ haul }) => haul.count / Math.max(1, sparks.length)))),
    ]
}

const cleanShare = (played: readonly Played[]): string =>
    percent(played.filter(({ run }) => run.falls === 0 && run.phase === 'finished').length / played.length)

/** On the ramp of a dare and the one after it, where what it cost shows. */
const fallsNear = (run: Run, section: number): number =>
    (run.fallsBySection[section] ?? 0) + (run.fallsBySection[section + 1] ?? 0)
const secondsNear = (run: Run, section: number): number =>
    ((run.splitsMs[section + 1] ?? run.timeMs) - (section === 0 ? 0 : (run.splitsMs[section - 1] ?? 0))) / 1000

const preset = argument('preset', 'easy') as PresetId
const settings = clonePreset(preset)
const use = (process.argv[2] ?? 'guide') as SparkUse
const only = argument('course', '')

for (const id of COURSES.filter((one) => only === '' || one === only)) {
    const course = makeCourse(id, settings)
    const sparks = laySparks(course, use)
    process.stdout.write(`\n${id}, ${preset}, ${use}: ${sparks.length} sparks, ${RUNS} runs a row\n\n`)
    const send = (skill: SkillId, misjudge: number, through: readonly Spark[]): Played[] =>
        seeds.map((seed) => {
            const { misjudgeUnits, ...rest } = SKILLS[skill]
            const bot = createBot({ ...rest, misjudgeUnits: misjudgeUnits * misjudge }, seed)
            return play(course, settings, sparks, through.length === 0 ? bot : chase(bot, through))
        })
    if (use === 'guide') {
        row('Player', 'Steers by', 'Clean', 'Finished', 'Falls', 'Median s', 'Taken')
        row(...Array.from({ length: 7 }, () => '---'))
        for (const skill of SKILL_IDS) {
            row(skill, 'the ramp', ...sums(send(skill, 1, []), sparks))
            row(skill, 'sparks, misjudged as much', ...sums(send(skill, 1, sparks), sparks))
            row(skill, 'sparks, half the misjudgment', ...sums(send(skill, 0.5, sparks), sparks))
            row(skill, 'sparks, a quarter', ...sums(send(skill, 0.25, sparks), sparks))
        }
        for (const [label, goals] of onlySkill === '' || onlySkill === 'novice'
            ? ([
                  ['rings', []],
                  ['sparks', sparks],
              ] as const)
            : []) {
            const played = seeds.map((seed) => play(course, settings, sparks, createNovice(goals, seed)))
            row('knows nothing', label, ...sums(played, sparks))
        }
    }
    if (use === 'dare') {
        row('Bot', 'Goes for', 'Gets it', 'Falls more', 'Seconds more', 'Clean')
        row(...Array.from({ length: 6 }, () => '---'))
        for (const skill of SKILL_IDS) {
            const safe = send(skill, 1, [])
            row(
                skill,
                'none',
                percent(mean(safe.map(({ haul }) => haul.count / sparks.length))),
                '',
                '',
                cleanShare(safe),
            )
            for (const spark of sparks) {
                const tried = send(skill, 1, [spark])
                row(
                    skill,
                    `${course.sections[spark.section]?.name ?? ''} (${spark.dare ?? ''})`,
                    percent(mean(tried.map(({ haul }) => Number(haul.taken[sparks.indexOf(spark)])))),
                    // Around the dare only: a bot that falls elsewhere falls there in both, but not in the same runs.
                    mean(tried.map(({ run }) => fallsNear(run, spark.section))) -
                        mean(safe.map(({ run }) => fallsNear(run, spark.section))),
                    mean(tried.map(({ run }) => secondsNear(run, spark.section))) -
                        mean(safe.map(({ run }) => secondsNear(run, spark.section))),
                    cleanShare(tried),
                )
            }
            const all = send(skill, 1, sparks)
            row(
                skill,
                'all',
                percent(mean(all.map(({ haul }) => haul.count / sparks.length))),
                mean(all.map(({ run }) => run.falls)) - mean(safe.map(({ run }) => run.falls)),
                (mean(all.map(({ run }) => run.timeMs)) - mean(safe.map(({ run }) => run.timeMs))) / 1000,
                cleanShare(all),
            )
        }
    }
    if (use === 'flow') {
        row(
            'Bot',
            'Steers by',
            'Clean',
            'Finished',
            'Falls',
            'Median s',
            'Taken',
            'Longest chain, median',
            'Best',
            'Whole course',
        )
        row(...Array.from({ length: 10 }, () => '---'))
        for (const skill of SKILL_IDS) {
            for (const [label, goals] of [
                ['the ramp', []],
                ['sparks', sparks],
            ] as const) {
                const played = send(skill, 1, goals)
                const longest = played.map(({ haul }) => haul.longest)
                row(
                    skill,
                    label,
                    ...sums(played, sparks),
                    String(middle(longest)),
                    String(Math.max(...longest)),
                    percent(longest.filter((one) => one === sparks.length).length / RUNS),
                )
            }
        }
    }
}
