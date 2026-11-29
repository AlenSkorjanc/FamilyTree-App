import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

function tooltipTarget(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLElement>('[data-tooltip]') : null
}

export function InstantTooltip() {
  const tooltipRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const tooltip = tooltipRef.current
    if (!tooltip) return

    let activeTarget: HTMLElement | null = null
    const hide = () => {
      activeTarget = null
      tooltip.hidden = true
    }
    const show = (target: HTMLElement | null) => {
      const label = target?.dataset.tooltip
      if (!target || !label) { hide(); return }

      activeTarget = target
      tooltip.textContent = label
      tooltip.hidden = false
      const anchor = target.getBoundingClientRect()
      const { offsetWidth: width, offsetHeight: height } = tooltip
      const margin = 8
      const left = anchor.left + (anchor.width - width) / 2
      const top = anchor.bottom + margin + height <= document.documentElement.clientHeight
        ? anchor.bottom + margin
        : anchor.top - height - margin
      tooltip.style.left = `${Math.max(margin, Math.min(left, document.documentElement.clientWidth - width - margin))}px`
      tooltip.style.top = `${Math.max(margin, top)}px`
    }

    const enter = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') show(tooltipTarget(event.target))
    }
    const leave = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && tooltipTarget(event.target) !== tooltipTarget(event.relatedTarget)) hide()
    }
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(':focus-visible')) show(tooltipTarget(event.target))
    }
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') hide() }

    const events = new AbortController()
    const options = { capture: true, signal: events.signal }
    document.addEventListener('pointerover', enter, options)
    document.addEventListener('pointerout', leave, options)
    document.addEventListener('pointerdown', hide, options)
    document.addEventListener('focusin', focus, options)
    document.addEventListener('focusout', hide, options)
    document.addEventListener('keydown', dismiss, options)
    const reposition = () => {
      if (activeTarget?.matches(':hover, :focus-visible')) show(activeTarget)
      else hide()
    }
    document.addEventListener('scroll', reposition, options)
    window.addEventListener('resize', reposition, options)
    return () => events.abort()
  }, [])

  return createPortal(<div className="instant-tooltip" aria-hidden="true" ref={tooltipRef} hidden />, document.body)
}
