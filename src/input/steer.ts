import { pointAhead } from '../core/bot.ts'
import { angleBetween, clamp } from '../core/math.ts'
import { FORWARD, JUMP, LEFT, RIGHT, SKI } from '../core/move.ts'
import type { Run } from '../core/run.ts'
import { steppingOf } from '../core/settings.ts'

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

/**
 * At the strafe assist Easy has, a drag toward the line turns this much more, and one away from it this much less.
 * Tuned with the thumb bot. More of the first finishes the lesson for a thumb that only wiggles.
 */
const MORE_TOWARD = 0.15
const LESS_AWAY = 0.8
const HELP_AT_ASSIST = 0.6
/** Looking further away than this is on purpose, and gets neither. */
const HELP_WITHIN = (40 * Math.PI) / 180

/**
 * What a drag turns the view by, in radians. A thumb is too coarse to hold a look steady, so on touch the strafe
 * assist works on the drag as well. It only ever bends a turn the thumb is making: a thumb that lies still turns
 * nothing, so the game cannot play itself. In the air, on a surf course, and not where the strafe assist is off.
 */
export const helpTurn = (run: Run, yaw: number, turn: number): number => {
    const { mover, course, settings } = run
    if (turn === 0 || settings.ski !== null || run.phase !== 'running' || mover.onGround) {
        return turn
    }
    const { x, z } = mover.position
    const speed = Math.hypot(mover.velocity.x, mover.velocity.z)
    const ahead = pointAhead(course.line, run.lineIndex, mover.position, 90 + 0.42 * speed)
    const off = angleBetween(yaw, Math.atan2(x - ahead.x, z - ahead.z))
    if (Math.abs(off) > HELP_WITHIN) {
        return turn
    }
    const share = Math.min(1, settings.difficulty.strafeAssist / HELP_AT_ASSIST)
    if (turn * off <= 0) {
        return turn * (1 - LESS_AWAY * share)
    }
    // More, but never past the line on the strength of the help.
    const most = Math.max(Math.abs(turn), Math.abs(off))
    return clamp(turn * (1 + MORE_TOWARD * share), -most, most)
}

/** A thumb between two buttons still counts as holding the one it left, for this long. */
const KEPT_MS = 300

/** Looking this far off the way you slide leans that way, in radians. */
const LEAN_FROM = 0.06

/** One thumb has no strafe buttons on skis either: the side it looks to is the side the jet pushes to. */
const leanOf = (run: Run, yaw: number): number => {
    const { x, z } = run.mover.velocity
    const off = Math.hypot(x, z) > 60 ? angleBetween(Math.atan2(-x, -z), yaw) : 0
    return Math.abs(off) < LEAN_FROM ? 0 : off > 0 ? LEFT : RIGHT
}

export interface Hands {
    /** Turn what the fingers hold into the keys for one step. */
    keysFor: (run: Run, held: { keys: number; touching: boolean }, oneThumb: boolean, yaw: number) => number
    reset: () => void
}

/**
 * Touch has no W. On the start platform, any press walks off the edge, and a strafe button already held takes effect
 * in the air. So the first lesson is one button and not three.
 */
export const createHands = (): Hands => {
    let going = false
    let kept = 0
    let keptMs = 0
    return {
        keysFor(run, { keys, touching }, oneThumb, yaw) {
            if (run.placed !== null && run.phase === 'ready') {
                // Put back at the start by a fall: only a finger that is down now starts again.
                going = false
            }
            const wants = oneThumb ? touching : keys !== 0
            if (run.settings.ski !== null) {
                going ||= wants
                const held = keys | (oneThumb && going ? SKI | leanOf(run, yaw) : 0)
                // The jet pushes the way the keys point, and forward is the way to the next gate.
                return held === 0 ? 0 : held | FORWARD
            }
            // The crest of a ramp can be stood on too. Only the platform, before any ramp, is a place to walk.
            if (run.phase === 'ready' || (run.mover.onGround && run.mover.rampPiece === null)) {
                going ||= wants
                return going ? FORWARD | (keys & JUMP) : 0
            }
            going = false
            if (oneThumb) {
                return (keys & JUMP) | strafeToward(run)
            }
            const strafe = keys & (LEFT | RIGHT)
            keptMs = strafe === 0 ? keptMs - steppingOf(run.settings).wallMs : KEPT_MS
            kept = strafe === 0 && keptMs > 0 ? kept : strafe
            return (keys & JUMP) | kept
        },
        reset() {
            going = false
            kept = 0
        },
    }
}
