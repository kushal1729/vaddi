import { BookProvider } from '@/components/book-provider'
import { Gate } from '@/components/gate'

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <Gate><BookProvider>{children}</BookProvider></Gate>
}
