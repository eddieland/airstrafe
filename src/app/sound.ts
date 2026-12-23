import { clamp, createRandom } from '../core/math.ts'

export interface Sound {
    /** Has to be called from a tap, a click or a key: browsers stay silent until then. */
    start: () => void
    /** The page went away. The next `start` brings it back. */
    rest: () => void
    update: (speed: number, onRamp: boolean) => void
    chime: (hz: number) => void
    /** Struck steel, for a spark: short, bright, and never in the way of the next one. */
    strike: (hz: number, loud: number) => void
    toggle: () => void
}

interface Layer {
    filter: BiquadFilterNode
    gain: GainNode
}

/** The overtones of a struck bar, which are not whole multiples: that is what makes it steel. */
const PARTIALS = [
    [1, 1, 0.5],
    [2.76, 0.4, 0.22],
    [5.4, 0.18, 0.09],
] as const

const layer = (audio: AudioContext, noise: AudioBuffer, out: GainNode, type: BiquadFilterType): Layer => {
    const source = audio.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = audio.createBiquadFilter()
    filter.type = type
    const gain = audio.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(out)
    source.start()
    return { filter, gain }
}

/** Wind, the ramp under you, and a chime. All of it is one buffer of noise through filters, and a sine. */
export const createSound = (): Sound => {
    let context: AudioContext | null = null
    let wind: Layer | null = null
    let scrape: Layer | null = null
    let master: GainNode | null = null
    let muted = false

    return {
        start() {
            if (context !== null) {
                void context.resume()
                return
            }
            context = new AudioContext()
            const noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
            const data = noise.getChannelData(0)
            const random = createRandom(3)
            for (let i = 0; i < data.length; i += 1) {
                data[i] = random() * 2 - 1
            }
            master = context.createGain()
            master.gain.value = muted ? 0 : 0.5
            master.connect(context.destination)
            wind = layer(context, noise, master, 'bandpass')
            scrape = layer(context, noise, master, 'lowpass')
        },
        rest() {
            void context?.suspend()
        },
        update(speed, onRamp) {
            if (context === null || wind === null || scrape === null) {
                return
            }
            const now = context.currentTime
            const share = clamp(speed / 2200, 0, 1.4)
            wind.filter.frequency.setTargetAtTime(220 + share * 1500, now, 0.08)
            wind.gain.gain.setTargetAtTime(share * share * 0.55, now, 0.08)
            scrape.filter.frequency.setTargetAtTime(90 + share * 260, now, 0.05)
            scrape.gain.gain.setTargetAtTime(onRamp ? 0.25 + share * 0.5 : 0, now, onRamp ? 0.02 : 0.09)
        },
        chime(hz) {
            if (context === null || master === null) {
                return
            }
            const now = context.currentTime
            const tone = context.createOscillator()
            const gain = context.createGain()
            tone.frequency.value = hz
            gain.gain.setValueAtTime(0.22, now)
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6)
            tone.connect(gain).connect(master)
            tone.start(now)
            tone.stop(now + 0.6)
        },
        strike(hz, loud) {
            if (context === null || master === null) {
                return
            }
            const now = context.currentTime
            for (const [partial, share, seconds] of PARTIALS) {
                const tone = context.createOscillator()
                const gain = context.createGain()
                tone.frequency.value = hz * partial
                gain.gain.setValueAtTime(0.0001, now)
                gain.gain.exponentialRampToValueAtTime(0.26 * loud * share, now + 0.004)
                gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
                tone.connect(gain).connect(master)
                tone.start(now)
                tone.stop(now + seconds)
            }
        },
        toggle() {
            muted = !muted
            if (master !== null) {
                master.gain.value = muted ? 0 : 0.5
            }
        },
    }
}
