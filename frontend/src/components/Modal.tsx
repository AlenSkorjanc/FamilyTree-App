import type { ReactNode } from 'react'
import { useI18n } from '../i18n'
import { CloseIcon } from './Icons'

interface Props { title: string; children: ReactNode; onClose: () => void; wide?: boolean; inert?: boolean }

export function Modal({ title, children, onClose, wide, inert }: Props) {
  const { t } = useI18n()
  return (
    <div className="modal-backdrop" inert={inert} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label={t('close')}><CloseIcon /></button></header>
        {children}
      </section>
    </div>
  )
}
