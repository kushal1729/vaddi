import { Gate } from '@/components/gate'
import { Loan } from '@/components/loan'

export default async function LoanPage({ params }: PageProps<'/loans/[id]'>) {
  return <Gate><Loan id={(await params).id} /></Gate>
}
