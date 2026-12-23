import './watch-bar.css'
import { make, makeButton, makeIconButton } from './dom.ts'

export interface WatchActions {
    leave: () => void
    /** Another surfer on this course, or this surfer on another course. */
    surfer: (by: 1 | -1) => void
    place: (by: 1 | -1) => void
    play: () => void
}

export interface Watched {
    name: string
    /** Their time here, and whether it is the fastest. */
    time: string
    place: string
}

export interface WatchBar {
    show: (on: boolean) => void
    say: (now: Watched) => void
}

/** Over a run that somebody else surfs: who it is and where, and one press to change either or to play it yourself. */
export const createWatchBar = (root: HTMLElement, actions: WatchActions): WatchBar => {
    const name = make('strong')
    const time = make('span')
    const place = make('strong')
    const step = (what: string, parts: HTMLElement[], act: (by: 1 | -1) => void): HTMLElement => {
        const row = make('div', '', 'step')
        row.setAttribute('role', 'group')
        row.setAttribute('aria-label', what)
        const middle = make('div')
        middle.setAttribute('aria-live', 'polite')
        middle.append(...parts)
        row.append(
            makeIconButton('M15 5 8 12l7 7', `The ${what} before`, 'icon', () => act(-1)),
            middle,
            makeIconButton('m9 5 7 7-7 7', `The next ${what}`, 'icon', () => act(1)),
        )
        return row
    }
    const leave = makeIconButton('M6 6l12 12M18 6 6 18', 'Stop watching', 'icon watch-leave', actions.leave)
    const play = makeButton('Play this course', 'watch-play', actions.play)
    const bar = make('div', '', 'watch-bar')
    bar.append(step('surfer', [name, time], actions.surfer), step('course', [place], actions.place), play)
    root.append(leave, bar)
    // What the run says has to stay clear of it.
    new ResizeObserver(() => {
        if (!root.hidden) {
            document.documentElement.style.setProperty('--watch-height', `${bar.offsetHeight}px`)
        }
    }).observe(bar)
    return {
        show(on) {
            root.hidden = !on
        },
        say(now) {
            name.textContent = now.name
            time.textContent = now.time
            place.textContent = now.place
        },
    }
}
