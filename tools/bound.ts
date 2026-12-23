import type { Course } from '../src/core/course.ts'
import type { Settings } from '../src/core/settings.ts'
import { steppingOf } from '../src/core/settings.ts'

/** How far to the side of the line a path may cut, and how finely that is tried. */
const ASIDE = 3000
const ASIDE_STEP = 25

/**
 * The least distance over the ground from the start line to each point's crossing line, through all lines before it, in
 * order. The run counts progress by those lines and by nothing else, so no run, whatever it skips, is shorter.
 */
export const shortest = ({ line, startZone }: Course): number[] => {
    const offsets = Array.from({ length: (2 * ASIDE) / ASIDE_STEP + 1 }, (_, i) => i * ASIDE_STEP - ASIDE)
    let from = offsets.map((offset) => ({ x: offset, z: -startZone, far: Math.abs(offset) <= 176 ? 0 : Infinity }))
    return line.map((point) => {
        const cos = Math.cos(point.heading)
        const sin = Math.sin(point.heading)
        if (point.at.z >= -startZone) {
            return 0
        }
        const to = offsets.map((offset) => {
            const x = point.at.x + cos * offset
            const z = point.at.z - sin * offset
            let far = Infinity
            for (const one of from) {
                if (one.far < far) {
                    far = Math.min(far, one.far + Math.sqrt((x - one.x) ** 2 + (z - one.z) ** 2))
                }
            }
            return { x, z, far }
        })
        from = to
        return Math.min(...to.map(({ far }) => far))
    })
}

/**
 * A time nobody can beat who comes over the start line at this speed and height. Speed has two sources. In the air a
 * step adds at most the air cap squared to the speed squared, and that only for a perfect strafe. And height turns into
 * speed: here all of it, at once, sideways, with no ramp, down to the lowest place that does not count as a fall.
 * Touching a ramp only takes. No real run gets near all of that, so the true best lies between this and the best found.
 */
export const boundMs = (
    course: Course,
    settings: Settings,
    entry: { speed: number; rise: number; y: number },
): number => {
    const { wallMs, stepMs } = steppingOf(settings)
    const dt = stepMs / 1000
    const { gravity } = settings.difficulty
    const reach = shortest(course)
    const goal = reach.at(-1) ?? 0
    let lowest = entry.y
    let index = 0
    let at = 0
    let fall = -entry.rise
    let y = entry.y
    let steps = 0
    while (at < goal) {
        while (index + 1 < reach.length && (reach[index + 1] ?? Infinity) <= at) {
            index += 1
        }
        lowest = Math.min(lowest, course.line[index]?.floor ?? lowest, course.line[index + 1]?.floor ?? lowest)
        fall += gravity * dt
        y = Math.max(lowest, y - Math.max(0, fall) * dt)
        const gained = steps * settings.engine.airSpeedCap ** 2 + 2 * gravity * (entry.y - y) + entry.rise ** 2
        at += Math.sqrt(entry.speed ** 2 + gained) * dt
        steps += 1
    }
    return steps * wallMs
}
