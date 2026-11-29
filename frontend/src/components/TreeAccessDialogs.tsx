import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../api'
import { ApiRequestError } from '../authClient'
import { useI18n } from '../i18n'
import type { FamilyTree, TreeMemberInput, TreePermission, TreePublicLink, TreeSharing, UUID } from '../types'
import { Modal } from './Modal'
import { useToast } from './Toast'
import { CopyIcon, PlusIcon, TrashIcon } from './Icons'

export function GuestTreeClaimDialog({ trees, onClose, onClaim }: {
  trees: FamilyTree[]
  onClose: () => void
  onClaim: (treeIds: UUID[]) => Promise<void>
}) {
  const { t } = useI18n()
  const [selected, setSelected] = useState<Set<UUID>>(() => new Set(trees.map((tree) => tree.id)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setError(null)
    try { await onClaim([...selected]) } catch (caught) { setError(caught instanceof ApiRequestError && caught.code === 'SHARING_LINKS_CHANGED' ? t('sharingLinksChanged') : caught instanceof Error ? caught.message : t('unexpectedError')); setBusy(false) }
  }
  return <Modal title={t('claimGuestTrees')} onClose={onClose}>
    <form className="tree-access-form" onSubmit={submit}>
      <p>{t('claimGuestTreesHelp')}</p>
      <div className="claim-tree-list">{trees.map((tree) => <label key={tree.id}>
        <input type="checkbox" checked={selected.has(tree.id)} onChange={(event) => setSelected((current) => {
          const next = new Set(current)
          if (event.target.checked) next.add(tree.id); else next.delete(tree.id)
          return next
        })} />
        <span><strong>{tree.name}</strong><small>{new Date(tree.updatedAt).toLocaleDateString()}</small></span>
      </label>)}</div>
      {error && <p className="form-error">{error}</p>}
      <footer><button type="button" className="quiet" onClick={onClose}>{t('notNow')}</button><button className="primary" disabled={busy || selected.size === 0}>{busy ? t('saving') : t('connectToProfile')}</button></footer>
    </form>
  </Modal>
}

export function TreeSharingDialog({ tree, onClose }: { tree: FamilyTree; onClose: () => void }) {
  const { t } = useI18n()
  const showToast = useToast()
  const [settings, setSettings] = useState<TreeSharing | null>(null)
  const [links, setLinks] = useState<TreePublicLink[]>([])
  const [linkToDelete, setLinkToDelete] = useState<TreePublicLink | null>(null)
  const [members, setMembers] = useState<Array<TreeMemberInput & { displayName?: string | null }>>([])
  const [newEmail, setNewEmail] = useState('')
  const [newPermission, setNewPermission] = useState<TreePermission>('VIEW')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const applySettings = (value: TreeSharing) => {
    setSettings(value)
    setLinks(value.publicLinks)
    setMembers(value.members.map((member) => ({ email: member.email, permission: member.permission, displayName: member.displayName })))
  }

  useEffect(() => {
    void api.getSharing(tree.id).then(applySettings)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : t('unexpectedError')))
  }, [t, tree.id])

  const hasUnsavedChanges = settings !== null && (
    Boolean(newEmail.trim()) ||
    links.length !== settings.publicLinks.length ||
    links.some(({ id, enabled, permission }, index) => {
      const original = settings.publicLinks[index]
      return original.id !== id || original.enabled !== enabled || original.permission !== permission
    }) ||
    members.length !== settings.members.length ||
    members.some(({ email, permission }, index) => {
      const original = settings.members[index]
      return original.email !== email || original.permission !== permission
    })
  )

  useEffect(() => {
    if (!hasUnsavedChanges) return
    return showToast(t('unsavedSharingChanges'), { tone: 'info', persistent: true })
  }, [hasUnsavedChanges, showToast, t])

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      showToast(t('linkCopied'))
    } catch {
      showToast(t('copyLinkFailed'), { tone: 'error' })
    }
  }

  const addMember = () => {
    const email = newEmail.trim()
    if (!email) return
    setMembers((current) => {
      const existing = current.findIndex((member) => member.email.toLowerCase() === email.toLowerCase())
      if (existing < 0) return [...current, { email, permission: newPermission }]
      return current.map((member, index) => index === existing ? { ...member, permission: newPermission } : member)
    })
    setNewEmail('')
    setNewPermission('VIEW')
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!settings || busy || !hasUnsavedChanges) return
    setBusy(true); setError(null)
    const pendingEmail = newEmail.trim()
    const submittedMembers = pendingEmail
      ? [...members.filter((member) => member.email.toLowerCase() !== pendingEmail.toLowerCase()), { email: pendingEmail, permission: newPermission }]
      : members
    try {
      const value = await api.updateSharing(tree.id, links.map(({ id, permission, enabled }) => ({ id, permission, enabled })), settings.publicLinks, submittedMembers.map(({ email, permission }) => ({ email, permission })))
      applySettings(value); setNewEmail(''); setNewPermission('VIEW'); showToast(t('sharingSaved')); setBusy(false)
    } catch (caught) { setError(caught instanceof ApiRequestError && caught.code === 'SHARING_LINKS_CHANGED' ? t('sharingLinksChanged') : caught instanceof Error ? caught.message : t('unexpectedError')); setBusy(false) }
  }
  const addPublicLink = async () => {
    if (!settings || busy) return
    setBusy(true); setError(null)
    try {
      const link = await api.createPublicLink(tree.id)
      setSettings((current) => current && { ...current, publicLinks: [...current.publicLinks, link] })
      setLinks((current) => [...current, link])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('unexpectedError'))
    } finally { setBusy(false) }
  }
  return <>
  <Modal title={t('shareTree')} onClose={onClose} wide inert={Boolean(linkToDelete)}>
    <form className="tree-access-form" onSubmit={save}>
      <p>{t('shareTreeHelp')}</p>
      <section className="sharing-section">
        <header><div><strong>{t('publicTree')}</strong><small>{t('publicTreeHelp')}</small></div></header>
        {links.map((link, index) => {
          const url = `${window.location.origin}/shared/${link.id}`
          const number = String(index + 1)
          return <div className="sharing-link-row" key={link.id}>
            <div className="public-link-header">
              <label htmlFor={`share-url-${link.id}`}>{t('numberedPublicLink', { number })}</label>
              <div className="public-link-actions">
                <label className="public-link-toggle" data-tooltip={t(link.enabled ? 'publicLinkActive' : 'publicLinkInactive')}>
                  <input type="checkbox" aria-label={t('publicLinkActive')} checked={link.enabled} disabled={busy} onChange={(event) => {
                    const enabled = event.target.checked
                    setLinks((current) => current.map((item) => item.id === link.id ? { ...item, enabled } : item))
                  }} />
                  <span className="public-link-switch" aria-hidden="true" />
                </label>
                <button type="button" className="icon-button public-link-delete" disabled={busy}
                  aria-label={`${t('deletePublicLink')} ${number}`} data-tooltip={t('deletePublicLink')}
                  onClick={() => setLinkToDelete(link)}><TrashIcon /></button>
              </div>
            </div>
            <div className="public-link">
              <div className="public-link-url" data-inactive={!link.enabled}>
                <input id={`share-url-${link.id}`} readOnly value={url} data-tooltip={url} />
                <button type="button" className="icon-button" aria-label={t('copyLink')} data-tooltip={t('copyLink')}
                  onClick={() => { void copyLink(url) }}><CopyIcon /></button>
              </div>
              <select aria-label={t('linkPermission')} value={link.permission} disabled={busy} onChange={(event) => {
                const permission = event.target.value as TreePermission
                setLinks((current) => current.map((item) => item.id === link.id ? { ...item, permission } : item))
              }}><option value="VIEW">{t('viewPermission')}</option><option value="EDIT">{t('editPermission')}</option></select>
            </div>
          </div>
        })}
        {links.length > 0 && <small className="sharing-hint">{t('existingLinkPermissionHelp')}</small>}
        <button type="button" className="quiet add-public-link" disabled={busy || !settings} onClick={() => { void addPublicLink() }}><PlusIcon />{t('addPublicLink')}</button>
      </section>
      <section className="sharing-section">
        <header><div><strong>{t('allowedUsers')}</strong><small>{t('allowedUsersHelp')}</small></div></header>
        <div className="add-shared-user"><input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} placeholder={t('allowedUsersPlaceholder')} /><select aria-label={t('userPermission')} value={newPermission} onChange={(event) => setNewPermission(event.target.value as TreePermission)}><option value="VIEW">{t('viewPermission')}</option><option value="EDIT">{t('editPermission')}</option></select><button type="button" className="quiet" disabled={!newEmail.trim()} onClick={addMember}><PlusIcon />{t('addUser')}</button></div>
        {members.length > 0 && <div className="shared-user-list">{members.map((member) => <div className="shared-user-row" key={member.email.toLowerCase()}><span><strong>{member.displayName || member.email}</strong>{member.displayName && <small>{member.email}</small>}</span><select aria-label={`${t('userPermission')}: ${member.email}`} value={member.permission} onChange={(event) => setMembers((current) => current.map((candidate) => candidate.email === member.email ? { ...candidate, permission: event.target.value as TreePermission } : candidate))}><option value="VIEW">{t('viewPermission')}</option><option value="EDIT">{t('editPermission')}</option></select><button type="button" className="icon-button" onClick={() => setMembers((current) => current.filter((candidate) => candidate.email !== member.email))} aria-label={`${t('removeUser')}: ${member.email}`}><TrashIcon /></button></div>)}</div>}
      </section>
      {error && <p className="form-error">{error}</p>}
      <footer><button type="button" className="quiet" onClick={onClose}>{t('close')}</button><button className="primary" disabled={busy || !hasUnsavedChanges}>{busy ? t('saving') : t('saveSharing')}</button></footer>
    </form>
  </Modal>
  {linkToDelete && <Modal title={t('deletePublicLink')} onClose={() => setLinkToDelete(null)}>
    <div className="confirmation-dialog">
      <p>{t('deletePublicLinkConfirm')}</p>
      <footer>
        <button type="button" className="quiet" autoFocus onClick={() => setLinkToDelete(null)}>{t('cancel')}</button>
        <button type="button" className="danger-button" onClick={() => {
          setLinks((current) => current.filter((link) => link.id !== linkToDelete.id))
          setLinkToDelete(null)
        }}>{t('deletePublicLink')}</button>
      </footer>
    </div>
  </Modal>}
  </>
}
