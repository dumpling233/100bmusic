import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search, X } from 'lucide-react'

export type SelectOption = {
  value: string
  label: string
  meta?: string
  dot?: string
  badge?: string
  disabled?: boolean
}

type MenuPos = {
  top: number
  left?: number
  right?: number
  minWidth: number
  maxWidth: number
  maxHeight: number
  side: 'bottom' | 'top'
}

// 专辑目录只检索已加载的标题和署名，不触发录音分片请求。
function matchDirectory(options: SelectOption[], text: string) {
  const words = text.normalize('NFKC').toLowerCase().trim().split(/\s+/)
  if (!words[0]) return options
  return options.filter(({ label, meta }) => {
    const entry = (label + ' ' + (meta ?? '')).normalize('NFKC').toLowerCase()
    return words.every((word) => entry.includes(word))
  })
}

export function CosmicSelect({
  ariaLabel,
  value,
  options,
  onChange,
  disabled = false,
  icon,
  triggerLabel,
  topLabel,
  variant = 'default',
  className = '',
  menuAlign = 'left',
}: {
  ariaLabel: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  disabled?: boolean
  icon?: ReactNode
  triggerLabel?: string
  topLabel?: ReactNode
  variant?: 'default' | 'compact' | 'field' | 'directory'
  className?: string
  menuAlign?: 'left' | 'right' | 'match'
}) {
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [activeIdx, setActiveIdx] = useState(-1)
  const [pos, setPos] = useState<MenuPos | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | null>(null)
  const listId = useId()
  const directory = variant === 'directory'
  const menuReady = !directory || !!pos
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const displayed = directory && open && query ? matchDirectory(options, query) : options

  const selectedIdx = options.findIndex((o) => o.value === value)
  const selected = selectedIdx >= 0 ? options[selectedIdx] : options[0]

  function searchDirectory(text: string) {
    setQuery(text)
    const results = matchDirectory(options, text)
    setActiveIdx(results === options && selectedIdx >= 0 ? selectedIdx : results.findIndex((o) => !o.disabled))
  }

  function clearTimer() {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  function closeMenu(restoreFocus = false) {
    if (!open) return
    clearTimer()
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setOpen(false)
      setClosing(false)
    } else {
      setClosing(true)
      closeTimer.current = window.setTimeout(() => {
        setOpen(false)
        setClosing(false)
        closeTimer.current = null
      }, 145)
    }
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true })
  }

  function findNextEnabled(start: number, step: 1 | -1) {
    const len = displayed.length
    if (!len) return -1
    for (let i = 0; i < len; i++) {
      const idx = (start + step * i + len) % len
      if (!displayed[idx].disabled) return idx
    }
    return -1
  }

  function openMenu(initialIdx?: number) {
    if (disabled || !options.length) return
    clearTimer()
    if (directory) setQuery('')
    setClosing(false)
    const targetIdx =
      initialIdx !== undefined
        ? initialIdx
        : selectedIdx >= 0 && !options[selectedIdx].disabled
          ? selectedIdx
          : findNextEnabled(0, 1)
    setActiveIdx(targetIdx)
    setOpen(true)
  }

  function choose(opt: SelectOption) {
    if (opt.disabled) return
    if (opt.value !== value) onChange(opt.value)
    closeMenu(true)
  }

  function computePosition() {
    const btn = triggerRef.current
    if (!btn) return
    const rect = btn.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const pad = 8
    const bottomPad = btn.closest('dialog') ? 12 : 86
    const gap = 6
    const estHeight = Math.min(280, options.length * 40 + 14)
    const spaceBelow = vh - rect.bottom - bottomPad - gap
    const spaceAbove = rect.top - pad - gap
    const flipTop = spaceBelow < Math.min(estHeight, 180) && spaceAbove > spaceBelow
    const maxHeight = Math.max(120, Math.min(288, flipTop ? spaceAbove : spaceBelow))
    const maxViewportW = Math.max(120, vw - pad * 2)
    const desiredMin =
      menuAlign === 'match'
        ? Math.max(rect.width, 148)
        : Math.max(rect.width, variant === 'directory' ? 320 : 168)
    const minWidth = Math.min(desiredMin, maxViewportW)
    const top = flipTop ? rect.top - gap : rect.bottom + gap

    if (menuAlign === 'right') {
      const right = Math.max(pad, vw - rect.right)
      const availLeft = vw - right - pad
      if (availLeft >= minWidth) {
        setPos({
          top,
          right,
          minWidth,
          maxWidth: Math.min(350, availLeft),
          maxHeight,
          side: flipTop ? 'top' : 'bottom',
        })
      } else {
        setPos({
          top,
          right: pad,
          minWidth,
          maxWidth: Math.min(350, maxViewportW),
          maxHeight,
          side: flipTop ? 'top' : 'bottom',
        })
      }
      return
    }

    const left = Math.max(pad, Math.min(rect.left, vw - minWidth - pad))
    setPos({
      top,
      left,
      minWidth,
      maxWidth: Math.min(360, vw - left - pad),
      maxHeight,
      side: flipTop ? 'top' : 'bottom',
    })
  }

  useLayoutEffect(() => {
    if (!open) return
    computePosition()
  }, [open, options.length, variant, menuAlign])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      closeMenu(false)
    }
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return
      computePosition()
    }
    const onResize = () => computePosition()
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !(directory && e.isComposing)) {
        e.preventDefault()
        e.stopPropagation()
        closeMenu(true)
      }
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  useEffect(() => {
    if (!open || closing || activeIdx < 0 || !menuReady) return
    const item = menuRef.current?.querySelector<HTMLElement>(`[data-opt-idx="${activeIdx}"]`)
    item?.scrollIntoView?.({ block: 'nearest' })
  }, [open, closing, activeIdx, query, menuReady])

  useEffect(() => () => clearTimer(), [])

  function handleTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement | HTMLInputElement>) {
    if (disabled) return
    if (directory && (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229)) return
    const typing = e.currentTarget === search.current
    if (typing && (e.key === ' ' || e.key === 'Home' || e.key === 'End')) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) openMenu(selectedIdx >= 0 ? findNextEnabled(selectedIdx + 1, 1) : findNextEnabled(0, 1))
      else setActiveIdx((cur) => findNextEnabled(cur + 1, 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) openMenu(selectedIdx >= 0 ? findNextEnabled(selectedIdx - 1, -1) : findNextEnabled(options.length - 1, -1))
      else setActiveIdx((cur) => findNextEnabled(cur - 1, -1))
    } else if (e.key === 'Home' && open) {
      e.preventDefault()
      setActiveIdx(findNextEnabled(0, 1))
    } else if (e.key === 'End' && open) {
      e.preventDefault()
      setActiveIdx(findNextEnabled(displayed.length - 1, -1))
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault()
      if (activeIdx >= 0 && displayed[activeIdx] && !displayed[activeIdx].disabled) {
        choose(displayed[activeIdx])
      }
    } else if (e.key === 'Tab' && open) {
      closeMenu(typing)
    }
  }

  function renderOption(opt: SelectOption, idx: number) {
    const isSelected = opt.value === value
    const isActive = idx === activeIdx
    return (
      <button
        key={opt.value}
        type="button"
        role="option"
        id={directory ? listId + '-' + idx : undefined}
        tabIndex={directory ? -1 : undefined}
        data-opt-idx={idx}
        aria-selected={isSelected}
        disabled={opt.disabled}
        className={
          'ui-select-option' +
          (isSelected ? ' is-selected' : '') +
          (isActive ? ' is-active' : '')
        }
        onMouseEnter={() => {
          if (!opt.disabled) setActiveIdx(idx)
        }}
        onClick={() => choose(opt)}
      >
        {opt.dot && (
          <i className="ui-select-dot" style={{ '--dot': opt.dot } as CSSProperties} />
        )}
        <span className="ui-select-opt-label">{opt.label}</span>
        {opt.meta && <span className="ui-select-opt-meta">{opt.meta}</span>}
        {opt.badge && (
          <span
            className={
              'ui-select-opt-badge' +
              (opt.badge === '已集齐' ? ' is-complete' : ' is-reward')
            }
          >
            {opt.badge}
          </span>
        )}
        {isSelected && <Check className="ui-select-check" size={15} />}
      </button>
    )
  }

  const portalHost =
    typeof document !== 'undefined'
      ? (triggerRef.current?.closest('dialog') ?? document.body)
      : null

  return (
    <div
      className={
        'ui-select ui-select--' +
        variant +
        (open && !closing ? ' is-open' : '') +
        (disabled ? ' is-disabled' : '') +
        (className ? ' ' + className : '')
      }
    >
      {/* 保留同步的不可见原生 select 以兼容表单语义及既有自动化测试选择器，视觉与交互完全由自定义暗夜星穹弹层接管 */}
      <select
        className="ui-select-sr"
        aria-hidden="true"
        tabIndex={-1}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
            {opt.meta ? ' · ' + opt.meta : ''}
            {opt.badge ? ' ' + opt.badge : ''}
          </option>
        ))}
      </select>

      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open && !closing}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        className="ui-select-trigger"
        onClick={() => (open && !closing ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        {variant === 'field' && topLabel ? (
          <span className="ui-select-field-body">
            <span className="ui-select-top-label">{topLabel}</span>
            <span className="ui-select-value-row">
              {selected?.dot && (
                <i className="ui-select-dot" style={{ '--dot': selected.dot } as CSSProperties} />
              )}
              <span className="ui-select-text">{triggerLabel ?? selected?.label ?? ''}</span>
            </span>
          </span>
        ) : (
          <>
            {icon && <span className="ui-select-icon">{icon}</span>}
            {!triggerLabel && selected?.dot && (
              <i className="ui-select-dot" style={{ '--dot': selected.dot } as CSSProperties} />
            )}
            <span className="ui-select-text">{triggerLabel ?? selected?.label ?? ''}</span>
          </>
        )}
        <ChevronDown className="ui-select-chevron" size={variant === 'compact' ? 15 : 16} />
      </button>

      {open &&
        portalHost &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            id={directory ? undefined : listId}
            role={directory ? undefined : 'listbox'}
            aria-label={directory ? undefined : ariaLabel}
            className={'ui-select-menu' + (directory ? ' album-menu' : '') + (closing ? ' is-closing' : '')}
            data-side={pos.side}
            style={
              {
                top: pos.top + 'px',
                ...(pos.left !== undefined ? { left: pos.left + 'px' } : {}),
                ...(pos.right !== undefined ? { right: pos.right + 'px' } : {}),
                minWidth: pos.minWidth + 'px',
                maxWidth: pos.maxWidth + 'px',
                maxHeight: pos.maxHeight + 'px',
              } as CSSProperties
            }
          >
            {directory && (
              <div className="album-search">
                <Search size={16} aria-hidden="true" />
                <input
                  ref={search}
                  type="search"
                  role="combobox"
                  aria-label="搜索专辑或歌手"
                  aria-expanded={!closing}
                  aria-controls={listId}
                  aria-activedescendant={displayed[activeIdx] ? listId + '-' + activeIdx : undefined}
                  placeholder="搜索专辑或歌手"
                  autoFocus={window.matchMedia?.('(pointer: fine)').matches !== false}
                  value={query}
                  onChange={(e) => searchDirectory(e.target.value)}
                  onKeyDown={handleTriggerKeyDown}
                />
                {query && (
                  <button
                    type="button"
                    aria-label="清空专辑搜索"
                    onClick={() => {
                      searchDirectory('')
                      search.current?.focus({ preventScroll: true })
                    }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            )}
            {directory ? (
              <div id={listId} role="listbox" aria-label={ariaLabel}>
                {displayed.map(renderOption)}
              </div>
            ) : options.map(renderOption)}
            {directory && !displayed.length && <p role="status">没有匹配的专辑，试试其他关键词</p>}
          </div>,
          portalHost,
        )}
    </div>
  )
}
