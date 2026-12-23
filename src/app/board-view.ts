import type { PersonId } from '../ladder/people.ts'
import { clockText } from './hud.ts'
import type { Row } from './rivals.ts'

export interface BoardActions {
    race: (id: PersonId) => Promise<void>
    /** Back to your own best as the ghost, or to the bot before there is one. */
    raceSelf: () => void
    watch: (id: PersonId) => Promise<void>
}

export interface BoardView {
    root: HTMLElement
    draw: (rows: readonly Row[], next: Row | null, raced: PersonId | null) => void
}

const make = <T extends keyof HTMLElementTagNameMap>(tag: T, text = '', className = ''): HTMLElementTagNameMap[T] => {
    const element = document.createElement(tag)
    element.textContent = text
    element.className = className
    return element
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

const timeOf = ({ id, timeMs, busy }: Row): string =>
    timeMs === null ? (busy ? 'practicing' : id === null ? 'no time yet' : 'no finish') : clockText(timeMs)

export const createBoardView = ({ race, raceSelf, watch }: BoardActions): BoardView => {
    const root = make('section', '', 'board')
    /** The row that shows its buttons. */
    let open: PersonId | null = null
    let drawn = ''
    /** Tries come in several times a second while everybody catches up. A list swapped under a thumb eats the tap. */
    let pressed = false
    let late: (() => void) | null = null
    root.addEventListener('pointerdown', () => {
        pressed = true
    })
    for (const type of ['pointerup', 'pointercancel']) {
        globalThis.addEventListener(type, () => {
            // After the click, which comes right behind.
            setTimeout(() => {
                pressed = false
                late?.()
                late = null
            }, 50)
        })
    }

    /** Their run is played again first. That is quick, but not always. */
    const starter = (button: HTMLButtonElement, name: string, act: () => Promise<void>): void => {
        const label = button.firstChild?.textContent ?? ''
        button.addEventListener('click', () => {
            const say = (text: string): void => {
                if (button.firstChild !== null) {
                    button.firstChild.textContent = text
                }
            }
            // A second press would only ask for the same run again.
            button.disabled = true
            say(`${name} gets ready`)
            void act().finally(() => {
                button.disabled = false
                say(label)
            })
        })
    }

    const buttonsFor = (id: PersonId, name: string): HTMLElement => {
        const buttons = make('div', '', 'board-do')
        for (const [label, act] of [
            [`Race ${name}`, race],
            [`Watch ${name}`, watch],
        ] as const) {
            const button = make('button', label)
            starter(button, name, async () => act(id))
            buttons.append(button)
        }
        return buttons
    }

    const draw: BoardView['draw'] = (rows, next, raced) => {
        if (pressed) {
            late = () => draw(rows, next, raced)
            return
        }
        const state = JSON.stringify([rows, next?.id, raced, open])
        if (state === drawn) {
            return
        }
        drawn = state
        const mine = rows.find(({ id }) => id === null)?.timeMs ?? null
        const parts: HTMLElement[] = []
        if (next !== null && next.id !== null && next.timeMs !== null) {
            const { id, name, timeMs } = next
            const offer = make('button', '', 'offer')
            const gap = (((mine ?? 0) - timeMs) / 1000).toFixed(2)
            const how = mine === null ? `finishes in ${clockText(timeMs)}` : `${gap} s ahead of you`
            offer.append(make('strong', `Race ${name}`), make('span', how))
            starter(offer, name, async () => race(id))
            parts.push(offer)
        }
        const list = make('ol')
        for (const row of rows) {
            const { id, name, about } = row
            const item = make('li', '', id === null ? 'you' : id === raced ? 'on' : '')
            const line = make(id === null ? 'div' : 'button', '', 'board-row')
            line.append(make('strong', name), drawCurve(row.curve), make('span', timeOf(row)))
            item.append(line)
            if (id === null && raced !== null) {
                const back = make('div', '', 'board-do')
                const button = make('button', row.timeMs === null ? 'Race the bot' : 'Race yourself')
                button.addEventListener('click', raceSelf)
                back.append(button)
                item.append(back)
            }
            if (id !== null) {
                line.setAttribute('aria-expanded', String(open === id))
                line.addEventListener('click', () => {
                    open = open === id ? null : id
                    pressed = false
                    draw(rows, next, raced)
                })
                if (open === id) {
                    item.append(make('p', about))
                    if (row.timeMs !== null) {
                        item.append(buttonsFor(id, name))
                    }
                }
            }
            list.append(item)
        }
        parts.push(list)
        root.replaceChildren(...parts)
        root.dataset['busy'] = String(rows.some(({ busy }) => busy))
    }
    return { root, draw }
}
