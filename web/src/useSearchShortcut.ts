import { useEffect, type RefObject } from 'react'

export function useSearchShortcut(ref: RefObject<HTMLInputElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key !== '/' ||
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open], [data-modal-open="true"]')
      ) {
        return
      }
      if (
        e.target instanceof HTMLElement &&
        (e.target.closest('input, textarea, select') || e.target.isContentEditable)
      ) {
        return
      }
      const input = ref.current
      if (!input || input.closest('[hidden]')) return
      e.preventDefault()
      input.focus()
      input.select()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [ref, enabled])
}
