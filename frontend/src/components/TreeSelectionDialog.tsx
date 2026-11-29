import { useState } from 'react'
import { useI18n } from '../i18n'
import { Modal } from './Modal'

interface Props {
  action: 'remove' | 'new-tree'
  count: number
  pending: boolean
  error: string | null
  onClose: () => void
  onConfirm: (name: string, removeFromSource: boolean) => void
}

export function TreeSelectionDialog({ action, count, pending, error, onClose, onConfirm }: Props) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [removeFromSource, setRemoveFromSource] = useState(false)
  const creatingTree = action === 'new-tree'
  return <Modal title={t(creatingTree ? 'selectionNewTree' : 'removeSelectedPeople')} onClose={onClose}>
    <form className="tree-name-form" onSubmit={(event) => {
      event.preventDefault()
      if (!pending && count && (!creatingTree || name.trim())) onConfirm(name.trim(), removeFromSource)
    }}>
      <p>{t(creatingTree ? 'selectionNewTreeHelp' : 'removeSelectedPeopleConfirm', { count: String(count) })}</p>
      {creatingTree && <>
        <label>{t('treeName')}<input value={name} maxLength={200} required disabled={pending} onChange={(event) => setName(event.target.value)} /></label>
        <label className="selection-remove-toggle">
          <input type="checkbox" checked={removeFromSource} disabled={pending} onChange={(event) => setRemoveFromSource(event.target.checked)} />
          {t('removeFromCurrentTree')}
        </label>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer>
        <button type="button" className="quiet" disabled={pending} onClick={onClose}>{t('cancel')}</button>
        <button className={creatingTree ? 'primary' : 'danger-button'} disabled={pending || !count || (creatingTree && !name.trim())}>
          {t(creatingTree ? 'createTree' : 'removeSelectedPeople')}
        </button>
      </footer>
    </form>
  </Modal>
}
