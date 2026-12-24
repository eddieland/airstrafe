import type { Page } from 'playwright'

/**
 * Finishes runs for a test, in the player's place: from here on the page's own bot steers and holds the keys, and the
 * game takes it for the player. Nobody can do that with made-up touches on a machine that draws a few frames a second.
 */
export const finishAs = async (page: Page, skill: 'beginner' | 'regular' | 'expert' = 'expert', seed = 3): Promise<void> => {
    await page.route('**/src/app/main.ts*', async (route) => {
        const response = await route.fetch()
        const text = await response.text()
        const asked = 'session.bot?.(run) ?? {'
        if (!text.includes(asked)) {
            throw new Error('main.ts reads the hands in another way now: tools/pilot.ts has to follow')
        }
        const body = `${text.replace(asked, 'session.bot?.(run) ?? pilot(run) ?? {')}
let pilotBot = null
function pilot(run) {
    if (pilotBot === null || run.tick === 0) {
        pilotBot = makeBot(session.settings, '${skill}', ${seed})
    }
    return pilotBot(run)
}`
        await route.fulfill({ response, body })
    })
}
