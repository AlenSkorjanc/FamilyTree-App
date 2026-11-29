import { fullName } from '../api'
import { partnershipStatusLabel, relationshipLabel, useI18n } from '../i18n'
import type { FamilyGraph, ParentChildRelationship, Partnership, PartnershipType, Person, PersonInput, RelationshipType, UUID } from '../types'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { formatPersonDate, PersonAvatar, personGenderTone } from './PersonNode'
import { PersonForm } from './PersonForm'
import { CloseIcon, PencilIcon, TrashIcon } from './Icons'

type SheetSize = 'half' | 'full'
type SheetStyle = CSSProperties & { '--sheet-drag-offset': string }
const parentChildTypes: readonly RelationshipType[] = ['BIOLOGICAL', 'ADOPTIVE']
const partnershipTypes: readonly PartnershipType[] = ['PARTNERSHIP', 'MARRIAGE', 'OTHER']

interface Props {
  person: Person
  graph: FamilyGraph
  editing?: boolean
  readOnly?: boolean
  error?: string | null
  onClose: () => void
  onSelect: (id: UUID) => void
  onEdit: () => void
  onCancelEdit: () => void
  onSave: (input: PersonInput, photoFile?: File) => void
  onDelete: () => void
  onAddRelative: (kind: 'parent' | 'child' | 'partner') => void
  onRemoveParentChild: (relationship: ParentChildRelationship) => void
  onUpdateParentChild: (relationship: ParentChildRelationship, type: RelationshipType) => Promise<boolean>
  onRemovePartnership: (partnership: Partnership) => void
  onUpdatePartnership: (partnership: Partnership, partnershipType: PartnershipType, isCurrent: boolean) => Promise<boolean>
}

export function PersonDetails({ person, graph, editing = false, readOnly = false, error, onClose, onSelect, onEdit, onCancelEdit, onSave, onDelete, onAddRelative, onRemoveParentChild, onUpdateParentChild, onRemovePartnership, onUpdatePartnership }: Props) {
  const { t, language } = useI18n()
  const [sheetSize, setSheetSize] = useState<SheetSize>('half')
  const [dragOffset, setDragOffset] = useState(0)
  const [relationshipDraft, setRelationshipDraft] = useState<{ id: UUID; type: string; isCurrent?: boolean; failed?: boolean } | null>(null)
  const [relationshipSavePending, setRelationshipSavePending] = useState(false)
  const dragStart = useRef<{ pointerId: number; y: number } | null>(null)
  const dragged = useRef(false)
  useEffect(() => {
    setSheetSize('half')
    setDragOffset(0)
    setRelationshipDraft(null)
  }, [person.id])
  useEffect(() => {
    if (editing) setSheetSize('full')
  }, [editing])
  const byId = new Map(graph.people.map((candidate) => [candidate.id, candidate]))
  const parents = graph.parentChildRelationships.filter((relation) => relation.childId === person.id)
  const children = graph.parentChildRelationships.filter((relation) => relation.parentId === person.id)
  const partners = graph.partnerships.filter((relation) => relation.person1Id === person.id || relation.person2Id === person.id)
  const valueOrEmpty = (value: string | null) => value?.trim() ?? ''
  const dateOrEmpty = (value: string | null) => value ? formatPersonDate(value, language) : ''
  const gender = personGenderTone(person.gender)
  const genderLabel = gender === 'male' ? t('male') : gender === 'female' ? t('female') : valueOrEmpty(person.gender)
  const sheetStyle: SheetStyle = { '--sheet-drag-offset': `${dragOffset}px` }
  const startSheetDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    dragStart.current = { pointerId: event.pointerId, y: event.clientY }
    dragged.current = false
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const moveSheet = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragStart.current?.pointerId !== event.pointerId) return
    const distance = event.clientY - dragStart.current.y
    if (Math.abs(distance) > 5) dragged.current = true
    setDragOffset(distance)
  }
  const finishSheetDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragStart.current?.pointerId !== event.pointerId) return
    const distance = event.clientY - dragStart.current.y
    dragStart.current = null
    setDragOffset(0)
    if (sheetSize === 'full' && distance > 70) setSheetSize('half')
    else if (sheetSize === 'half' && distance < -70) setSheetSize('full')
    else if (sheetSize === 'half' && distance > 70) onClose()
    if (dragged.current) window.setTimeout(() => { dragged.current = false }, 0)
  }
  const cancelSheetDrag = () => {
    dragStart.current = null
    dragged.current = false
    setDragOffset(0)
  }
  const toggleSheetSize = () => {
    if (dragged.current) {
      return
    }
    setSheetSize((current) => current === 'half' ? 'full' : 'half')
  }

  const relationshipRow = <Type extends RelationshipType | PartnershipType,>(
    id: UUID, relative: Person | undefined, type: Type, status: string, options: readonly Type[],
    save: (type: Type, isCurrent?: boolean) => Promise<boolean>, remove: () => void, isCurrent?: boolean,
  ) => {
    if (!relative) return null
    const draft = !readOnly && relationshipDraft?.id === id ? relationshipDraft : null
    const saveDraft = async () => {
      if (!draft || relationshipSavePending) return
      if (draft.type === type && draft.isCurrent === isCurrent) {
        setRelationshipDraft(null)
        return
      }
      const next = options.find((option) => option === draft.type)
      if (!next) return
      setRelationshipSavePending(true)
      try {
        const saved = await save(next, draft.isCurrent)
        setRelationshipDraft((current) => current === draft ? (saved ? null : { ...draft, failed: true }) : current)
      } finally { setRelationshipSavePending(false) }
    }
    return (
      <li key={id} className={draft ? 'relationship-edit-row' : undefined}>
        <button className="relative-name" onClick={() => onSelect(relative.id)}>{fullName(relative)}</button>
        {draft ? <div className="relationship-inline-editor">
          <select aria-label={t('relationshipType')} value={draft.type} disabled={relationshipSavePending}
            onChange={(event) => setRelationshipDraft({ ...draft, type: event.target.value, failed: false })}>
            {!options.includes(type) && <option value={type} disabled>{relationshipLabel(type, t)}</option>}
            {options.map((option) => <option key={option} value={option}>{relationshipLabel(option, t)}</option>)}
          </select>
          {draft.isCurrent !== undefined && <label className="current-partner-checkbox">
            <input type="checkbox" checked={draft.isCurrent} disabled={relationshipSavePending}
              onChange={(event) => setRelationshipDraft({ ...draft, isCurrent: event.target.checked, failed: false })} />
            {t('currentPartner')}
          </label>}
          {draft.failed && error && <p className="form-error" role="alert">{error}</p>}
          <div className="relationship-editor-actions">
            <button type="button" className="quiet" disabled={relationshipSavePending} onClick={() => setRelationshipDraft(null)}>{t('cancel')}</button>
            <button type="button" className="relationship-save" disabled={relationshipSavePending} onClick={() => { void saveDraft() }}>{t('saveRelationship')}</button>
          </div>
        </div> : <>
          <small>{status}</small>
          {!readOnly && <div className="relationship-actions">
            <button className="edit-link" disabled={relationshipSavePending} onClick={() => setRelationshipDraft({ id, type, isCurrent })} aria-label={t('editRelationship')} data-tooltip={t('editRelationship')}>
              <PencilIcon />
            </button>
            <button className="remove-link" onClick={remove} aria-label={t('removeRelationship', { name: fullName(relative) })}><CloseIcon /></button>
          </div>}
        </>}
      </li>
    )
  }
  const parentChildRow = (relation: ParentChildRelationship, relativeId: UUID) => relationshipRow(
    relation.id, byId.get(relativeId), relation.relationshipType, relationshipLabel(relation.relationshipType, t).toLowerCase(),
    parentChildTypes, (type) => onUpdateParentChild(relation, type), () => onRemoveParentChild(relation),
  )
  const partnerRow = (relation: Partnership) => relationshipRow(
    relation.id, byId.get(relation.person1Id === person.id ? relation.person2Id : relation.person1Id), relation.partnershipType,
    partnershipStatusLabel(relation.partnershipType, t) + (relation.isCurrent ? ` · ${t('currentPartnerShort')}` : ''),
    partnershipTypes, (type, isCurrent) => onUpdatePartnership(relation, type, isCurrent ?? relation.isCurrent),
    () => onRemovePartnership(relation), relation.isCurrent,
  )

  return (
    <aside className="details-panel" data-sheet-size={sheetSize} data-dragging={dragStart.current !== null} style={sheetStyle}>
      <button
        type="button"
        className="sheet-handle"
        aria-label={sheetSize === 'half' ? t('expandDetails') : t('collapseDetails')}
        onClick={toggleSheetSize}
        onPointerDown={startSheetDrag}
        onPointerMove={moveSheet}
        onPointerUp={finishSheetDrag}
        onPointerCancel={cancelSheetDrag}
      />
      <header>
        <div className="details-header-title">
          <span>{editing ? t('editPerson') : t('personDetails')}</span>
          {editing && !readOnly && <button className="details-delete-button" onClick={onDelete} aria-label={t('deletePerson')} data-tooltip={t('deletePerson')}>
            <TrashIcon />
          </button>}
        </div>
        <button className="icon-button" onClick={onClose} aria-label={t('closeDetails')}><CloseIcon /></button>
      </header>
      {editing ? (
        <div className="details-scroll details-edit-scroll">
          <PersonForm person={person} error={error} autoFocusFirstField={!isMobileEditor()} onSubmit={onSave} onCancel={onCancelEdit} />
        </div>
      ) : <div className="details-scroll">
        <div className={`details-identity person-node-${gender}`}>
          <PersonAvatar person={person} />
          <div className="details-name-row">
            <h2>{fullName(person)}</h2>
            {!readOnly && <button className="details-edit-button" onClick={onEdit} aria-label={t('editPerson')}>
              <PencilIcon />
            </button>}
          </div>
        </div>
        <dl className="person-data">
          <DetailRow label={t('firstName')} value={valueOrEmpty(person.firstName)} />
          <DetailRow label={t('middleName')} value={valueOrEmpty(person.middleName)} />
          <DetailRow label={t('lastName')} value={valueOrEmpty(person.lastName)} />
          <DetailRow label={t('maidenName')} value={valueOrEmpty(person.maidenName)} />
          <DetailRow label={t('gender')} value={genderLabel} />
          <DetailRow label={t('birthDate')} value={dateOrEmpty(person.birthDate)} />
          <DetailRow label={t('birthPlace')} value={valueOrEmpty(person.birthPlace)} />
          <DetailRow label={t('deathDate')} value={dateOrEmpty(person.deathDate)} />
          <DetailRow label={t('deathPlace')} value={valueOrEmpty(person.deathPlace)} />
          <DetailRow label={t('notes')} value={valueOrEmpty(person.notes)} long />
        </dl>

        <RelativeSection title={t('parents')} addLabel={t('add')} onAdd={readOnly || parents.length >= 2 ? undefined : () => onAddRelative('parent')}>
          {parents.map((relation) => parentChildRow(relation, relation.parentId))}
        </RelativeSection>
        <RelativeSection title={t('partners')} addLabel={t('add')} onAdd={readOnly ? undefined : () => onAddRelative('partner')}>
          {partners.map(partnerRow)}
        </RelativeSection>
        <RelativeSection title={t('children')} addLabel={t('add')} onAdd={readOnly ? undefined : () => onAddRelative('child')}>
          {children.map((relation) => parentChildRow(relation, relation.childId))}
        </RelativeSection>
      </div>}
    </aside>
  )
}

function isMobileEditor() {
  return typeof window !== 'undefined' && window.matchMedia?.('(max-width: 520px), (pointer: coarse)').matches === true
}

function DetailRow({ label, value, long = false }: { label: string; value: string; long?: boolean }) {
  return <div className={long ? 'person-data-long' : undefined}><dt>{label}</dt><dd>{value}</dd></div>
}

function RelativeSection({ title, addLabel, children, onAdd }: { title: string; addLabel: string; children: ReactNode; onAdd?: () => void }) {
  return <section className="relative-section"><header><h3>{title}</h3>{onAdd && <button onClick={onAdd}>{addLabel}</button>}</header><ul>{children}</ul></section>
}
