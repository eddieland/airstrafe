import type { Course, RampShape } from './course.ts'
import { cosSteps, horizontalSpeed, sinSteps, stepsFromRadians } from './math.ts'
import type { Vec3 } from './math.ts'
import type { Run } from './run.ts'
import { steppingOf } from './settings.ts'
import type { Settings } from './settings.ts'

/** How far ahead it looks. Every fall is over by then. */
const MOST_S = 3
const EVERY_S = 0.05
/** What a step may add to the height, and other things too small to follow. */
const SPARE_UNITS = 32
/** The most the strafe assist pushes, sideways. */
const NUDGE_PER_S2 = 1800

/** The lowest that the surface of a ramp is within reach of a place. Infinity when none of it is. */
const lowestWithin = ({ ridge, left, right }: RampShape, { x, z }: Vec3, reach: number): number => {
    const [from, to] = ridge
    const long = Math.sqrt((to.x - from.x) ** 2 + (to.z - from.z) ** 2)
    const ax = (to.x - from.x) / long
    const az = (to.z - from.z) / long
    const along = (x - from.x) * ax + (z - from.z) * az
    if (along + reach < 0 || along - reach > long) {
        return Infinity
    }
    const aside = Math.abs((x - from.x) * az - (z - from.z) * ax)
    const wide = Math.max(...[left[0], right[0]].map((edge) => Math.abs((edge.x - from.x) * az - (edge.z - from.z) * ax)))
    if (aside - reach > wide) {
        return Infinity
    }
    const slope = (from.y - Math.min(left[0].y, right[0].y)) / wide
    const ridgeAt = (at: number): number => from.y + ((to.y - from.y) * Math.min(long, Math.max(0, at))) / long
    return Math.min(ridgeAt(along - reach), ridgeAt(along + reach)) - Math.min(wide, aside + reach) * slope
}

/**
 * Whether a run can no longer touch a ramp, whatever the hands do: it is below all it could reach before the fall is
 * called. It takes the most that the air and the strafe assist could give at every step, so a run that can still be
 * saved is never called lost.
 */
export const createLookout = (course: Course, settings: Settings): ((run: Run) => boolean) => {
    const { engine, difficulty } = settings
    const { stepMs } = steppingOf(settings)
    const gain = (engine.airSpeedCap ** 2 * 1000) / stepMs
    const end = course.line.at(-1)

    return ({ phase, mover, lineIndex }) => {
        if (settings.ski !== null || phase !== 'running' || mover.onRamp || mover.onGround || end === undefined) {
            return false
        }
        const { position, velocity } = mover
        const speed = horizontalSpeed(velocity)
        const yaw = stepsFromRadians(end.heading)
        const toEnd = (position.x - end.at.x) * sinSteps(yaw) + (position.z - end.at.z) * cosSteps(yaw)
        let reach = engine.hullRadius * 2
        let { y } = position
        for (let s = EVERY_S; s < MOST_S; s += EVERY_S) {
            reach += (Math.sqrt(speed * speed + gain * s) + NUDGE_PER_S2 * difficulty.strafeAssist * s) * EVERY_S
            // The highest it is in this stretch of time, and the farthest it gets.
            const top = y
            y = position.y + velocity.y * s - (difficulty.gravity * s * s) / 2
            const floor = course.line.slice(lineIndex).reduce((low, point) => {
                const x = point.at.x - position.x
                const z = point.at.z - position.z
                return Math.sqrt(x * x + z * z) < reach + 600 ? Math.min(low, point.floor) : low
            }, course.line[lineIndex]?.floor ?? -Infinity)
            if (toEnd < reach || course.ramps.some((ramp) => Math.max(top, y) + SPARE_UNITS > lowestWithin(ramp, position, reach))) {
                return false
            }
            if (y < floor) {
                return true
            }
        }
        return false
    }
}
