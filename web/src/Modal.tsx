import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // 子组件可能在首次挂载后定位到试听控件，此前弹窗需要已经可见。
  useLayoutEffect(() => {
    const dialog = ref.current!
    const prev =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null
    dialog.showModal()
    return () => {
      dialog.close()
      if (prev?.isConnected && !document.querySelector('dialog[open], [data-modal-open="true"]')) {
        prev.focus({ preventScroll: true })
      }
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-content">
        <button className="icon-btn close" aria-label="关闭" onClick={close}>
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
