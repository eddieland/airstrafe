import { clockText } from './hud.ts'
import type { Against, Choices } from './choices.ts'
import { isHills, modeOf } from './choices.ts'
import { make, makeButton, makeOption } from './dom.ts'
import { MODES } from './lists.ts'
import type { Row } from './rivals.ts'
import { createSheet } from './sheet.ts'

export interface PlaySheetActions {
    /** Fastest first, the player among them once they have a time. */
    rows: () => { rows: Row[]; next: Row | null }
    /** Whose ghost it is in fact: 'best' is the bot until there is a best. */
    against: () => Against
    /** The player's best with lights to collect, in words, or ''. */
    lights: () => string
    /** A mode or a rival was chosen. */
    chose: () => void
    play: () => void
    watch: (who: Against) => Promise<void>
}

export interface PlaySheet {
    open: () => void
    /** Somebody on the board got faster. */
    refresh: () => void
}

const CURVE = { width: 64, height: 18, pad: 2 }
/** A best time coming down, try by try. No axis: it only says who is still getting faster. */
const drawCurve = (curve: readonly number[]): SVGSVGElement => {
    const space = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(space, 'svg')
    const { width, height, pad } = CURVE
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
    svg.setAttribute('aria-hidden', 'true')
    const top = Math.max(...curve)
    const low = Math.min(...curve)
    if (top > low) {
        const line = document.createElementNS(space, 'polyline')
        const points = curve.map((ms, i) => {
            const x = pad + ((width - pad * 2) * i) / (curve.length - 1)
            const y = pad + ((height - pad * 2) * (top - ms)) / (top - low)
            return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        line.setAttribute('points', points.join(' '))
        svg.append(line)
    }
    return svg
}

export const timeOf = ({ timeMs, busy }: Row): string =>
    timeMs === null ? (busy ? 'practicing' : 'no finish yet') : clockText(timeMs)

interface Rival {
    who: Against
    name: string
    about: string
    curve: number[]
    time: string
    /** There is a run of theirs to look at. */
    canWatch: boolean
}
const BOT: Rival = {
    who: 'bot',
    name: 'The bot',
    about: 'Shows how it is done. Its ghost goes ahead of you.',
    curve: [],
    time: 'shows the way',
    canWatch: true,
}
const NOBODY: Rival = {
    who: 'nobody',
    name: 'Nobody',
    about: 'Only you and the clock.',
    curve: [],
    time: '',
    canWatch: false,
}

/** What Play plays: the mode, and in a race the ghost. Both lists scroll, so both can grow. */
export const createPlaySheet = (choices: Choices, actions: PlaySheetActions): PlaySheet => {
    const sheet = createSheet('What do you play?', 'plays')
    const modes = make('div', '', 'modes')
    const board = make('section', '', 'board')
    const play = makeButton('Play', 'play', () => {
        sheet.close()
        actions.play()
    })
    sheet.body.append(modes, board)
    sheet.foot.append(play)

    let drawn = ''
    /** Tries come in several times a second while everybody catches up. A list swapped under a thumb eats the tap. */
    let pressed = false
    let late = false
    board.addEventListener('pointerdown', () => {
        pressed = true
    })
    for (const type of ['pointerup', 'pointercancel']) {
        globalThis.addEventListener(type, () => {
            // After the click, which comes right behind.
            setTimeout(() => {
                pressed = false
                if (late) {
                    refresh()
                }
            }, 50)
        })
    }

    const drawModes = (): void => {
        const now = modeOf(choices)
        modes.replaceChildren(
            ...MODES.filter(({ id }) => id === null || !isHills(choices.course)).map(({ id, name, about }) =>
                makeOption(name, about, id === now, () => {
                    choices.mode = id
                    actions.chose()
                    draw()
                }),
            ),
        )
        const on = modes.querySelector<HTMLElement>('[aria-pressed="true"]')
        modes.scrollLeft = on === null ? 0 : on.offsetLeft - (modes.clientWidth - on.offsetWidth) / 2
    }

    const watchButton = ({ who, name }: Rival): HTMLButtonElement => {
        const label = who === 'bot' ? 'Watch the bot' : `Watch ${name}`
        const button = makeButton(label, 'watch', () => {
            // Their run is played again first. That is quick, but not always. A second press would only ask again.
            button.disabled = true
            button.textContent = `${name} gets ready`
            void actions.watch(who).finally(() => {
                button.disabled = false
                button.textContent = label
            })
        })
        return button
    }

    const drawRival = (rival: Rival, chosen: boolean, isNext: boolean): HTMLElement => {
        const item = make('li')
        const line = makeButton('', 'rival', () => {
            choices.against = rival.who
            pressed = false
            actions.chose()
            refresh()
        })
        line.dataset['who'] = rival.who
        line.setAttribute('aria-pressed', String(chosen))
        const name = make('strong', rival.name)
        if (isNext) {
            name.append(make('em', 'next to beat'))
        }
        line.append(name, drawCurve(rival.curve), make('span', rival.time))
        item.append(line)
        if (chosen) {
            const more = make('div', '', 'rival-more')
            more.append(make('p', rival.about))
            if (rival.canWatch) {
                more.append(watchButton(rival))
            }
            item.append(more)
        }
        return item
    }

    const refresh = (): void => {
        if (!sheet.root.open) {
            return
        }
        late = pressed
        if (pressed) {
            return
        }
        if (modeOf(choices) !== null) {
            drawn = ''
            const best = actions.lights()
            const watch = make('div', '', 'watch-lights')
            watch.append(watchButton(BOT))
            board.replaceChildren(
                make('h3', 'Against'),
                make('p', best === '' ? 'Your own best, once you have one.' : `Your own best: ${best}.`, 'lights-best'),
                watch,
            )
            return
        }
        const { rows, next } = actions.rows()
        const against = actions.against()
        const state = JSON.stringify([rows, next?.id, against])
        if (state === drawn) {
            return
        }
        drawn = state
        const people = rows
            .filter(({ id, timeMs }) => id !== null || timeMs !== null)
            .map((row): Rival => ({
                who: row.id ?? 'best',
                name: row.name,
                about: row.id === null ? 'Your own best run, as a ghost.' : row.about,
                curve: row.curve,
                time: timeOf(row),
                canWatch: row.id !== null && row.timeMs !== null,
            }))
        const held = document.activeElement instanceof HTMLElement ? document.activeElement.dataset['who'] : undefined
        const list = make('ol')
        for (const rival of [...people, BOT, NOBODY]) {
            list.append(drawRival(rival, rival.who === against, next !== null && next.id === rival.who))
        }
        board.replaceChildren(make('h3', 'Against'), list)
        board.dataset['busy'] = String(rows.some(({ busy }) => busy))
        if (held !== undefined) {
            board.querySelector<HTMLElement>(`[data-who="${held}"]`)?.focus({ preventScroll: true })
        }
    }

    const draw = (): void => {
        drawModes()
        refresh()
    }

    return {
        open() {
            drawn = ''
            pressed = false
            sheet.open()
            draw()
            play.focus({ preventScroll: true })
        },
        refresh,
    }
}
