import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import './styles.css'
import { api, ApiError } from './lib/api'
import { AppProvider, Toasts, type Boot } from './lib/app'
import type { Me } from '../shared/types'
import { ErrorCard, Skel } from './ui/kit'
import { Login, NewPassword, Setup } from './pages/Auth'
import { Shell } from './Shell'
import { setSite } from './lib/site'

const Home = lazy(() => import('./pages/Home')), Leads = lazy(() => import('./pages/Leads')), LeadPage = lazy(() => import('./pages/LeadPage')), ImportLeads = lazy(() => import('./pages/ImportLeads')), FollowUps = lazy(() => import('./pages/FollowUps')), Vendors = lazy(() => import('./pages/Vendors')), ImportOffers = lazy(() => import('./pages/ImportOffers'))
const Itineraries = lazy(() => import('./pages/Itineraries')), Editor = lazy(() => import('./pages/Editor')), Bookings = lazy(() => import('./pages/Bookings')), BookingPage = lazy(() => import('./pages/BookingPage'))
const Campaigns = lazy(() => import('./pages/Campaigns')), Admin = lazy(() => import('./pages/Admin')), Trip = lazy(() => import('./pages/Trip')), Combine = lazy(() => import('./pages/Combine'))
const Invoices = lazy(() => import('./pages/Invoices')), InvoiceView = lazy(() => import('./pages/InvoiceView')), Feedback = lazy(() => import('./pages/Feedback')), FeedbackPage = lazy(() => import('./pages/FeedbackForm'))

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 10000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } })
const Wait = () => <div className="p-6 max-w-5xl mx-auto"><Skel /></div>

function Staff() {
  const client = useQueryClient()
  const s = useQuery({ queryKey: ['session'], queryFn: () => api.get<{ me: Me | null; setup?: boolean; code?: boolean }>('/session') })
  const ready = !!s.data?.me && !s.data.me.must_change
  const b = useQuery({ queryKey: ['boot'], queryFn: async () => { const d = await api.get<Boot>('/boot'); setSite(d.site); return d }, enabled: ready, staleTime: 60000 })
  useEffect(() => { const f = () => { client.setQueryData(['session'], { me: null }) }; window.addEventListener('signed-out', f); return () => window.removeEventListener('signed-out', f) }, [client])
  if (s.isPending) return <Wait />
  if (s.isError) return <ErrorCard e={s.error} retry={() => s.refetch()} />
  if (!s.data.me) return s.data.setup ? <Setup code={!!s.data.code} /> : <Login />
  if (s.data.me.must_change) return <NewPassword />
  if (b.isError) return <ErrorCard e={b.error} retry={() => b.refetch()} />
  if (!b.data) return <Wait />
  return (
    <AppProvider boot={b.data}>
      <Shell>
        <Suspense fallback={<Wait />}>
          <Routes>
            <Route path="/" element={<Home />} /><Route path="/leads" element={<Leads />} /><Route path="/leads/import" element={<ImportLeads />} /><Route path="/leads/:id" element={<LeadPage />} /><Route path="/followups" element={<FollowUps />} />
            <Route path="/vendors" element={<Vendors />} /><Route path="/vendors/import" element={<ImportOffers />} /><Route path="/itineraries" element={<Itineraries />} /><Route path="/itineraries/combine" element={<Combine />} /><Route path="/itineraries/:id" element={<Editor />} /><Route path="/bookings" element={<Bookings />} /><Route path="/bookings/:id" element={<BookingPage />} />
            <Route path="/invoices" element={<Invoices />} /><Route path="/feedback" element={<Feedback />} /><Route path="/campaigns" element={<Campaigns />} /><Route path="/admin/:tab?" element={<Admin />} /><Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Shell>
    </AppProvider>
  )
}
function Scroll() { const { pathname } = useLocation(); useEffect(() => { window.scrollTo(0, 0) }, [pathname]); return null }

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={qc}><BrowserRouter><Scroll />
    <Routes><Route path="/t/:token" element={<Suspense fallback={<Wait />}><Trip /></Suspense>} /><Route path="/i/:token" element={<Suspense fallback={<Wait />}><InvoiceView /></Suspense>} /><Route path="/f/:token" element={<Suspense fallback={<Wait />}><FeedbackPage /></Suspense>} /><Route path="*" element={<Staff />} /></Routes>
    <Toasts /></BrowserRouter></QueryClientProvider></StrictMode>,
)
