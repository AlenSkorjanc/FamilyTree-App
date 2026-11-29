import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { navigate, useAuth } from '../auth'
import { useI18n } from '../i18n'
import { AccountMenu } from './AccountMenu'
import { SiteHeader } from './SiteHeader'

export function InformationPage({ page }: { page: 'about' | 'donations' | 'contact' }) {
  const { t } = useI18n()
  const { user, logout } = useAuth()
  const queryClient = useQueryClient()
  const title = t(page)
  const appName = t('appName')
  useEffect(() => {
    document.title = `${title} | ${appName}`
  }, [title, appName])
  useEffect(() => { window.scrollTo(0, 0) }, [page])

  return <div className="information-page">
    <SiteHeader action={user
      ? <AccountMenu user={user} onLogout={() => { void logout().finally(() => { queryClient.clear(); navigate('/login', true) }) }} />
      : <button type="button" className="quiet" onClick={() => navigate('/login')}>{t('signIn')}</button>} />
    <main className="profile-card information-card">
      <h1>{title}</h1>
      {page === 'about' ? <>
        <section><h2>{t('aboutCreator')}</h2><p>{t('aboutCreatorPending')}</p></section>
        <section><h2>{t('aboutOrigin')}</h2><p>{t('aboutOriginPending')}</p></section>
      </> : <p>{t(page === 'donations' ? 'donationsPending' : 'contactPending')}</p>}
    </main>
  </div>
}
