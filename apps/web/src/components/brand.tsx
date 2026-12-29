import { useI18n } from '@/i18n'

/** The interlaced rosette engraved on banknotes and stamp paper: one wave around a circle, repeated with a turn. */
function rosette(radius: number, depth: number, waves: number, copies: number) {
  return Array.from({ length: copies }, (_, copy) => {
    const turn = (copy / copies) * 2 * Math.PI
    const points = Array.from({ length: 721 }, (_, i) => {
      const angle = (i / 720) * 2 * Math.PI
      const r = radius + depth * Math.sin(waves * angle + turn)
      return `${(50 + r * Math.cos(angle)).toFixed(2)} ${(50 + r * Math.sin(angle)).toFixed(2)}`
    })
    return `M${points.join('L')}Z`
  }).join('')
}
const engraving = rosette(38, 10, 12, 10) + rosette(21, 7, 9, 8) + rosette(8, 4, 6, 6)
const mark = rosette(33, 13, 8, 3)

export function Engraving({ className }: { className: string }) {
  return <svg aria-hidden viewBox="0 0 100 100" className={`pointer-events-none mask-l-from-40% mask-l-to-95% ${className}`} fill="none" stroke="currentColor" strokeWidth="0.14"><path d={engraving} /></svg>
}

export function Brand({ className = '' }: { className?: string }) {
  const { t } = useI18n()
  return (
    <span className={`inline-flex items-center gap-2.5 text-2xl leading-none font-bold tracking-tight ${className}`}>
      <span className="grid size-9 place-items-center rounded-control bg-vault text-gold">
        <svg aria-hidden viewBox="0 0 100 100" className="size-7" fill="none" stroke="currentColor" strokeWidth="4.5"><path d={mark} /></svg>
      </span>
      <span translate="no" className="optical" style={{ fontStretch: '112%' }}>{t('appName')}</span>
    </span>
  )
}
