import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import type { FamilyTree, UUID } from '../types'
import { ChevronIcon, PlusIcon } from './Icons'

interface Props {
  treeId: UUID | null
  trees: FamilyTree[]
  onOpenTree: (id: UUID) => void
  onNewTree?: () => void
}

export function TreeSwitcher({ treeId, trees, onOpenTree, onNewTree }: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionsId = useId()
  const currentName = trees.find((tree) => tree.id === treeId)?.name ?? t('treeName')

  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  const choose = (action: () => void) => {
    setOpen(false)
    triggerRef.current?.focus()
    action()
  }

  return <div className="tree-picker" ref={rootRef}
    onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}
    onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }}>
    <button type="button" className="tree-picker-trigger" ref={triggerRef}
      data-tooltip={currentName} aria-label={`${t('treeName')}: ${currentName}`}
      aria-controls={optionsId} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <span>{currentName}</span><ChevronIcon />
    </button>
    <ul id={optionsId} className="tree-picker-options" hidden={!open}>
      {onNewTree && <li><button type="button" className="tree-picker-create" onClick={() => choose(onNewTree)}>
        <PlusIcon />{t('newTree').replace('+ ', '')}
      </button></li>}
      {trees.map((tree) => <li key={tree.id}><button type="button"
        aria-current={tree.id === treeId ? 'true' : undefined}
        onClick={() => choose(() => onOpenTree(tree.id))}>{tree.name}</button></li>)}
    </ul>
  </div>
}
