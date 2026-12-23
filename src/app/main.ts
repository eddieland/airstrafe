import './style.css'
import './sparks.css'
import type { Course } from '../core/course.ts'
import { angleBetween, clamp, stepsFromRadians, vec } from '../core/math.ts'
import { BACK, FORWARD, JET, JUMP, LEFT, RESPAWN, RIGHT, SKI } from '../core/move.ts'
import type { Input } from '../core/move.ts'
import { makeBot, makeCourse, playBot } from '../core/play.ts'
import type { CourseId } from '../core/play.ts'
import { createRun, createRunner, record, replay } from '../core/run.ts'
import type { Run } from '../core/run.ts'
import { clonePreset, PRESETS, steppingOf } from '../core/settings.ts'
import type { PresetId, Settings } from '../core/settings.ts'
import { createControllerReader, findController, LOOK_DEG_PER_S } from '../input/gamepad.ts'
import type { ButtonId } from '../input/pad.ts'
import { createHands, DRAG_DEG_PER_PX, DRAG_PITCH_SHARE, helpTurn } from '../input/steer.ts'
import type { PersonId } from '../ladder/people.ts'
import { clockText, createHud, THE_BOT } from './hud.ts'
import { createMenu } from './menu.ts'
import type { Choices } from './menu.ts'
import { beatAt, COUNT_IN_MS, createPauseScreen } from './pause.ts'
import { createView } from './scene.ts'
import { createRivals } from './rivals.ts'
import type { RivalRun } from './rivals.ts'
import { createSound } from './sound.ts'
import { createSparks, sparkUse } from './sparks.ts'
import { boardKey, loadBest, loadTouch, saveBest, saveTouch } from './store.ts'
import { createTouchLayer } from './touch.ts'
import type { Hand } from './words.ts'

const params = new URLSearchParams(location.search)
const isPreset = (id: string | null): id is PresetId => id !== null && Object.hasOwn(PRESETS, id)
const COURSE_IDS: CourseId[] = ['first-light', 'long-water', 'open-hills']

const presetAsked = params.get('preset')
const courseAsked = COURSE_IDS.find((id) => id === params.get('course')) ?? 'first-light'
const choices: Choices = {
    course: courseAsked,
    settings: clonePreset(isPreset(presetAsked) ? presetAsked : courseAsked === 'open-hills' ? 'ski' : 'easy'),
    sensitivity: 2.2,
    fovDeg: 95,
    showGhost: true,
    sparks: courseAsked === 'open-hills' ? null : sparkUse(params.get('sparks')),
    touch: loadTouch(),
}

const element = (id: string): HTMLElement => {
    const found = document.querySelector<HTMLElement>(`#${id}`)
    if (found === null) {
        throw new Error(`index.html has no #${id}`)
    }
    return found
}
const canvas = document.querySelector('canvas')
if (canvas === null) {
    throw new Error('index.html has no canvas')
}

const view = await createView(canvas, params.has('gl'))
const hud = createHud(element('hud'))
const sound = createSound()
const sparks = createSparks(view.scene, element('hud'), sound)

interface Rival extends RivalRun {
    /** It starts its clock with the player's, however long it takes before the line. */
    waits: boolean
}
type Bot = (run: Run) => Input

/** Everything that belongs to the course being played. Made again when the course or a setting changes. */
interface Session {
    course: Course
    settings: Settings
    run: Run
    step: (run: Run, input: Input) => void
    inputs: number[]
    /** The run to race: found once, then replayed from its inputs at every restart. */
    rival: Rival | null
    ghost: { run: Run; next: () => boolean } | null
    /** Who plays in the player's place, and how to make them again for the next run. */
    bot: Bot | null
    makeBot: (() => Bot) | null
    wallMs: number
    /** It stands still, and can go on. */
    paused: boolean
}

/** Somebody from the board, chosen to race, on the board they were chosen on. */
let raced: { id: PersonId; board: string; run: RivalRun } | null = null
const racedNow = (settings: Settings): typeof raced =>
    raced !== null && sparks.use() === null && raced.board === boardKey(choices.course, settings) ? raced : null

const findRival = (settings: Settings): Rival | null => {
    if (sparks.use() !== null) {
        // Only your own best with these sparks. The bot's ghost would be one more light among them.
        const own = sparks.best(settings)
        return own === null ? null : { label: 'your best', waits: false, ...own }
    }
    const chosen = racedNow(settings)
    if (chosen !== null) {
        return { ...chosen.run, waits: true }
    }
    const best = loadBest(choices.course, settings)
    if (best !== null) {
        return { label: 'your best', inputs: best.inputs, splitsMs: best.splitsMs, waits: false }
    }
    // Nobody has finished yet: the bot shows the way. Take its first clean run.
    let rival: Rival = { label: THE_BOT, inputs: [], splitsMs: [], waits: false }
    for (let seed = 1; seed <= 12; seed += 1) {
        const inputs: number[] = []
        const run = playBot(choices.course, settings, 'expert', seed, { limitS: 120, inputs })
        rival = { label: THE_BOT, inputs, splitsMs: run.splitsMs, waits: false }
        if (run.phase === 'finished' && run.falls === 0) {
            break
        }
    }
    return rival
}

const makeGhost = ({ course, settings, rival }: Pick<Session, 'course' | 'settings' | 'rival'>): Session['ghost'] => {
    if (rival === null) {
        return null
    }
    const run = createRun(course, settings)
    const next = replay(rival.inputs, createRunner(course, settings), run)
    while (rival.waits && run.phase === 'ready' && next()) {
        // Up to the line, where it waits.
    }
    return { run, next }
}

const makeSession = (makeBotNow: Session['makeBot']): Session => {
    const settings = structuredClone(choices.settings)
    const course = makeCourse(choices.course, settings)
    view.showCourse(course)
    hud.setCourse(course)
    const run = createRun(course, settings)
    sparks.begin(choices.sparks, course, run)
    const rival = choices.showGhost ? findRival(settings) : null
    return {
        course,
        settings,
        run,
        step: createRunner(course, settings),
        inputs: [],
        rival,
        ghost: makeGhost({ course, settings, rival }),
        bot: makeBotNow?.() ?? null,
        makeBot: makeBotNow,
        wallMs: steppingOf(settings).wallMs,
        paused: false,
    }
}

const botAsked = params.get('bot')
const seedAsked = Number(params.get('seed') ?? 1)
const skillAsked = botAsked === 'beginner' || botAsked === 'regular' ? botAsked : 'expert'
/** The bot that shows how it is done, sparks included. */
const makeGuide = (): Bot => sparks.steer(makeBot(choices.settings, skillAsked, seedAsked))

/** Plays a run from the board, step by step. */
const playerOf = ({ inputs }: RivalRun): Bot => {
    const steps: Input[] = []
    for (let i = 0; i + 2 < inputs.length; i += 3) {
        const input = { yaw: inputs[i + 1] ?? 0, keys: inputs[i + 2] ?? 0 }
        for (let n = inputs[i] ?? 0; n > 0; n -= 1) {
            steps.push(input)
        }
    }
    return ({ tick }) => steps[tick] ?? { yaw: steps.at(-1)?.yaw ?? 0, keys: 0 }
}
let session = makeSession(botAsked === null ? null : makeGuide)
/**
 * Who from the board is being watched. The camera then looks where they go and not where they look: Alien's view jumps
 * at every step, and nobody could watch that.
 */
let watched: string | null = null

const LEVEL = -0.12
const DEGREE = Math.PI / 180
let yaw = 0
let pitch = LEVEL
/** Held on the keyboard and the mouse. */
let keys = 0
/** What the last step was given, whichever hand it came from. */
let sent = 0
let playing = false
/** What is left of the count before a run goes on. Nobody can hold the right key the moment a screen goes away. */
let countInMs = 0
/** Whether this run has gone on for long enough to count as practice for everybody. */
let counted = false
const COUNTS_AFTER_MS = 5000
let owedMs = 0
let roll = 0
let widen = 0
const before = vec(0, 0, 0)
const ghostBefore = vec(0, 0, 0)
const eye = vec(0, 0, 0)
const ghostAt = vec(0, 0, 0)

const restart = (): void => {
    session.run = createRun(session.course, session.settings)
    session.inputs = []
    session.ghost = makeGhost(session)
    session.bot = session.makeBot?.() ?? null
    counted = false
    countInMs = 0
    sparks.restart(session.run)
    view.clearGhost()
    hud.clear()
    hands.reset()
    owedMs = 0
    if (hand() !== 'keys') {
        pitch = LEVEL
    }
}

// What the player steers with. The keyboard and the mouse always work; touch and a controller add to them.
// Not asked whether it hovers too: some phones say they do.
let byTouch = matchMedia('(pointer: coarse)').matches
let controllerUsed = false
const readController = createControllerReader()
const hands = createHands()
const controller = (): ReturnType<typeof findController> => {
    try {
        return findController(navigator.getGamepads?.() ?? [])
    } catch {
        // A page that embeds this one can forbid it.
        return null
    }
}
const hand = (): Hand => {
    if ((byTouch || controllerUsed) && controller() !== null) {
        return 'gamepad'
    }
    return byTouch ? (choices.touch.oneThumb ? 'thumb' : 'touch') : 'keys'
}
let controllerKeys = 0

/** The keys for one step, from everything the player can hold. */
const keysHeld = (run: Run): number => {
    const now = hand()
    if (now === 'keys') {
        return keys
    }
    const held = { keys: touch.pad.keys() | controllerKeys, touching: touch.pad.touching() }
    return keys | hands.keysFor(run, held, now === 'thumb', yaw)
}

const WATCH_EASE_MS = 90
/** One step of the simulation, and what follows from it. */
const tick = (yawNow: number): void => {
    const { run, ghost, rival } = session
    if (run.placed !== null) {
        yaw = (run.placed / 65_536) * 2 * Math.PI
    }
    const input = session.bot?.(run) ?? {
        yaw: stepsFromRadians(run.placed === null ? yawNow : yaw),
        keys: keysHeld(run),
    }
    sent = input.keys
    Object.assign(before, run.mover.position)
    if (
        run.phase === 'ready' &&
        run.mover.onGround &&
        input.keys === 0 &&
        Math.hypot(run.mover.velocity.x, run.mover.velocity.z) < 1
    ) {
        // Standing on the platform is not part of the run, so it is not recorded and the ghost waits.
        run.mover.jumpHeld = false
        return
    }
    keys &= ~RESPAWN
    if (session.bot !== null) {
        const { x, z } = run.mover.velocity
        const looks = watched === null || Math.hypot(x, z) < 60
        const goal = looks ? (input.yaw / 65_536) * 2 * Math.PI : Math.atan2(-x, -z)
        yaw += angleBetween(yaw, goal) * (watched === null ? 1 : Math.min(1, session.wallMs / WATCH_EASE_MS))
    }
    record(session.inputs, input)
    session.step(run, input)
    sparks.after(run)
    if (run.placed !== null) {
        Object.assign(before, run.mover.position)
        yaw = (run.placed / 65_536) * 2 * Math.PI
    }
    if (ghost !== null) {
        Object.assign(ghostBefore, ghost.run.mover.position)
        if (rival?.waits !== true || (run.phase !== 'ready' && run.news !== 'start')) {
            ghost.next()
        }
    }
    if (!counted && session.bot === null && run.timeMs > COUNTS_AFTER_MS) {
        counted = true
        rivals.playerRan(choices.course)
    }
    if (run.news === 'checkpoint' || run.news === 'finish') {
        const split = run.splitsMs.at(-1) ?? 0
        const theirs = rival?.splitsMs[run.splitsMs.length - 1]
        hud.split(split, theirs === undefined ? null : split - theirs, rival?.label ?? '')
        sound.chime(run.news === 'finish' ? 880 : 587)
    }
    if (run.news === 'fall') {
        sound.chime(147)
        if (run.phase === 'ready') {
            restart()
        }
        hud.fell()
    }
    if (run.news === 'finish') {
        const timed = sparks.use() === null
        const previous = timed ? loadBest(choices.course, session.settings) : null
        const isBest = timed
            ? session.bot === null && (previous === null || run.timeMs < previous.timeMs)
            : sparks.finish(run, session.inputs, session.bot === null)
        if (isBest) {
            const { settings, inputs } = session
            const { timeMs, splitsMs } = run
            if (timed) {
                saveBest({ course: choices.course, settings, timeMs, splitsMs, inputs: [...inputs] })
            }
            // It is the one to beat from the next restart, storage or no storage.
            if (racedNow(settings) === null) {
                session.rival = { label: 'your best', inputs: [...inputs], splitsMs, waits: false }
            }
        }
        const next = timed && session.bot === null ? rivals.next(choices.course, session.settings, run.timeMs) : null
        hud.finish(run, isBest, hand(), next)
    }
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Turn the view by a drag or a stick, in radians, with whatever help the settings give a coarse hand. */
const turnBy = (left: number, up: number): void => {
    if (playing && countInMs === 0 && session.bot === null) {
        yaw += helpTurn(sparks.helped(session.run), yaw, left)
        pitch = clamp(pitch + up, -0.9, 0.7)
    }
}

const readHands = (elapsedMs: number): void => {
    const drag = touch.pad.takeDrag()
    const perPx = DRAG_DEG_PER_PX * choices.touch.dragSpeed * DEGREE
    turnBy(-drag.x * perPx, -drag.y * perPx * DRAG_PITCH_SHARE)

    const connected = controller()
    controllerKeys = 0
    if (connected !== null) {
        const { keys: pushed, look, actions, used } = readController(connected, session.settings.ski !== null, !playing)
        controllerUsed ||= used
        controllerKeys = pushed
        // The slider sits at 2.2 for a mouse, so that is this stick's normal speed too.
        const turned = (LOOK_DEG_PER_S * (choices.sensitivity / 2.2) * DEGREE * Math.min(elapsedMs, 120)) / 1000
        turnBy(-look.x * turned, -look.y * turned * DRAG_PITCH_SHARE)
        for (const action of actions) {
            act(action)
        }
    }
    showHand()
}

const act = (action: 'restart' | 'menu' | 'confirm' | 'checkpoint'): void => {
    // The message of the day is open over the menu: a controller's button must not start a run under it.
    if (document.querySelector('dialog[open]') !== null) {
        return
    }
    if (!playing) {
        if (action === 'confirm' || action === 'menu') {
            if (pauseScreen.shown() || canResume()) {
                resume()
            } else {
                play(false)
            }
        } else if (action === 'restart' && pauseScreen.shown()) {
            again()
        }
    } else if (action === 'restart') {
        restart()
    } else if (action === 'menu') {
        pause()
    } else if (action === 'checkpoint') {
        keys |= RESPAWN
    }
}

let shown = ''
let shownHand: Hand = hand()
/** Buttons, words and menu follow the hand: a controller that connects takes the buttons away, and gives them back. */
const showHand = (): void => {
    const now = hand()
    const skiing = session.settings.ski !== null
    const visible = playing || peeking
    const watching = session.bot !== null && playing
    const over = session.run.phase === 'finished'
    const state = JSON.stringify([now, skiing, visible, watching, over, choices.touch])
    if (state === shown) {
        return
    }
    const before = shownHand
    shown = state
    shownHand = now
    document.documentElement.dataset['hand'] = now
    const { size, opacity, oneThumb } = choices.touch
    const buttons = visible && (now === 'touch' || now === 'thumb')
    element('pad').hidden = !visible || now === 'keys'
    touch.show(buttons ? { size, opacity, oneThumb, skiing, watching, over } : null)
    if (visible && !buttons) {
        // Another hand plays, and a button nobody sees must not answer. In a pause the fingers keep theirs.
        touch.pad.setButtons([])
    }
    if (!playing) {
        // Drawn again only for another hand: a slider must not be swapped out under a finger.
        if (before !== now && !element('menu').hidden) {
            menu.show(true)
        }
    } else if (before === 'gamepad' && controller() === null && !watching) {
        // The controller went away in the middle of a run.
        interrupt()
    }
}

const frame = (elapsedMs: number): void => {
    readHands(elapsedMs)
    if (playing && countInMs > 0) {
        countInMs = Math.max(0, countInMs - Math.min(elapsedMs, 120))
        if (countInMs === 0 && hand() === 'keys' && document.pointerLockElement === null) {
            // Browsers refuse the mouse for a second after Esc.
            captureMouse()
        }
    } else if (playing) {
        owedMs += Math.min(elapsedMs, 120)
        while (owedMs >= session.wallMs) {
            tick(yaw)
            owedMs -= session.wallMs
        }
    }
    const { run, ghost, rival } = session
    const { mover } = run
    const part = clamp(owedMs / session.wallMs, 0, 1)
    eye.x = mix(before.x, mover.position.x, part)
    eye.y = mix(before.y, mover.position.y, part) + session.settings.engine.eyeHeight
    eye.z = mix(before.z, mover.position.z, part)
    const v = mover.velocity
    const speed = Math.hypot(v.x, v.z)
    // Speed is felt in three places: the picture widens, leans into the ramp, and the wind draws lines.
    const ease = 1 - Math.exp(-elapsedMs / 140)
    widen = mix(widen, clamp((speed - 300) / 2000, 0, 1) * 24, ease)
    const onto = mover.onRamp ? mover.rampNormal.x * Math.cos(yaw) - mover.rampNormal.z * Math.sin(yaw) : 0
    roll = mix(roll, -onto * 0.075, ease * 0.7)
    if (ghost !== null) {
        ghostAt.x = mix(ghostBefore.x, ghost.run.mover.position.x, part)
        ghostAt.y = mix(ghostBefore.y, ghost.run.mover.position.y, part)
        ghostAt.z = mix(ghostBefore.z, ghost.run.mover.position.z, part)
    }
    const apart = Math.hypot(ghostAt.x - eye.x, ghostAt.y - eye.y, ghostAt.z - eye.z)
    const kick = sparks.draw(view.camera, v, elapsedMs)
    view.draw({
        eye,
        yaw,
        pitch,
        roll,
        fovDeg: choices.fovDeg + widen + kick,
        velocity: v,
        // Too close, it would be all you see.
        ghost: ghost !== null && apart > 150 ? ghostAt : null,
    })
    const now = hand()
    const wanted = hud.update(run, {
        keys: countInMs > 0 ? keysHeld(run) : sent,
        watching: session.bot === null ? null : (watched ?? THE_BOT),
        ghost: rival?.label ?? '',
        hand: now,
        countIn: beatAt(countInMs),
        highIsFine: sparks.use() === 'dare',
    })
    if (now === 'touch' || now === 'thumb') {
        const lit = new Set<ButtonId>(run.phase === 'finished' ? ['restart'] : [])
        for (const [id, bit] of LIGHTS) {
            if ((wanted & bit) !== 0) {
                lit.add(id)
            }
        }
        touch.light(lit)
    }
    const moving = playing && countInMs === 0
    sound.update(moving ? Math.hypot(v.x, v.y, v.z) : 0, moving && mover.onRamp)
}

const LIGHTS: [ButtonId, number][] = [
    ['left', LEFT],
    ['right', RIGHT],
    ['ski', SKI],
    ['jet', JET],
]
const KEYS: Record<string, number> = {
    KeyW: FORWARD,
    ArrowUp: FORWARD,
    KeyS: BACK,
    ArrowDown: BACK,
    KeyA: LEFT,
    ArrowLeft: LEFT,
    KeyD: RIGHT,
    ArrowRight: RIGHT,
}
const keyBit = (code: string): number => {
    const skiing = session.settings.ski !== null
    if (code === 'Space') {
        return skiing ? SKI : JUMP
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
        return skiing ? JET : 0
    }
    return KEYS[code] ?? 0
}

/** Forget what is held. Not for a pause: a thumb or a key that stays down goes on holding after it. */
const letGo = (): void => {
    keys = 0
    touch.pad.release()
}

/** One of three is on the screen: the run, the pause screen over it, or the menu. */
const showStage = (stage: 'run' | 'pause' | 'menu'): void => {
    playing = stage === 'run'
    if (stage === 'menu') {
        letGo()
    }
    menu.show(stage === 'menu')
    pauseScreen.show(stage === 'pause', clockText(session.run.timeMs))
    element('hud').hidden = stage === 'menu'
}

/** The run stands still, whatever the reason. A run that is over has nothing to go back to: that is the menu. */
const pause = (): void => {
    if (!playing) {
        return
    }
    session.paused = session.run.phase !== 'finished'
    showStage(session.paused ? 'pause' : 'menu')
    // Last, and only where there is one: an iPhone has no pointer lock, nor the function that lets go of it.
    if (document.pointerLockElement) {
        document.exitPointerLock()
    }
}

/** Something other than the player stopped the play. A result on the screen may stay there. */
const interrupt = (): void => {
    if (session.run.phase !== 'finished') {
        pause()
    }
}

/** Raw counts where the browser has them; some refuse the option, so ask again without it. */
const lockPointer = async (): Promise<void> => {
    try {
        await canvas.requestPointerLock({ unadjustedMovement: true })
    } catch {
        await canvas.requestPointerLock()
    }
}

/** Never on touch: iPhones have no pointer lock. */
const captureMouse = (): void => {
    lockPointer().catch(() => {
        // No lock (an embedded page, or too soon after Esc): the mouse still steers, up to the edge of the window.
    })
}

const play = (bot: boolean): void => {
    watched = null
    session = makeSession(bot ? makeGuide : null)
    restart()
    begin()
}

const begin = (): void => {
    sound.start()
    rivals.rest()
    session.paused = false
    showStage('run')
    if (hand() === 'keys') {
        captureMouse()
    }
}

/** Back into the run that stands still, exactly where it was, after a count: at once, nobody has a hand on it yet. */
const resume = (): void => {
    const { phase, mover } = session.run
    const stands = phase === 'ready' && mover.onGround && Math.hypot(mover.velocity.x, mover.velocity.z) < 1
    countInMs = session.bot === null && !stands ? COUNT_IN_MS : 0
    begin()
}
const again = (): void => {
    letGo()
    restart()
    begin()
}
const pauseScreen = createPauseScreen(element('pause'), { resume, restart: again, leave: () => showStage('menu') })

const touch = createTouchLayer(element('pad'), (button) => {
    // The finger that was on one when the pause came lifts under the pause screen.
    if (playing && (button === 'restart' || button === 'menu')) {
        act(button)
    }
})

/** Only while the menu still shows the run that waits: another course, or a moved slider, means another run. */
const canResume = (): boolean =>
    session.paused &&
    session.run.tick > 0 &&
    session.course.spec.id === choices.course &&
    JSON.stringify(session.settings) === JSON.stringify(choices.settings) &&
    sparks.use() === choices.sparks

/** While a button setting moves, the menu steps back to show the buttons. */
let peeking = false
let peekTimer: ReturnType<typeof setTimeout> | undefined
const PEEK_MS = 900
const peek = (): void => {
    saveTouch(choices.touch)
    peeking = true
    element('menu').classList.add('peek')
    clearTimeout(peekTimer)
    peekTimer = setTimeout(() => {
        peeking = false
        element('menu').classList.remove('peek')
    }, PEEK_MS)
}

const rivals = createRivals(() => menu.refreshBoard())
/** Practice waits until the sliders rest. */
let choseTimer: ReturnType<typeof setTimeout> | undefined
const CHOSE_MS = 400

const fetchRun = async (id: PersonId): Promise<RivalRun | null> =>
    rivals.runOf(id, choices.course, structuredClone(choices.settings))
/** Whether what was pressed can still start: a run takes a moment to come, and the player goes on pressing. */
const stillWanted = (board: string): boolean =>
    board === boardKey(choices.course, choices.settings) &&
    choices.sparks === null &&
    !playing &&
    !pauseScreen.shown() &&
    !document.hidden &&
    document.querySelector('dialog[open]') === null
/** The player pressed to race somebody. Their run is played again first, which takes a moment. */
const race = async (id: PersonId): Promise<void> => {
    const board = boardKey(choices.course, choices.settings)
    const run = await fetchRun(id)
    if (run !== null && stillWanted(board)) {
        raced = { id, board, run }
        choices.showGhost = true
        play(false)
    }
}
const raceSelf = (): void => {
    raced = null
    choices.showGhost = true
    play(false)
}
const watch = async (id: PersonId): Promise<void> => {
    const board = boardKey(choices.course, choices.settings)
    const run = await fetchRun(id)
    if (run !== null && stillWanted(board)) {
        session = makeSession(() => playerOf(run))
        watched = run.label
        restart()
        begin()
    }
}

const menu = createMenu(element('menu'), choices, {
    play,
    resume,
    canResume,
    race,
    raceSelf,
    watch,
    // The times on it are of runs against the clock alone.
    hasBoard: () => choices.sparks === null,
    board: () => ({
        rows: rivals.rows(choices.course, choices.settings),
        next: rivals.next(choices.course, choices.settings),
        raced: racedNow(choices.settings)?.id ?? null,
    }),
    chose: () => {
        clearTimeout(choseTimer)
        choseTimer = setTimeout(() => {
            if (!playing && choices.sparks === null && params.get('at') === null) {
                rivals.practice(choices.course, structuredClone(choices.settings))
            }
        }, CHOSE_MS)
    },
    hand,
    touchChanged: peek,
})

document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === null) {
        pause()
    }
})
document.addEventListener('mousemove', (event) => {
    if (!playing || countInMs > 0 || session.bot !== null) {
        return
    }
    // 0.022 degrees a count is what a sensitivity of 1 has meant in these games since Quake.
    const perCount = (0.022 * choices.sensitivity * Math.PI) / 180
    yaw -= event.movementX * perCount
    pitch = clamp(pitch - event.movementY * perCount, -1.5, 1.5)
})
// Which hand is at work, seen before anything uses it. A tap also fires made-up mouse events, but as a pointer it
// always says what it is.
document.addEventListener('pointerdown', ({ pointerType }) => {
    byTouch = pointerType === 'touch' || (byTouch && pointerType !== 'mouse')
})
document.addEventListener('pointermove', ({ pointerType, movementX, movementY }) => {
    // Not while a finger plays: a mouse on the same desk gets knocked.
    if (pointerType === 'mouse' && !touch.pad.touching() && Math.abs(movementX) + Math.abs(movementY) > 0) {
        byTouch = false
        controllerUsed = false
    }
})
// The first tap, click or key anywhere is what lets the sound start.
for (const type of ['touchend', 'click', 'keydown']) {
    document.addEventListener(type, () => sound.start(), { passive: true })
}
// Safari zooms on a pinch whatever the page asks for.
for (const type of ['gesturestart', 'gesturechange']) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false })
}
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        letGo()
        interrupt()
        sound.rest()
    }
})
// The buttons move from under the thumbs.
matchMedia('(orientation: portrait)').addEventListener('change', () => {
    if (byTouch && session.bot === null) {
        interrupt()
    }
})
document.addEventListener('keydown', (event) => {
    // A key held through a pause, or through another window, only says so by repeating.
    const bit = playing || pauseScreen.shown() ? keyBit(event.code) : 0
    keys |= bit
    if (pauseScreen.shown() && event.code === 'KeyR' && !event.repeat) {
        again()
        return
    }
    if (!playing) {
        return
    }
    if (bit !== 0) {
        event.preventDefault()
        byTouch = false
        controllerUsed = false
    }
    if (event.repeat) {
        return
    }
    if (event.code === 'KeyR') {
        restart()
    }
    if (event.code === 'KeyT') {
        keys |= RESPAWN
    }
    if (event.code === 'KeyM') {
        sound.toggle()
    }
    if (event.code === 'Escape') {
        pause()
    }
})
document.addEventListener('keyup', (event) => {
    keys &= ~keyBit(event.code)
})
document.addEventListener('mousedown', (event) => {
    if (!playing) {
        return
    }
    if (event.button === 2) {
        keys |= session.settings.ski === null ? 0 : JET
    }
    if (hand() === 'keys' && session.bot === null && document.pointerLockElement === null) {
        captureMouse()
    }
})
document.addEventListener('mouseup', (event) => {
    if (event.button === 2) {
        keys &= ~JET
    }
})
document.addEventListener('contextmenu', (event) => event.preventDefault())
// Another window, or what a phone pulls down over the page: a notification, the control center. Some phones say only this.
globalThis.addEventListener('blur', () => {
    keys = 0
    interrupt()
})
globalThis.addEventListener('pagehide', interrupt)

// For pictures: ?bot=expert&at=12 plays the bot to 12 seconds and holds still.
const at = params.get('at')
if (at === null) {
    menu.show(true)
    element('hud').hidden = true
    let last = performance.now()
    const loop = (now: number): void => {
        if (playing) {
            view.keepPace(now - last)
        }
        frame(now - last)
        last = now
        document.documentElement.dataset['ready'] = '1'
        requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
} else {
    playing = true
    const target = (Number(at) * 1000) / session.wallMs
    for (let i = 0; i < target; i += 1) {
        tick(yaw)
        if (i % 2 === 0) {
            const { onRamp, velocity } = session.run.mover
            widen = mix(widen, clamp((Math.hypot(velocity.x, velocity.z) - 300) / 2000, 0, 1) * 24, 0.1)
            roll = mix(roll, onRamp ? roll : 0, 0.1)
        }
    }
    pitch = Number(params.get('pitch') ?? -0.16)
    playing = false
    for (let i = 0; i < 30; i += 1) {
        frame(16)
    }
    menu.show(false)
    document.documentElement.dataset['ready'] = '1'
}
