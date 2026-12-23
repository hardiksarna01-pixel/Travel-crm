import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { Art, Btn, In } from '../ui/kit'

function Frame({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh grid lg:grid-cols-[minmax(420px,5fr)_7fr] max-lg:grid-rows-[200px_1fr]">
      <div className="relative overflow-hidden lg:order-2"><Art k="voyage" className="absolute inset-0 w-full h-full" /></div>
      <div className="flex items-start lg:items-center justify-center p-6 lg:p-12 bg-card">
        <div className="w-full max-w-sm"><div className="flex items-center gap-2.5 mb-8"><img src="/icon.svg" alt="" className="w-10 h-10" /><span className="head text-[20px]">TravDeals CRM</span></div><h1 className="text-[30px]">{title}</h1><p className="text-ink2 mt-1 mb-6 text-pretty">{sub}</p>{children}</div>
      </div>
    </div>
  )
}
function useSubmit(run: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), qc = useQueryClient()
  return { busy, err, go: async (e: { preventDefault(): void }) => { e.preventDefault(); setBusy(true); setErr(''); try { await run(); await qc.invalidateQueries({ queryKey: ['session'] }) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) } } }
}
const Err = ({ t }: { t: string }) => t ? <p role="alert" className="text-chili bg-chili-t rounded-lg px-3 py-2">{t}</p> : null

export function Login() {
  const [f, set] = useState({ email: '', password: '' }), s = useSubmit(() => api.post('/login', f))
  return <Frame title="Welcome back" sub="Sign in to see today’s leads and follow-ups."><form className="grid gap-4" onSubmit={s.go}><In label="Email" type="email" autoComplete="username" required autoFocus value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /><In label="Password" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => set({ ...f, password: e.target.value })} /><Err t={s.err} /><Btn kind="p" type="submit" busy={s.busy}>Sign in</Btn><p className="text-ink3 text-[14px]">Forgot your password? Ask your admin to reset it from Admin, Users.</p></form></Frame>
}
export function Setup({ code }: { code: boolean }) {
  const [f, set] = useState({ company: 'TravDeals', name: '', email: '', password: '', code: '' }), s = useSubmit(() => api.post('/setup', f)), on = (k: keyof typeof f) => (e: { target: { value: string } }) => set({ ...f, [k]: e.target.value })
  return <Frame title="Set up your CRM" sub="This first account is the admin. You will add your team and websites next."><form className="grid gap-4" onSubmit={s.go}><In label="Company name" required value={f.company} onChange={on('company')} /><In label="Your name" required autoFocus autoComplete="name" value={f.name} onChange={on('name')} /><In label="Email" type="email" required autoComplete="username" value={f.email} onChange={on('email')} /><In label="Password" type="password" minLength={8} required autoComplete="new-password" hint="At least 8 characters" value={f.password} onChange={on('password')} />{code && <In label="Setup code" required hint="The SETUP_CODE value from your Netlify settings" value={f.code} onChange={on('code')} />}<Err t={s.err} /><Btn kind="p" type="submit" busy={s.busy}>Create admin account</Btn></form></Frame>
}
export function NewPassword() {
  const [f, set] = useState({ current: '', next: '' }), s = useSubmit(() => api.post('/password', f))
  return <Frame title="Choose your password" sub="You signed in with a temporary password. Set your own to continue."><form className="grid gap-4" onSubmit={s.go}><In label="Temporary password" type="password" required autoFocus value={f.current} onChange={(e) => set({ ...f, current: e.target.value })} /><In label="New password" type="password" minLength={8} required autoComplete="new-password" hint="At least 8 characters" value={f.next} onChange={(e) => set({ ...f, next: e.target.value })} /><Err t={s.err} /><Btn kind="p" type="submit" busy={s.busy}>Save and continue</Btn></form></Frame>
}
