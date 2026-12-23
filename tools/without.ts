/**
 * What an iPhone's browser does not have. Chrome plays the phones in these tools, and has it all: a call to a missing
 * function froze every paused run on a real iPhone while the same tap went well here. Runs in the page.
 */
export const likeAnIphone = (): void => {
    for (const [owner, name] of [
        [Document.prototype, 'pointerLockElement'],
        [Document.prototype, 'exitPointerLock'],
        [Element.prototype, 'requestPointerLock'],
    ] as const) {
        Reflect.deleteProperty(owner, name)
    }
}
