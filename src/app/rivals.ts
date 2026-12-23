import type { CourseId } from '../core/play.ts'
import { PRESETS } from '../core/settings.ts'
import type { Settings } from '../core/settings.ts'
import { bestOf, falling, justAhead, triesUpTo } from '../ladder/board.ts'
import type { Attempt } from '../ladder/board.ts'
import { PEOPLE } from '../ladder/people.ts'
import type { Person, PersonId } from '../ladder/people.ts'
import { planAfter, presetOf, unpackSteps } from '../ladder/plans.ts'
import type { PlanFile } from '../ladder/plans.ts'
import { runsThatCount } from '../ladder/practice.ts'
import type { GhostAsked, PracticeAsked, Told } from './ladder-worker.ts'
import { boardKey, loadBest, loadBoard, loadWorld, saveBoard, saveWorld } from './store.ts'

export interface Row {
    /** Null for the player. */
    id: PersonId | null
    name: string
    about: string
    timeMs: number | null
    /** Best time after each try, oldest first. */
    curve: number[]
    /** Still practicing: this row can change in a moment. */
    busy: boolean
}

/** A run to race or to watch. */
export interface RivalRun {
    label: string
    inputs: number[]
    splitsMs: number[]
}

export interface Rivals {
    /** Fastest first; who has not finished comes last. */
    rows: (course: CourseId, settings: Settings) => Row[]
    /** The one just ahead of the player. */
    next: (course: CourseId, settings: Settings) => Row | null
    /** Everybody catches up on practice for this course. Call it when the menu shows, and after a run. */
    practice: (course: CourseId, settings: Settings) => void
    /** The player plays now, so nobody else does: a phone has better things to do. */
    rest: () => void
    /** The player made a run: everybody practices a little too. */
    playerRan: (course: CourseId) => void
    /** Somebody's best run, or null if they have none. */
    runOf: (id: PersonId, course: CourseId, settings: Settings) => Promise<RivalRun | null>
}

const DAY_MS = 86_400_000
const PLAN_FILES = import.meta.glob<PlanFile>('../ladder/plans/*.json', { import: 'default' })

/** The best Alien has, however little it has thought in this player's world. For pictures. */
export const bestPlan = async (course: CourseId, settings: Settings): Promise<RivalRun | null> => {
    const file = await PLAN_FILES[`../ladder/plans/${course}-${presetOf(settings) ?? ''}.json`]?.()
    const plan = file?.plans.at(-1)
    return plan === undefined ? null : { label: 'Alien', inputs: unpackSteps(plan.steps), splitsMs: plan.splitsMs }
}

export const createRivals = (changed: () => void): Rivals => {
    const world = loadWorld()
    const boards = new Map<string, Map<PersonId, Attempt[]>>()
    const ghosts = new Map<string, (run: number[]) => void>()
    const plans = new Map<string, PlanFile>()
    const asked = new Set<string>()
    const keptBoards = new Set<string>()

    const boardOf = (course: CourseId, settings: Settings): Map<PersonId, Attempt[]> => {
        const key = boardKey(course, settings)
        let board = boards.get(key)
        if (board === undefined) {
            board = loadBoard(key, world.seed)
            boards.set(key, board)
        }
        return board
    }

    const worker = new Worker(new URL('ladder-worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', ({ data }: MessageEvent<Told>) => {
        if (data.kind === 'ghost') {
            const name = `${data.board}/${data.id}/${data.number}`
            ghosts.get(name)?.(data.inputs)
            ghosts.delete(name)
            return
        }
        const tries = boards.get(data.board)?.get(data.id)
        // Only the next one: a try that was asked for twice is the same try.
        if (tries !== undefined && tries.length === data.number) {
            tries.push(data.one)
            const board = boards.get(data.board)
            // Boards for settings of one's own are not kept: every notch of a slider would leave one behind.
            if (board !== undefined && keptBoards.has(data.board)) {
                saveBoard(data.board, world.seed, board)
            }
            changed()
        }
    })
    const runsOf = (person: Person, course: CourseId): number => {
        const days = Math.max(0, Math.floor(Date.now() / DAY_MS) - world.since)
        const all = Object.values(world.runs).reduce((sum, runs) => sum + runs, 0)
        const here = world.runs[course] ?? 0
        return Math.floor(
            runsThatCount(person, {
                here: days * person.perDay + here * person.perRun,
                elsewhere: (all - here) * person.perRun,
            }),
        )
    }

    const triesOf = (person: Person, course: CourseId, settings: Settings): Attempt[] => {
        if (person.id !== 'alien') {
            const board = boardOf(course, settings)
            const tries = board.get(person.id) ?? []
            board.set(person.id, tries)
            return tries
        }
        // Alien does not try. It has thought, and by now it has thought this far.
        const plan = plans.get(`${course}-${presetOf(settings) ?? ''}`)?.plans ?? []
        return triesUpTo(runsOf(person, course)).flatMap((runs) => {
            const { timeMs, splitsMs } = plan[planAfter(runs, plan.length)] ?? {}
            return timeMs === undefined || splitsMs === undefined ? [] : [{ runs, timeMs, splitsMs, falls: 0 }]
        })
    }

    const rows = (course: CourseId, settings: Settings): Row[] => {
        const mine = loadBest(course, settings)
        const all: Row[] = PEOPLE.flatMap((person) => {
            const tries = triesOf(person, course, settings)
            if (person.id === 'alien' && tries.length === 0) {
                return []
            }
            return [
                {
                    id: person.id,
                    name: person.name,
                    about: person.about,
                    timeMs: bestOf(tries)?.timeMs ?? null,
                    curve: falling(tries),
                    busy: person.id !== 'alien' && tries.length < triesUpTo(runsOf(person, course)).length,
                },
            ]
        })
        all.push({ id: null, name: 'You', about: '', timeMs: mine?.timeMs ?? null, curve: [], busy: false })
        return all.toSorted((a, b) => (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity) || 0)
    }

    const ask = (message: PracticeAsked | GhostAsked): void => worker.postMessage(message)

    return {
        rows,
        next: (course, settings) => {
            const all = rows(course, settings)
            const mine = all.find(({ id }) => id === null)?.timeMs ?? null
            return justAhead(
                all.filter(({ id }) => id !== null),
                mine,
            )
        },
        practice(course, settings) {
            const board = boardKey(course, settings)
            const preset = presetOf(settings)
            if (preset !== null) {
                keptBoards.add(board)
                const name = `${course}-${preset}`
                const load = PLAN_FILES[`../ladder/plans/${name}.json`]
                if (load !== undefined && !asked.has(name)) {
                    asked.add(name)
                    load()
                        .then((file) => {
                            plans.set(name, file)
                            changed()
                        })
                        .catch(() => {
                            // No network: Alien stays home, and is asked again another time.
                            asked.delete(name)
                        })
                }
            }
            const people = PEOPLE.filter(({ id }) => id !== 'alien').map((person) => ({
                id: person.id,
                runs: runsOf(person, course),
                tries: triesOf(person, course, settings),
            }))
            ask({ kind: 'practice', board, courseId: course, settings, seed: world.seed, people })
        },
        rest() {
            ask({ kind: 'practice', board: '', courseId: 'first-light', settings: PRESETS.easy, seed: 0, people: [] })
        },
        playerRan(course) {
            world.runs[course] = (world.runs[course] ?? 0) + 1
            saveWorld(world)
        },
        async runOf(id, course, settings) {
            const person = PEOPLE.find((one) => one.id === id)
            if (person === undefined) {
                return null
            }
            if (id === 'alien') {
                const file = plans.get(`${course}-${presetOf(settings) ?? ''}`)
                const plan = file?.plans[planAfter(runsOf(person, course), file.plans.length)]
                return plan === undefined
                    ? null
                    : { label: person.name, inputs: unpackSteps(plan.steps), splitsMs: plan.splitsMs }
            }
            const tries = [...triesOf(person, course, settings)]
            const best = bestOf(tries)
            if (best === null) {
                return null
            }
            const board = boardKey(course, settings)
            const number = tries.indexOf(best)
            const inputs = await new Promise<number[]>((resolve) => {
                ghosts.set(`${board}/${id}/${number}`, resolve)
                ask({ kind: 'ghost', board, courseId: course, settings, seed: world.seed, id, tries, number })
            })
            return { label: person.name, inputs, splitsMs: best.splitsMs }
        },
    }
}
