export const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    className = '',
): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag)
    element.textContent = text
    element.className = className
    return element
}

export const makeButton = (text: string, className: string, act: () => void): HTMLButtonElement => {
    const button = make('button', text, className)
    button.type = 'button'
    button.addEventListener('click', act)
    return button
}

/** An icon needs words too: for a screen reader, and for a mouse that rests on it. */
export const makeIconButton = (path: string, label: string, className: string, act: () => void): HTMLButtonElement => {
    const button = makeButton('', className, act)
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
    button.setAttribute('aria-label', label)
    button.title = label
    return button
}

/** One of several, of which one is chosen: a name and what it means. */
export const makeOption = (name: string, about: string, chosen: boolean, act: () => void): HTMLButtonElement => {
    const button = makeButton('', 'option', act)
    button.setAttribute('aria-pressed', String(chosen))
    button.append(make('strong', name), make('span', about))
    return button
}
