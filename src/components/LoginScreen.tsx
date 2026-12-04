import { useState, type FormEvent } from 'react'
import { Lock, LogIn } from 'lucide-react'
import { supabase } from '../lib/supabase'

export function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    const cleanEmail = email.trim()
    if (!cleanEmail || !password) {
      setErrorMsg('Informe o e-mail e a senha de acesso.')
      return
    }

    setLoading(true)
    setErrorMsg(null)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      })
      if (error) {
        setErrorMsg('E-mail ou senha incorretos. Tente novamente.')
      }
    } catch {
      setErrorMsg('Falha de conexão com o servidor. Verifique sua internet.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#FAFAFA] px-4 py-8">
      <div className="w-full max-w-sm rounded-3xl border border-neutral-200 bg-white p-6 shadow-lg">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-900 text-white shadow-sm">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-black tracking-tight text-neutral-900">
            Origami Etiquetas
          </h1>
          <p className="mt-1 text-xs font-medium text-neutral-500">
            Acesso exclusivo para as lojas ORI, SMT e CTR
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1 block text-xs font-bold text-neutral-700"
            >
              E-mail da Loja
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ex: lojas@origami.com"
              className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3.5 text-sm font-medium text-neutral-900 outline-none focus:border-neutral-900"
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1 block text-xs font-bold text-neutral-700"
            >
              Senha
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-11 w-full rounded-xl border border-neutral-300 bg-white px-3.5 text-sm font-medium text-neutral-900 outline-none focus:border-neutral-900"
              disabled={loading}
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-neutral-900 text-sm font-extrabold text-white transition-transform active:scale-[0.99] disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {loading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-neutral-400">
          O login fica salvo automaticamente neste aparelho.
        </p>
      </div>
    </div>
  )
}
