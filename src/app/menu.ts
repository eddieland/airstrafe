import { makeNoticeDoor } from './notice.ts'
import type { CourseId } from '../core/play.ts'
import { clonePreset, steppingOf } from '../core/settings.ts'
import type { Difficulty, Faults, PresetId, Settings } from '../core/settings.ts'
import type { SparkUse } from '../core/sparks.ts'
import { SPARK_USES } from './sparks.ts'
import { createBoardView } from './board-view.ts'
import type { BoardActions } from './board-view.ts'
import type { Row } from './rivals.ts'
import type { PersonId } from '../ladder/people.ts'
import type { TouchChoices } from './store.ts'
import { helpFor } from './words.ts'
import type { Hand } from './words.ts'

export interface Choices {
    course: CourseId
    settings: Settings
    sensitivity: number
    fovDeg: number
    showGhost: boolean
    /** What to collect, or null for the timed game. */
    sparks: SparkUse | null
    touch: TouchChoices
}

export interface Menu {
    /** Draws it again: what it offers depends on what the player steers with, and on whether a run is waiting. */
    show: (on: boolean) => void
    /** Somebody on the board got faster. */
    refreshBoard: () => void
}

export interface MenuActions extends BoardActions {
    hasBoard: () => boolean
    board: () => { rows: Row[]; next: Row | null; raced: PersonId | null }
    /** The course or a setting changed. */
    chose: () => void
    play: (bot: boolean) => void
    resume: () => void
    canResume: () => boolean
    hand: () => Hand
    /** A touch setting moved: keep it, and let the player see the buttons. */
    touchChanged: () => void
}

const COURSES: [CourseId, string, string][] = [
    ['first-light', 'First Light', 'Learn to surf. Four ramps.'],
    ['long-water', 'Long Water', 'The real course. Eleven ramps.'],
    ['open-hills', 'Open Hills', 'Skis and a jetpack instead.'],
]
const PRESET_BUTTONS: [PresetId, string][] = [
    ['easy', 'Easy'],
    ['source', 'Source'],
    ['cs16', '1.6'],
]
const SLIDERS: [Exclude<keyof Difficulty, 'checkpoints'>, string, number, number, number][] = [
    ['airAccelerate', 'Air acceleration', 5, 1000, 5],
    ['gravity', 'Gravity', 300, 1200, 20],
    ['rampWidth', 'Ramp width', 0.6, 2, 0.05],
    ['rampSteepnessDeg', 'Ramp steepness', -6, 8, 1],
    ['tickHz', 'Tick rate', 30, 200, 1],
    ['strafeAssist', 'Strafe assist', 0, 1, 0.05],
]
const THUMB_BUTTONS: [boolean, string, string][] = [
    [false, 'Two thumbs', 'One strafes, one looks.'],
    [true, 'One thumb', 'Only look. The game strafes.'],
]
type TouchSlider = 'dragSpeed' | 'size' | 'opacity'
const FAULTS: [keyof Faults, string][] = [
    ['frameRatePhysics', 'Physics at the frame rate'],
    ['wholeMilliseconds', 'Whole-millisecond steps'],
    ['landingLuck', 'Landing luck'],
    ['edgeBug', 'Edge bug'],
    ['rampBug', 'Ramp bug'],
    ['quarterPush', 'Quarter push while rising'],
    ['hopSpeedCut', 'Hop speed cut'],
    ['jumpFatigue', 'Jump fatigue'],
]

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag)
    element.textContent = text
    element.className = className
    return element
}

export const createMenu = (root: HTMLElement, choices: Choices, actions: MenuActions): Menu => {
    const { play } = actions
    const slider = (
        label: string,
        [low, high, by]: [number, number, number],
        read: () => number,
        write: (value: number) => void,
    ): HTMLElement => {
        const row = make('label', '', 'slider')
        const value = make('output', String(Math.round(read() * 100) / 100))
        const input = make('input')
        Object.assign(input, { type: 'range', min: String(low), max: String(high), step: String(by) })
        input.value = String(read())
        input.addEventListener('input', () => {
            write(Number(input.value))
            value.textContent = input.value
            refresh()
        })
        row.append(make('span', label), input, value)
        return row
    }
    const toggle = (label: string, read: () => boolean, write: (on: boolean) => void): HTMLElement => {
        const row = make('label', '', 'toggle')
        const input = make('input')
        input.type = 'checkbox'
        input.checked = read()
        input.addEventListener('change', () => {
            write(input.checked)
            refresh()
        })
        row.append(input, make('span', label))
        return row
    }
    const note = make('p', '', 'note')
    const resume = make('button', 'Resume', 'go')
    resume.addEventListener('click', actions.resume)
    const go = make('button')
    go.addEventListener('click', () => play(false))
    const board = createBoardView(actions)
    const refreshBoard = (): void => {
        board.root.hidden = !actions.hasBoard()
        if (board.root.hidden) {
            return
        }
        const { rows, next, raced } = actions.board()
        board.draw(rows, next, raced)
    }
    /** What follows from the settings, on every move of a slider. */
    const refresh = (): void => {
        actions.chose()
        refreshBoard()
        const goesOn = actions.canResume()
        resume.hidden = !goesOn
        go.className = goesOn ? '' : 'go'
        go.textContent = goesOn ? 'Play again' : 'Play'
        const { wallMs, stepMs } = steppingOf(choices.settings)
        const slow = stepMs < wallMs - 1e-6 ? `, in ${Math.round((1 - stepMs / wallMs) * 100)}% slow motion` : ''
        note.textContent = `The physics steps ${(1000 / wallMs).toFixed(0)} times a second${slow}.`
    }

    const draw = (): void => {
        const { settings } = choices
        const skiing = settings.ski !== null
        const hand = actions.hand()
        const byTouch = hand === 'touch' || hand === 'thumb'
        const panel = make('div', '', 'panel')

        const courses = make('div', '', 'courses')
        for (const [id, title, about] of COURSES) {
            const button = make('button', '', id === choices.course ? 'on' : '')
            button.append(make('strong', title), make('span', about))
            button.addEventListener('click', () => {
                choices.course = id
                if (id === 'open-hills') {
                    choices.sparks = null
                }
                if ((id === 'open-hills') !== (choices.settings.ski !== null)) {
                    choices.settings = clonePreset(id === 'open-hills' ? 'ski' : 'easy')
                }
                draw()
            })
            courses.append(button)
        }
        // First, as on joining a server.
        panel.append(...noticeDoor)

        const start = make('div', '', 'start')
        const watch = make('button', 'Watch the bot')
        watch.addEventListener('click', () => play(true))
        start.append(resume, go, watch)

        const thumbs = make('div', '', 'thumbs')
        const { touch } = choices
        for (const [oneThumb, label, about] of byTouch ? THUMB_BUTTONS : []) {
            const button = make('button', '', touch.oneThumb === oneThumb ? 'on' : '')
            button.append(make('strong', label), make('span', about))
            button.addEventListener('click', () => {
                touch.oneThumb = oneThumb
                actions.touchChanged()
                draw()
            })
            thumbs.append(button)
        }

        const modes = make('div', '', 'modes')
        for (const [use, label] of skiing ? [] : SPARK_USES) {
            const button = make('button', label, use === choices.sparks ? 'on' : '')
            button.addEventListener('click', () => {
                choices.sparks = use
                draw()
            })
            modes.append(button)
        }
        const about = SPARK_USES.find(([use]) => use === choices.sparks)?.[2] ?? ''
        const modeNote = make('p', skiing ? '' : about, 'mode-note')

        const presets = make('div', '', 'presets')
        for (const [id, label] of skiing ? [] : PRESET_BUTTONS) {
            const button = make('button', label, settings.preset === id ? 'on' : '')
            button.addEventListener('click', () => {
                choices.settings = clonePreset(id)
                draw()
            })
            presets.append(button)
        }

        const difficulty = make('div', '', 'group')
        for (const [key, label, low, high, by] of SLIDERS) {
            const read = (): number => settings.difficulty[key]
            const write = (value: number): void => {
                settings.difficulty[key] = value
            }
            if (!skiing || key === 'gravity' || key === 'tickHz') {
                difficulty.append(slider(label, [low, high, by], read, write))
            }
        }
        const { ski } = settings
        if (ski !== null) {
            difficulty.append(
                slider(
                    'Jet lift',
                    [600, 1800, 20],
                    () => ski.jetLift,
                    (value) => {
                        ski.jetLift = value
                    },
                ),
                slider(
                    'Jet recharge',
                    [5, 80, 1],
                    () => ski.rechargePerS,
                    (value) => {
                        ski.rechargePerS = value
                    },
                ),
                slider(
                    'Carving',
                    [0, 200, 5],
                    () => ski.carveDegPerS,
                    (value) => {
                        ski.carveDegPerS = value
                    },
                ),
            )
        }
        difficulty.append(
            toggle(
                'Checkpoints',
                () => settings.difficulty.checkpoints,
                (on) => {
                    settings.difficulty.checkpoints = on
                },
            ),
        )

        const faults = make('div', '', 'group')
        if (!skiing) {
            for (const [key, label] of FAULTS) {
                faults.append(
                    toggle(
                        label,
                        () => settings.faults[key],
                        (on) => {
                            settings.faults[key] = on
                        },
                    ),
                )
            }
            faults.append(
                slider(
                    'Frame rate, for the first two',
                    [30, 300, 1],
                    () => settings.clientFps,
                    (value) => {
                        settings.clientFps = value
                    },
                ),
            )
        }

        const mouse = make('div', '', 'group')
        const touchSlider = (label: string, range: [number, number, number], key: TouchSlider): HTMLElement =>
            slider(
                label,
                range,
                () => touch[key],
                (value) => {
                    touch[key] = value
                    actions.touchChanged()
                },
            )
        mouse.append(
            ...(byTouch
                ? [
                      touchSlider('Drag speed', [0.4, 2.5, 0.05], 'dragSpeed'),
                      touchSlider('Button size', [0.7, 1.5, 0.05], 'size'),
                      touchSlider('Button opacity', [0.2, 1, 0.05], 'opacity'),
                  ]
                : [
                      slider(
                          hand === 'gamepad' ? 'Look speed' : 'Mouse sensitivity',
                          [0.2, 8, 0.1],
                          () => choices.sensitivity,
                          (value) => {
                              choices.sensitivity = value
                          },
                      ),
                  ]),
            slider(
                'Field of view',
                [75, 120, 1],
                () => choices.fovDeg,
                (value) => {
                    choices.fovDeg = value
                },
            ),
            toggle(
                'Ghost',
                () => choices.showGhost,
                (on) => {
                    choices.showGhost = on
                },
            ),
        )

        const more = make('details')
        more.append(make('summary', 'Settings'))
        const columns = make('div', '', 'columns')
        columns.append(difficulty)
        if (!skiing) {
            columns.append(faults)
        }
        columns.append(mouse)
        more.append(note, columns)
        more.open = wasOpen
        more.addEventListener('toggle', () => {
            wasOpen = more.open
        })

        const help = helpFor(hand, skiing)
        panel.append(courses, start, modes, modeNote, thumbs, presets, make('p', help, 'help'), board.root, more)
        root.replaceChildren(panel)
        refresh()
    }
    let wasOpen = false
    const noticeDoor = makeNoticeDoor()
    draw()
    return {
        show(on) {
            if (on) {
                draw()
            }
            root.hidden = !on
        },
        refreshBoard,
    }
}
