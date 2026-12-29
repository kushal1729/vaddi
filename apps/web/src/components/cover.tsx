import Link from 'next/link'
import type { ReactNode } from 'react'

/** The page frame: the red cloth cover with its line of thread. */
export function Cover({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <>
      <header className="bg-cover text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="text-3xl font-bold tracking-tight">Vaddi</Link>
          {action}
        </div>
        <div aria-hidden className="border-t-2 border-dashed border-thread bg-cover-deep pb-2" />
      </header>
      <main className="mx-auto grid max-w-4xl gap-8 px-4 py-8 sm:px-6">{children}</main>
    </>
  )
}
