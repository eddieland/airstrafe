/**
 * The message of the day, as a surf server greets you with: what changed in the game, behind a line at the top of the
 * menu. The words are written by the build (tools/changelog.ts) and fetched when the board is opened. A dot on the line
 * says something is newer than the last look; a first visit has none.
 */
import './notice.css'

export interface Change {
    /** When it was made, ISO 8601 in UTC, so two compare as text. */
    at: string
    text: string
}

/** When the newest change was made; '' for a build with no log. Set by tools/changelog.ts. */
declare const __NEWEST__: string

const KEY = 'airstrafe:notice'
const BOARD =
    '<svg viewBox="0 0 24 20" width="22" height="18" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M2 2h20v12H2ZM7 14v5M17 14v5M6 6h12M6 10h7"/></svg>'

const recall = (): string | null => {
    try {
        return localStorage.getItem(KEY)
    } catch {
        // Storage is blocked: nothing is remembered, so nothing is called new.
        return null
    }
}
const remember = (at: string): void => {
    try {
        localStorage.setItem(KEY, at)
    } catch {
        // As above.
    }
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag)
    element.textContent = text
    element.className = className
    return element
}

/** The changes by the player's own day, in the order they came: newest first. */
const list = (changes: Change[], seen: string): HTMLElement[] => {
    const out: HTMLElement[] = []
    const thisYear = new Date().getFullYear()
    let last = ''
    let entries = make('ul')
    for (const change of changes) {
        const date = new Date(change.at)
        const year = date.getFullYear() === thisYear ? undefined : 'numeric'
        const day = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year })
        if (day !== last) {
            entries = make('ul')
            out.push(make('h3', day), entries)
            last = day
        }
        const entry = make('li')
        if (change.at > seen) {
            entry.append(make('b', 'New'), ' ')
        }
        entry.append(change.text)
        entries.append(entry)
    }
    return out
}

/** The line in the menu that opens the board, or nothing when the build had no log. */
export const makeNoticeDoor = (): HTMLElement[] => {
    const newest = __NEWEST__
    if (newest === '') {
        return []
    }
    let seen = recall() ?? newest
    remember(seen)

    const door = make('button', '', 'notice-door')
    door.type = 'button'
    door.setAttribute('aria-haspopup', 'dialog')
    door.innerHTML = BOARD
    const dot = make('i')
    dot.setAttribute('role', 'img')
    dot.setAttribute('aria-label', 'something new')
    dot.hidden = newest <= seen
    door.append(make('span', 'Message of the day'), dot)

    const open = async (): Promise<void> => {
        const board = make('dialog', '', 'notice')
        const title = make('h2', 'Message of the day')
        title.id = 'notice-title'
        board.setAttribute('aria-labelledby', title.id)
        const body = make('div', '', 'notice-body')
        // It scrolls, so the keyboard has to be able to reach it.
        body.tabIndex = 0
        body.setAttribute('role', 'region')
        body.setAttribute('aria-label', 'What changed')
        const status = make('p', 'Receiving…')
        status.setAttribute('role', 'status')
        body.append(status)
        const ok = make('button', 'OK')
        ok.type = 'button'
        ok.addEventListener('click', () => board.close())
        const frame = make('div', '', 'notice-frame')
        frame.append(title, body, ok)
        board.append(frame)
        // A press beside the board lands on the dialog itself, and so does the second of a double press on the door.
        board.addEventListener('click', (event) => {
            if (event.target === board && performance.now() - opened > 400) {
                board.close()
            }
        })
        board.addEventListener('close', () => board.remove())
        document.body.append(board)
        board.showModal()
        const opened = performance.now()
        try {
            const response = await fetch('./changelog.json')
            const changes = (await response.json()) as Change[]
            body.replaceChildren(make('p', 'Welcome to Airstrafe. Lately on this server:'), ...list(changes, seen))
            if (!board.open) {
                return
            }
            seen = changes[0]?.at ?? newest
            remember(seen)
            dot.hidden = true
        } catch {
            status.textContent = 'No answer from the server. Close this and try again.'
        }
    }
    door.addEventListener('click', () => void open())
    return [door]
}
