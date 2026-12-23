import { FORWARD, JUMP, LEFT, RIGHT, SKI } from '../core/move.ts'
import type { Run } from '../core/run.ts'

/** Degrees the view turns for each CSS pixel dragged, at a drag speed of 1. */
export const DRAG_DEG_PER_PX = 0.22
/** A thumb swings in an arc, so a turn always drags the view a little up or down. Take most of that away. */
export const DRAG_PITCH_SHARE = 0.45

/** The key that pushes into the ramp under the player, or into the next one while in the air. */
export const strafeToward = (run: Run): number => {
    const { mover, course } = run
    const beside = course.line[run.lineIndex]
    if (mover.onRamp && beside !== undefined) {
        // Not where the line is: a player on the far face needs the other key.
        const face = mover.rampNormal.x * Math.cos(beside.heading) - mover.rampNormal.z * Math.sin(beside.heading)
        return face > 0 ? LEFT : RIGHT
    }
    const next = course.line.slice(run.lineIndex).find((point) => point.side !== 0)
    return next?.side === -1 ? RIGHT : next?.side === 1 ? LEFT : 0
}

export interface Hands {
    /** Turn what the fingers hold into the keys for one step. */
    keysFor: (run: Run, held: { keys: number; touching: boolean }, oneThumb: boolean) => number
    reset: () => void
}

/**
 * Touch has no W. On the start platform, any press walks off the edge, and a strafe button already held takes effect
 * in the air. So the first lesson is one button and not three.
 */
export const createHands = (): Hands => {
    let going = false
    return {
        keysFor(run, { keys, touching }, oneThumb) {
            if (run.placed !== null) {
                // Put back at the start by a fall: only a finger that is down now starts again.
                going = false
            }
            const wants = oneThumb ? touching : keys !== 0
            if (run.settings.ski !== null) {
                going = run.phase !== 'ready' || going || wants
                const held = keys | (oneThumb && going ? SKI : 0)
                // The jet pushes the way the keys point, and forward is the way to the next gate.
                return held === 0 ? 0 : held | FORWARD
            }
            // The crest of a ramp can be stood on too. Only the platform, before any ramp, is a place to walk.
            if (run.phase === 'ready' || (run.mover.onGround && run.mover.rampPiece === null)) {
                going ||= wants
                return going ? FORWARD | (keys & JUMP) : 0
            }
            going = false
            return oneThumb ? (keys & JUMP) | strafeToward(run) : keys
        },
        reset() {
            going = false
        },
    }
}
