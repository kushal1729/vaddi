import type { MetadataRoute } from 'next'
import { translate } from '@/i18n/all'
import { en } from '@/i18n/en'

const icon = (src: string, size: number, purpose?: 'maskable') => ({ src, sizes: `${size}x${size}`, type: 'image/png', ...(purpose && { purpose }) })

/** What a phone or computer shows when this site is installed as an app. It is read before anyone chose a language. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: en.appName,
    short_name: en.appName,
    description: en.appDescription,
    lang: 'en',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#10152e',
    background_color: '#10152e',
    icons: [icon('/icons/192.png', 192), icon('/icons/512.png', 512), icon('/icons/maskable.png', 512, 'maskable')],
    shortcuts: [{ name: en.recordPayment, url: '/?pay' }, { name: translate('en', 'collections'), url: '/collect' }],
  }
}
