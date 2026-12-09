import { useState } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useLanguage } from '../context/LanguageContext.jsx'
import { supabase } from '../lib/supabase'
import { requestSignupCode, verifySignupCode } from '../lib/sendMail'
import ThemeToggle from '../components/ThemeToggle.jsx'
import LanguageToggle from '../components/LanguageToggle.jsx'
import { Button } from '../components/ui/Button'
import { ArrowLeft, AlertCircle } from 'lucide-react'

export default function AuthPage() {
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState(searchParams.get('mode') === 'signup' ? 'signup' : 'signin')
  // Where to go after login (e.g. back to a mentor to book). Only paths on this site.
  const nextParam = searchParams.get('next') || ''
  const nextPath = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')

  const { signIn, signUp, checkIsAdmin } = useAuth()
  const { t, language } = useLanguage()
  const isMk = language !== 'en'
  const navigate = useNavigate()
  const passwordsDoNotMatch = mode === 'signup' && confirmPassword.length > 0 && password !== confirmPassword

  // After a successful login (password or verification code).
  const finishLogin = async (user) => {
    const admin = await checkIsAdmin(user.email)
    if (!admin) {
      const { data: approvedData } = await supabase
        .from('approved_mentors')
        .select('email')
        .eq('email', user.email)
        .maybeSingle()

      if (approvedData) {
        await supabase
          .from('profiles')
          .update({ role: 'mentor' })
          .eq('id', user.id)
      }
    }
    navigate(nextPath)
  }

  // Sign-up flow: 1) email a 6-digit code (our PHP script), 2) user enters it,
  // 3) only then create the Supabase account.
  const codeErrorText = (err) => {
    const m = {
      wrong_code: isMk ? 'Погрешен код. Обидете се повторно.' : 'Wrong code. Please try again.',
      code_expired: isMk ? 'Кодот истече. Побарајте нов код.' : 'The code has expired. Request a new one.',
      too_many_tries: isMk ? 'Премногу обиди. Побарајте нов код.' : 'Too many attempts. Request a new code.',
      too_many_requests: isMk ? 'Премногу барања. Почекајте неколку минути.' : 'Too many requests. Please wait a few minutes.',
    }
    return m[err?.message] || (isMk ? 'Кодот не можеше да се испрати. Обидете се повторно.' : 'Could not send the code. Please try again.')
  }

  const sendCode = async () => {
    await requestSignupCode(email.trim(), fullName.trim(), isMk ? 'mk' : 'en')
    setCode('')
    setMode('verify')
    setMsg({
      type: 'ok',
      text: isMk
        ? `Испративме код за потврда на ${email}. Проверете го и Spam фолдерот.`
        : `We sent a verification code to ${email}. Check your spam folder too.`,
    })
  }

  const resendCode = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await sendCode()
    } catch (err) {
      setMsg({ type: 'error', text: codeErrorText(err) })
    } finally {
      setBusy(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'verify') {
        try {
          await verifySignupCode(email.trim(), code.replace(/\s/g, ''))
        } catch (err) {
          throw new Error(codeErrorText(err))
        }
        // Email confirmed by our code: now create the account.
        const { data, error } = await signUp({ email: email.trim(), password, fullName, role: 'student' })
        if (error) throw error
        if (data?.session) {
          await finishLogin(data.user)
          return
        }
        // Supabase's own email confirmation is switched on: they also need its link.
        setMsg({ type: 'ok', text: isMk ? 'Сметката е создадена. Проверете ја е-поштата за потврда, па најавете се.' : 'Account created. Check your email to confirm, then sign in.' })
        setMode('signin')
      } else if (mode === 'signup') {
        if (password !== confirmPassword) {
          setBusy(false)
          return
        }
        try {
          await sendCode()
        } catch (err) {
          throw new Error(codeErrorText(err))
        }
      } else {
        const { data, error } = await signIn({ email, password })
        if (error) throw error
        await finishLogin(data.user)
      }
    } catch (err) {
      console.error('Auth error details:', err)
      setMsg({ type: 'error', text: err.message || 'Something went wrong.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="max-w-md w-full bg-card rounded-3xl border border-border p-6 sm:p-8 shadow-card">
        {/* Top Header Controls */}
        <div className="flex items-center justify-between mb-6">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-dark transition-colors">
            <ArrowLeft className="w-4 h-4" />
            <span>{t('back')}</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>

        {/* Brand Logo */}
        <div className="text-center mb-6">
          <img src="/logo.svg" alt="PeerUp Logo" className="h-16 w-auto mx-auto object-contain mb-3" />
          <h1 className="text-2xl font-extrabold text-dark tracking-tight">
            {mode === 'verify'
              ? (isMk ? 'Потврдете ја е-поштата' : 'Verify your email')
              : mode === 'signup' ? t('createAccount') : t('welcomeBack')}
          </h1>
        </div>

        {mode === 'verify' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-dark mb-1">
                {isMk ? 'Код за потврда' : 'Verification code'}
              </label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ''))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                required
                minLength={6}
                maxLength={12}
                autoFocus
                className="w-full rounded-xl border border-input bg-background px-4 py-3 text-center text-2xl tracking-[0.4em] font-bold text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all"
              />
            </div>
            <Button
              type="submit"
              variant="default"
              size="lg"
              disabled={busy}
              loading={busy}
              className="w-full font-bold shadow-none hover:shadow-none mt-2"
            >
              {busy ? t('pleaseWait') : (isMk ? 'Потврди' : 'Verify')}
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={resendCode} disabled={busy} className="text-primary font-bold hover:underline cursor-pointer">
                {isMk ? 'Испрати нов код' : 'Send a new code'}
              </button>
              <button type="button" onClick={() => { setMode('signup'); setMsg(null) }} className="text-muted-foreground hover:text-dark cursor-pointer">
                {isMk ? 'Промени е-пошта' : 'Change email'}
              </button>
            </div>
          </form>
        ) : (
        <>
        {/* Mode Tabs */}
        <div className="flex border-b border-border mb-6">
          <TabButton active={mode === 'signin'} onClick={() => setMode('signin')} label={t('signIn')} />
          <TabButton active={mode === 'signup'} onClick={() => setMode('signup')} label={t('signUp')} />
        </div>

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-dark mb-1">
                {t('fullName')}
              </label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t('fullName')}
                required
                className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-dark mb-1">
              {t('email')}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('email')}
              required
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-dark mb-1">
              {t('password')}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('password')}
              required
              minLength={6}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all"
              />
            </div>

          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-dark mb-1">
                {t('confirmPassword')}
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('confirmPassword')}
                required
                minLength={6}
                className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all"
              />
              {passwordsDoNotMatch && (
                <p className="mt-1.5 text-xs font-medium text-red-500">
                  {t('passwordsDoNotMatch')}
                </p>
              )}
            </div>
          )}

          <Button
            type="submit"
            variant="default"
            size="lg"
            disabled={busy}
            loading={busy}
            className="w-full font-bold shadow-none hover:shadow-none mt-2"
          >
            {busy ? t('pleaseWait') : mode === 'signup' ? t('signUp') : t('signIn')}
          </Button>
        </form>
        </>
        )}

        {msg && (
          <div
            className={`p-3.5 mt-4 rounded-xl text-xs flex items-center gap-2 ${
              msg.type === 'error'
                ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                : 'bg-primary/10 text-primary border border-primary/20'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{msg.text}</span>
          </div>
        )}

        <div className="mt-6 pt-4 border-t border-border text-center">
          <p className="text-xs text-muted-foreground">
            {t('wantTeachInstead')}{' '}
            <Link to="/stani-mentor-info" className="text-primary font-bold hover:underline">
              {t('applyMentor')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

function TabButton({ active, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 text-center py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
        active
          ? 'border-primary text-primary'
          : 'border-transparent text-muted-foreground hover:text-dark'
      }`}
    >
      {label}
    </button>
  )
}
