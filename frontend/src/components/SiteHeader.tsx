import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { navigate } from '../auth'
import { useI18n } from '../i18n'
import { AppLogo } from './AppLogo'

interface Props {
  treeName?: string
  action?: ReactNode
  treeTools?: ReactNode
  menuOpen?: boolean
  onMenuOpenChange?: (open: boolean) => void
  menuRef?: RefObject<HTMLDivElement | null>
  children?: ReactNode
}

const siteLinks = [
  { path: '/about', label: 'about' },
  { path: '/donations', label: 'donations' },
  { path: '/contact', label: 'contact' },
] as const

export function SiteHeader({ treeName, action, treeTools, menuOpen, onMenuOpenChange, menuRef, children }: Props) {
  const { language, setLanguage, t } = useI18n()
  const [localMenuOpen, setLocalMenuOpen] = useState(false)
  const localMenuRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const panelRef = menuRef ?? localMenuRef
  const open = menuOpen ?? localMenuOpen
  const setOpen = onMenuOpenChange ?? setLocalMenuOpen
  const menuLabel = t(open ? 'closeMenu' : 'openMenu')

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      menuButtonRef.current?.focus()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open, setOpen])

  return (
    <header className="topbar">
      <div className={treeName ? 'header-brand with-tree-name' : 'header-brand'} data-tooltip={treeName ? `${t('appName')} — ${treeName}` : t('appName')}>
        <button type="button" className="app-home-link header-home-link" onClick={() => navigate('/')} data-tooltip={t('home')} aria-label={t('home')}>
          <AppLogo className="header-logo" />
          <span className="header-app-name">{t('appName')}</span>
        </button>
        {treeName && <>
          <span className="header-title-separator" aria-hidden="true">|</span>
          <span className="header-tree-name">{treeName}</span>
        </>}
      </div>
      {children}
      {open && <button type="button" tabIndex={-1} className="menu-backdrop" aria-label={t('closeMenu')} onClick={() => setOpen(false)} />}
      <div id="main-menu" ref={panelRef} className={`topbar-menu ${treeTools ? 'has-tree-tools' : ''} ${open ? 'open' : ''}`}>
        {treeTools}
        <div className="site-menu-options">
          <nav aria-label={t('menu')}>
            {siteLinks.map(({ path, label }) => <a key={path} href={path}
              aria-current={window.location.pathname === path ? 'page' : undefined}
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                setOpen(false)
                if (window.location.pathname !== path) navigate(path)
              }}>{t(label)}</a>)}
          </nav>
          <label className="language-select">
            <span>{t('language')}</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value === 'sl' ? 'sl' : 'en')}>
              <option value="en">{t('english')}</option>
              <option value="sl">{t('slovenian')}</option>
            </select>
          </label>
        </div>
      </div>
      <div className="topbar-controls">
        {action}
        <button type="button" className="mobile-menu-toggle" ref={menuButtonRef} aria-expanded={open} aria-controls="main-menu"
          aria-label={menuLabel} data-tooltip={menuLabel} onClick={(event) => {
            setOpen(!open)
            if (!open && event.detail === 0) window.requestAnimationFrame(() => panelRef.current?.querySelector<HTMLAnchorElement>('nav a')?.focus())
          }}><span /><span /><span /></button>
      </div>
    </header>
  )
}
