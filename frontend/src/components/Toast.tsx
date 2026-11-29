import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n'
import { CloseIcon } from './Icons'

type ToastOptions = { tone?: 'success' | 'info' | 'error'; persistent?: boolean }
type Toast = { id: number; message: string; tone: NonNullable<ToastOptions['tone']> }
type ShowToast = (message: string, options?: ToastOptions) => () => void

const ToastContext = createContext<ShowToast | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)
  const timeouts = useRef(new Map<number, number>())

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timeouts.current.get(id))
    timeouts.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const show = useCallback<ShowToast>((message, { tone = 'success', persistent = false } = {}) => {
    const id = ++nextId.current
    setToasts((current) => [...current, { id, message, tone }])
    if (!persistent) timeouts.current.set(id, window.setTimeout(() => dismiss(id), 5000))
    return () => dismiss(id)
  }, [dismiss])

  useEffect(() => {
    const pending = timeouts.current
    return () => {
      pending.forEach((timeout) => window.clearTimeout(timeout))
      pending.clear()
    }
  }, [])

  return <ToastContext.Provider value={show}>
    {children}
    <div className="toast-stack">
      {toasts.map(({ id, message, tone }) => <div className={`app-toast app-toast-${tone}`} key={id}>
        <span role={tone === 'error' ? 'alert' : 'status'}>{message}</span>
        <button type="button" className="icon-button" aria-label={t('close')} data-tooltip={t('close')} onClick={() => dismiss(id)}><CloseIcon /></button>
      </div>)}
    </div>
  </ToastContext.Provider>
}

export function useToast() {
  const show = useContext(ToastContext)
  if (!show) throw new Error('ToastProvider is missing')
  return show
}
