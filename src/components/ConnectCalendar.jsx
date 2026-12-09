import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarPlus, Check, Copy, RefreshCw, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

// "Поврзи календар": a personal calendar link (supabase/calendar-feed.sql +
// public/api/calendar.php). The user subscribes once; new lessons appear on
// their own and cancelled ones disappear.
const FEED_HOST = 'peerup.mk'

export default function ConnectCalendar({ isMk, className = '' }) {
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open || token) return
    setError('')
    supabase.rpc('my_calendar_token').then(({ data, error: err }) => {
      if (err) {
        setError(err.code === 'PGRST202'
          ? (isMk ? 'Поврзувањето на календар уште не е вклучено. Обиди се подоцна.' : 'Calendar linking isn’t switched on yet. Try again later.')
          : (isMk ? 'Линкот не можеше да се вчита. Обиди се повторно.' : 'The link could not be loaded. Try again.'))
      } else {
        setToken(data)
      }
    })
  }, [open, token, isMk])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const httpsUrl = token ? `https://${FEED_HOST}/api/calendar.php?t=${token}` : ''
  const webcalUrl = token ? `webcal://${FEED_HOST}/api/calendar.php?t=${token}` : ''

  const options = token ? [
    {
      name: 'Google Calendar',
      hint: isMk ? 'Gmail, Android' : 'Gmail, Android',
      href: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}`,
      external: true,
    },
    {
      name: 'Apple Calendar',
      hint: isMk ? 'iPhone, iPad, Mac' : 'iPhone, iPad, Mac',
      href: webcalUrl,
    },
    {
      name: 'Outlook',
      hint: isMk ? 'Outlook.com, Hotmail' : 'Outlook.com, Hotmail',
      href: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(httpsUrl)}&name=${encodeURIComponent('PeerUp')}`,
      external: true,
    },
  ] : []

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(httpsUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* the field below is selectable */
    }
  }

  const reset = async () => {
    setBusy(true)
    const { data, error: err } = await supabase.rpc('reset_calendar_token')
    setBusy(false)
    setConfirmReset(false)
    if (!err && data) setToken(data)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border border-primary/30 bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/15 transition-colors ${className}`}
      >
        <CalendarPlus className="w-4 h-4" />
        {isMk ? 'Поврзи календар' : 'Connect calendar'}
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="relative w-full sm:max-w-md bg-card border border-border rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-border/50"
              aria-label={isMk ? 'Затвори' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
              <CalendarPlus className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-extrabold text-dark mb-1">
              {isMk ? 'Поврзи го твојот календар' : 'Connect your calendar'}
            </h2>
            <p className="text-sm text-muted-foreground mb-5">
              {isMk
                ? 'Поврзи еднаш и сите твои часови сами ќе се појавуваат во календарот, со линкот за Google Meet. Откажаните часови сами исчезнуваат.'
                : 'Connect once and all your lessons appear in your calendar on their own, with the Google Meet link. Cancelled lessons disappear.'}
            </p>

            {error ? (
              <div className="p-3 rounded-xl text-sm bg-red-500/10 text-red-500 border border-red-500/20">{error}</div>
            ) : !token ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => <div key={i} className="h-14 rounded-2xl bg-border/40 animate-pulse" />)}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {options.map((o) => (
                    <a
                      key={o.name}
                      href={o.href}
                      {...(o.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                      className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-border hover:border-primary/50 hover:bg-primary/5 transition-colors"
                    >
                      <span>
                        <span className="block text-sm font-bold text-dark">{o.name}</span>
                        <span className="block text-xs text-muted-foreground">{o.hint}</span>
                      </span>
                      <span className="text-xs font-semibold text-primary shrink-0">{isMk ? 'Поврзи →' : 'Connect →'}</span>
                    </a>
                  ))}
                </div>

                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mt-6 mb-2">
                  {isMk ? 'Друг календар? Копирај го линкот' : 'Another calendar? Copy the link'}
                </p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={httpsUrl}
                    onFocus={(e) => e.target.select()}
                    className="flex-1 min-w-0 rounded-xl border border-input bg-background px-3 py-2 text-xs text-muted-foreground outline-none"
                  />
                  <button
                    type="button"
                    onClick={copy}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border text-xs font-semibold text-dark hover:border-primary/50"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? (isMk ? 'Копирано' : 'Copied') : (isMk ? 'Копирај' : 'Copy')}
                  </button>
                </div>

                <div className="mt-5 p-3 rounded-xl bg-background/60 border border-border text-xs text-muted-foreground space-y-1.5">
                  <p>
                    {isMk
                      ? '🔒 Линкот е личен. Не го споделувај: секој што го има ги гледа твоите часови.'
                      : '🔒 This link is personal. Don’t share it: anyone who has it can see your lessons.'}
                  </p>
                  <p>
                    {isMk
                      ? '⏱ Календарите го освежуваат линкот сами, Google на секои неколку часа. Затоа и понатаму добиваш покана на е-пошта за секој нов час.'
                      : '⏱ Calendars refresh the link on their own, Google every few hours. You still get an email invite for each new lesson.'}
                  </p>
                </div>

                <div className="mt-4 text-xs">
                  {confirmReset ? (
                    <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      {isMk ? 'Стариот линк ќе престане да работи. Сигурно?' : 'The old link will stop working. Sure?'}
                      <button type="button" disabled={busy} onClick={reset} className="font-semibold text-red-500 hover:underline">
                        {isMk ? 'Да, нов линк' : 'Yes, new link'}
                      </button>
                      <button type="button" onClick={() => setConfirmReset(false)} className="font-semibold text-dark hover:underline">
                        {isMk ? 'Откажи' : 'Cancel'}
                      </button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirmReset(true)} className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
                      <RefreshCw className="w-3.5 h-3.5" />
                      {isMk ? 'Го сподели линкот по грешка? Направи нов' : 'Shared the link by mistake? Make a new one'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
