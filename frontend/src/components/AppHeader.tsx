import { useEffect, useRef, useState, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fullName } from '../api'
import { useI18n } from '../i18n'
import type { FamilyTree, UUID } from '../types'
import { SearchBox } from './SearchBox'
import type { AuthUser } from '../authClient'
import { AccountMenu } from './AccountMenu'
import { PencilIcon, ShareIcon, TrashIcon } from './Icons'
import { SiteHeader } from './SiteHeader'
import { TreeSwitcher } from './TreeSwitcher'

interface Props {
  treeId: UUID | null
  trees: FamilyTree[]
  onOpenTree: (id: UUID) => void
  onSelectPerson: (id: UUID) => void
  onNewTree?: () => void
  onRenameTree?: () => void
  onDeleteTree?: () => void
  onAddPerson: () => void
  user: AuthUser | null
  onLogout: () => void
  canEdit: boolean
  onShare?: () => void
  onLogin?: () => void
  searchPeople: (treeId: UUID, search: string) => Promise<import('../types').Person[]>
}

export function AppHeader({ treeId, trees, onOpenTree, onSelectPerson, onNewTree, onRenameTree, onDeleteTree, onAddPerson, user, onLogout, canEdit, onShare, onLogin, searchPeople }: Props) {
  const { t } = useI18n()
  const [search, setSearch] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const searchQuery = useQuery({
    queryKey: ['people-search', treeId, search],
    queryFn: () => searchPeople(treeId!, search),
    enabled: Boolean(treeId && search.trim()),
    staleTime: 10_000,
  })

  useEffect(() => {
    if (!menuOpen) return
    window.requestAnimationFrame(() => menuRef.current?.scrollTo({ top: 0 }))
  }, [menuOpen])

  useMobileKeyboardReset(menuRef)

  const finishMenuAction = (action: () => void) => {
    restoreMobileViewport()
    setMenuOpen(false)
    setSearch('')
    action()
  }

  return (
    <SiteHeader
      action={user ? <AccountMenu user={user} onLogout={onLogout} /> : onLogin && (
        <button type="button" className="quiet" data-tooltip={t('signIn')} onClick={onLogin}>{t('signIn')}</button>
      )}
      menuOpen={menuOpen}
      onMenuOpenChange={setMenuOpen}
      menuRef={menuRef}
      treeTools={<div
        className="tree-toolbar"
        onClickCapture={(event) => {
          const target = event.target as HTMLElement
          if (target.closest('.global-search')) return
          const focusedElement = document.activeElement
          if (focusedElement instanceof HTMLElement && focusedElement.closest('.global-search')) restoreMobileViewport()
        }}
      >
        <div className="tree-switcher">
          <TreeSwitcher trees={trees} treeId={treeId} onOpenTree={(id) => finishMenuAction(() => onOpenTree(id))}
            onNewTree={onNewTree && (() => finishMenuAction(onNewTree))} />
          <div className="tree-actions">
            {onRenameTree && <button className="quiet" data-tooltip={t('rename')} aria-label={t('rename')} onClick={() => finishMenuAction(onRenameTree)}><span className="menu-action-symbol"><PencilIcon /></span><span>{t('rename')}</span></button>}
            {onShare && <button className="quiet" data-tooltip={t('shareTree')} aria-label={t('shareTree')} onClick={() => finishMenuAction(onShare)}><span className="menu-action-symbol"><ShareIcon /></span><span>{t('shareTree')}</span></button>}
            {onDeleteTree && <button className="quiet menu-delete-tree" data-tooltip={t('deleteTree')} aria-label={t('deleteTree')} onClick={() => finishMenuAction(onDeleteTree)}><span className="menu-action-symbol"><TrashIcon /></span><span>{t('deleteTree')}</span></button>}
          </div>
        </div>
        <div className="global-search">
          <SearchBox
            value={search}
            onChange={setSearch}
            onDone={() => {
              restoreMobileViewport()
              window.requestAnimationFrame(() => menuRef.current?.scrollTo({ top: 0 }))
            }}
            placeholder={t('searchPeople')}
            label={t('searchPeopleLabel')}
          />
          {search && <div className="search-results">
            {searchQuery.data?.map((person) => <button key={person.id} onClick={() => finishMenuAction(() => onSelectPerson(person.id))}><strong>{fullName(person)}</strong><small>{person.birthDate?.slice(0, 4) ?? t('birthYearUnknown')}</small></button>)}
            {!searchQuery.isFetching && searchQuery.data?.length === 0 && <p>{t('noPeopleFound')}</p>}
          </div>}
        </div>
        {canEdit && <button className="primary add-person menu-add-person" data-tooltip={t('addPerson').replace('+ ', '')} aria-label={t('addPerson').replace('+ ', '')} onClick={() => finishMenuAction(onAddPerson)}><span>{t('addPerson')}</span></button>}
      </div>}
    />
  )
}

function useMobileKeyboardReset(menuRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    let largestHeight = viewport.height
    let previousWidth = viewport.width
    let keyboardWasOpen = false
    const handleViewportResize = () => {
      if (Math.abs(viewport.width - previousWidth) > 40) {
        largestHeight = viewport.height
        previousWidth = viewport.width
      }
      largestHeight = Math.max(largestHeight, viewport.height)
      const keyboardIsOpen = largestHeight - viewport.height > 120 || window.innerHeight - viewport.height > 120
      if (keyboardWasOpen && !keyboardIsOpen) {
        const focusedElement = document.activeElement
        if (focusedElement instanceof HTMLElement && focusedElement.closest('.global-search')) focusedElement.blur()
        restoreMobileViewport()
        window.requestAnimationFrame(() => menuRef.current?.scrollTo({ top: 0 }))
      }
      keyboardWasOpen = keyboardIsOpen
    }
    viewport.addEventListener('resize', handleViewportResize)
    return () => viewport.removeEventListener('resize', handleViewportResize)
  }, [menuRef])
}

function restoreMobileViewport() {
  if (!window.matchMedia('(max-width: 1080px), (pointer: coarse)').matches) return
  const focusedElement = document.activeElement
  if (focusedElement instanceof HTMLElement) focusedElement.blur()
  const resetScroll = () => {
    window.scrollTo(0, 0)
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }
  window.requestAnimationFrame(resetScroll)
  window.setTimeout(resetScroll, 350)
}
