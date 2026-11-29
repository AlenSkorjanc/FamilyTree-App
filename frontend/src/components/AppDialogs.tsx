import { type FormEvent } from 'react'
import { fullName } from '../api'
import { useI18n } from '../i18n'
import type { Person } from '../types'
import { Modal } from './Modal'

interface TreeNameDialogProps {
  mode: 'create' | 'rename' | 'start-parent-branch'
  value: string
  pending?: boolean
  error?: string | null
  onChange: (value: string) => void
  onClose: () => void
  onSubmit: () => void
  onContinueHere?: () => void
}

export function TreeNameDialog({ mode, value, pending, error, onChange, onClose, onSubmit, onContinueHere }: TreeNameDialogProps) {
  const { t } = useI18n()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (value.trim() && !pending) onSubmit()
  }
  const title = mode === 'rename' ? t('renameTree') : t('newTree').replace('+ ', '')
  return (
    <Modal title={title} onClose={onClose}>
      <form className="tree-name-form" onSubmit={submit}>
        {mode === 'start-parent-branch' && <p>{t('startParentBranchHelp')}</p>}
        <label>{t('treeName')}<input autoFocus maxLength={200} value={value} onChange={(event) => onChange(event.target.value)} /></label>
        {error && <p className="form-error">{error}</p>}
        <footer>
          <button type="button" className="quiet" onClick={onClose}>{t('cancel')}</button>
          {onContinueHere && <button type="button" className="quiet" disabled={pending} onClick={onContinueHere}>{t('addParentHere')}</button>}
          <button className="primary" disabled={!value.trim() || pending}>{mode === 'rename' ? t('saveTreeName') : t('createTree')}</button>
        </footer>
      </form>
    </Modal>
  )
}

interface DeletePersonDialogProps {
  person: Person
  onClose: () => void
  onConfirm: () => void
}

export function DeletePersonDialog({ person, onClose, onConfirm }: DeletePersonDialogProps) {
  const { t } = useI18n()
  return (
    <Modal title={t('deletePerson')} onClose={onClose}>
      <div className="confirmation-dialog">
        <p>{t('deleteConfirm', { name: fullName(person) })}</p>
        <footer>
          <button type="button" className="quiet" onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="danger-button" onClick={onConfirm}>{t('deletePerson')}</button>
        </footer>
      </div>
    </Modal>
  )
}

interface DeleteTreeDialogProps {
  treeName: string
  pending: boolean
  error?: string | null
  onClose: () => void
  onConfirm: () => void
}

export function DeleteTreeDialog({ treeName, pending, error, onClose, onConfirm }: DeleteTreeDialogProps) {
  const { t } = useI18n()
  return (
    <Modal title={t('deleteTree')} onClose={onClose}>
      <div className="confirmation-dialog">
        <p>{t('deleteTreeConfirm', { name: treeName })}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <footer>
          <button type="button" className="quiet" disabled={pending} onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="danger-button" disabled={pending} onClick={onConfirm}>{pending ? t('deletingTree') : t('deleteTree')}</button>
        </footer>
      </div>
    </Modal>
  )
}
