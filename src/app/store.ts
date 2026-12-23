import type { Recording } from '../core/run.ts'
import type { Settings } from '../core/settings.ts'

/** A best run counts only for the exact course and settings it was made with. */
const keyOf = (course: string, settings: Settings): string => {
    const { preset: _name, ...rest } = settings
    return `surf-prototype/1/${course}/${JSON.stringify(rest)}`
}

const isNumbers = (value: unknown): value is number[] =>
    Array.isArray(value) && value.every((one) => typeof one === 'number')

const isRecording = (value: unknown): value is Recording =>
    typeof value === 'object' &&
    value !== null &&
    'inputs' in value &&
    isNumbers(value.inputs) &&
    'splitsMs' in value &&
    isNumbers(value.splitsMs) &&
    'timeMs' in value &&
    typeof value.timeMs === 'number'

export const loadBest = (course: string, settings: Settings): Recording | null => {
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(keyOf(course, settings)) ?? 'null')
        return isRecording(saved) ? saved : null
    } catch {
        return null
    }
}

export const saveBest = (recording: Recording): void => {
    try {
        localStorage.setItem(keyOf(recording.course, recording.settings), JSON.stringify(recording))
    } catch {
        // Storage full or refused: the run still counts, it is only not kept.
    }
}

/** How a player likes the buttons on their own phone. */
export interface TouchChoices {
    oneThumb: boolean
    dragSpeed: number
    size: number
    opacity: number
}

const TOUCH_KEY = 'airstrafe/touch/1'

export const loadTouch = (): TouchChoices => {
    const choices: TouchChoices = { oneThumb: false, dragSpeed: 1, size: 1, opacity: 0.6 }
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(TOUCH_KEY) ?? 'null')
        if (typeof saved !== 'object' || saved === null) {
            return choices
        }
        const within = (key: string, low: number, high: number, fallback: number): number => {
            const value: unknown = Reflect.get(saved, key)
            return typeof value === 'number' && value >= low && value <= high ? value : fallback
        }
        return {
            oneThumb: Reflect.get(saved, 'oneThumb') === true,
            dragSpeed: within('dragSpeed', 0.4, 2.5, choices.dragSpeed),
            size: within('size', 0.7, 1.5, choices.size),
            opacity: within('opacity', 0.2, 1, choices.opacity),
        }
    } catch {
        return choices
    }
}

export const saveTouch = (choices: TouchChoices): void => {
    try {
        localStorage.setItem(TOUCH_KEY, JSON.stringify(choices))
    } catch {
        // Not kept, and asked for again next time.
    }
}
