import { useTranslation } from 'react-i18next'
import { BackLink } from './BackLink'
import { DataVaultSettings } from './DataVaultSettings'
import { PinSettings } from './PinSettings'
import { StorageStatus } from './StorageStatus'
import { YourDataSection } from './YourDataSection'

export function DataPrivacyPage() {
  const { t } = useTranslation()

  return (
    <section className="space-y-5">
      <div>
        <BackLink to="/more" label={t('app.nav.more')} />
        <h1 className="text-2xl font-bold">{t('more.data')}</h1>
        <p className="mt-1 text-sm text-muted">{t('more.dataHelp')}</p>
      </div>
      <PinSettings />
      <DataVaultSettings />
      <StorageStatus />
      <YourDataSection />
    </section>
  )
}
