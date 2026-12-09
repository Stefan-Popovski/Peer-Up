import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Award, BookOpen, CalendarClock, Check, ChevronRight, Copy, FileText, GraduationCap,
  Heart, Mail, PenLine, Phone, X,
} from 'lucide-react'
import { subjectLabel } from '../../lib/subjects'
import { supabase } from '../../lib/supabase'
import { Button } from '../ui/Button'

// Admin "Апликации" tab: list of mentor applications; clicking one opens a
// side panel with everything the applicant wrote, plus Прифати / Одбиј.

const MONTHS = ['јан', 'фев', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'ное', 'дек']
function dateText(iso, withTime = false) {
  if (!iso) return '–'
  const d = new Date(iso)
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
  return withTime ? `${base}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : base
}
function ago(iso) {
  const days = Math.floor((Date.now() - new Date(iso)) / 86400000)
  if (days < 1) return 'денес'
  if (days === 1) return 'вчера'
  if (days < 30) return `пред ${days} дена`
  return dateText(iso)
}
function ageFrom(birth) {
  if (!birth) return null
  const b = new Date(birth)
  if (Number.isNaN(b.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) age--
  return age > 0 && age < 120 ? age : null
}
const subjectsOf = (a) =>
  (a.subject || '').split(',').map((s) => s.trim()).filter(Boolean)
// "Other (natural science)" -> "Друго (natural science)"
const subjectText = (s) => {
  const m = s.match(/^(\w+)\s*\((.*)\)$/)
  return m ? `${subjectLabel(m[1])} (${m[2]})` : subjectLabel(s)
}
function initials(name) {
  const p = (name || '?').trim().split(/\s+/)
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '?'
}

const STATUS = {
  pending: ['На чекање', 'bg-amber-400/10 text-amber-500 border-amber-400/20'],
  accepted: ['Прифатена', 'bg-primary/10 text-primary border-primary/20'],
  denied: ['Одбиена', 'bg-red-500/10 text-red-500 border-red-500/20'],
}

export default function AdminApplications({ apps, loading, onDecide, onChanged }) {
  const [filter, setFilter] = useState('pending')
  const [openId, setOpenId] = useState(null)
  const counts = {
    pending: apps.filter((a) => a.status === 'pending').length,
    accepted: apps.filter((a) => a.status === 'accepted').length,
    denied: apps.filter((a) => a.status === 'denied').length,
  }
  const shown = apps.filter((a) => a.status === filter)
  const open = apps.find((a) => a.id === openId)

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-dark mb-1">Апликации за ментори</h1>
          <p className="text-sm text-muted-foreground">Кликни на апликација за да ги видиш сите детали пред да одлучиш.</p>
        </div>
        <div className="flex gap-1 p-1 bg-card border border-border rounded-2xl self-start sm:self-auto">
          {[['pending', 'На чекање'], ['accepted', 'Прифатени'], ['denied', 'Одбиени']].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors ${
                filter === id ? 'bg-primary text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label} <span className={`text-xs ${filter === id ? 'text-white/80' : ''}`}>{counts[id]}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-28 bg-card rounded-2xl border border-border animate-pulse" />)}</div>
      ) : shown.length === 0 ? (
        <div className="p-10 bg-card rounded-2xl border border-border text-center">
          <FileText className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            {filter === 'pending' ? 'Нема апликации на чекање.' : filter === 'accepted' ? 'Уште нема прифатени апликации.' : 'Нема одбиени апликации.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((a) => {
            const subs = subjectsOf(a)
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setOpenId(a.id)}
                className="w-full text-left bg-card rounded-2xl border border-border hover:border-primary/40 hover:shadow-soft transition-all p-4 sm:p-5 flex items-center gap-4"
              >
                <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary flex items-center justify-center font-extrabold shrink-0">
                  {initials(a.full_name)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="font-bold text-dark">{a.full_name}</p>
                    <span className="text-xs text-muted-foreground">· {ago(a.created_at)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {a.education_detail || a.email}
                  </p>
                  {subs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {subs.slice(0, 4).map((s) => (
                        <span key={s} className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold">{subjectText(s)}</span>
                      ))}
                      {subs.length > 4 && <span className="px-2 py-0.5 rounded-full bg-border/60 text-muted-foreground text-[11px] font-semibold">+{subs.length - 4}</span>}
                    </div>
                  )}
                </div>
                <span className="hidden sm:inline text-xs font-semibold text-primary shrink-0">Види детали</span>
                <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" />
              </button>
            )
          })}
        </div>
      )}

      {open && <ApplicationPanel key={open.id} app={open} onClose={() => setOpenId(null)} onDecide={onDecide} onChanged={onChanged} />}
    </div>
  )
}

function Section({ icon: Icon, title, children }) {
  return (
    <section>
      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
        <Icon className="w-4 h-4" />
        {title}
      </h3>
      {children}
    </section>
  )
}

function TextBlock({ text, empty = 'Не е пополнето.' }) {
  return text?.trim()
    ? <p className="text-sm text-dark whitespace-pre-line break-words leading-relaxed">{text}</p>
    : <p className="text-sm text-muted-foreground">{empty}</p>
}

// Text from the application; the admin can correct it. Saved on the
// application, so it is also copied to the mentor's profile when accepted.
function EditableText({ app, field, onSaved }) {
  const [value, setValue] = useState(app[field] || '')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const save = async () => {
    setSaving(true)
    setError('')
    const { error: err } = await supabase
      .from('mentor_applications')
      .update({ [field]: value.trim() || null })
      .eq('id', app.id)
    setSaving(false)
    if (err) {
      setError(err.code === 'PGRST204' || err.code === '42703'
        ? 'Базата уште не е подготвена: пушти го supabase/application-to-profile.sql.'
        : err.message)
      return
    }
    setEditing(false)
    onSaved?.()
  }

  if (editing) {
    return (
      <div className="space-y-2">
        <textarea
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="Текст…"
          className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none resize-y"
        />
        {error && <p className="text-xs text-red-500">{error}</p>}
        <div className="flex gap-2 justify-end">
          <Button size="sm" variant="outline" onClick={() => { setEditing(false); setValue(app[field] || ''); setError('') }}>Откажи</Button>
          <Button size="sm" onClick={save} disabled={saving} className="gap-1.5"><Check className="w-3.5 h-3.5" />{saving ? 'Се зачувува…' : 'Зачувај'}</Button>
        </div>
      </div>
    )
  }

  if (!value.trim()) {
    return <p className="text-sm text-muted-foreground">Не е пополнето.</p>
  }

  return (
    <div className="group relative">
      <p className="text-sm text-dark whitespace-pre-line break-words leading-relaxed pr-8">{value}</p>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="absolute top-0 right-0 w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-border/50"
        title="Уреди"
        aria-label="Уреди"
      >
        <PenLine className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

function ApplicationPanel({ app, onClose, onDecide, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [confirmDeny, setConfirmDeny] = useState(false)
  const [copied, setCopied] = useState('')
  const age = ageFrom(app.birth_date)
  const pending = app.status === 'pending'
  const [statusLabel, statusCls] = STATUS[app.status] || STATUS.pending

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const copy = async (value) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(value)
      setTimeout(() => setCopied(''), 1500)
    } catch { /* ignore */ }
  }

  const decide = async (decision) => {
    setBusy(true)
    await onDecide(app, decision)
    setBusy(false)
    onClose()
  }

  const contact = [
    { icon: Mail, value: app.email, href: `mailto:${app.email}` },
    app.phone && { icon: Phone, value: app.phone, href: `tel:${app.phone.replace(/\s+/g, '')}` },
  ].filter(Boolean)

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end" role="dialog" aria-modal="true" aria-label={app.full_name}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <aside className="relative w-full sm:max-w-xl h-full bg-card border-l border-border shadow-2xl flex flex-col">
        <div className="p-6 border-b border-border">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 rounded-3xl bg-primary/15 text-primary flex items-center justify-center text-xl font-extrabold shrink-0">
              {initials(app.full_name)}
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-extrabold text-dark">{app.full_name}</h2>
              <p className="text-sm text-muted-foreground">
                {age ? `${age} години · ` : ''}Аплицирал/а на {dateText(app.created_at, true)}
              </p>
              <span className={`inline-block mt-2 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusCls}`}>{statusLabel}</span>
            </div>
            <button type="button" onClick={onClose} className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-border/50 shrink-0" aria-label="Затвори">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-2 mt-5">
            {contact.map(({ icon: Icon, value, href }) => (
              <div key={value} className="flex items-center gap-2 rounded-xl border border-border pl-3 pr-1 py-1">
                <Icon className="w-4 h-4 text-primary shrink-0" />
                <a href={href} className="flex-1 min-w-0 text-sm text-dark truncate hover:text-primary">{value}</a>
                <button type="button" onClick={() => copy(value)} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-border/50 shrink-0" title="Копирај">
                  {copied === value ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <Section icon={BookOpen} title="Предмети">
            <div className="flex flex-wrap gap-2">
              {subjectsOf(app).length
                ? subjectsOf(app).map((s) => (
                  <span key={s} className="px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-semibold">{subjectText(s)}</span>
                ))
                : <TextBlock text="" />}
            </div>
          </Section>

          <Section icon={GraduationCap} title="Образование">
            <TextBlock text={app.education_detail} />
          </Section>

          <Section icon={Award} title="Достигнувања, натпревари и искуство">
            <EditableText app={app} field="achievements" onSaved={onChanged} />
          </Section>

          <Section icon={Heart} title="Зошто сака да биде ментор">
            <EditableText app={app} field="motivation" onSaved={onChanged} />
          </Section>

          <Section icon={CalendarClock} title="Достапност">
            <TextBlock text={app.weekly_availability} />
          </Section>
        </div>

        {pending ? (
          <div className="p-4 border-t border-border bg-background/40">
            {confirmDeny ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <p className="text-sm text-dark flex-1">Сигурно да се одбие апликацијата на <b>{app.full_name}</b>?</p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setConfirmDeny(false)} disabled={busy}>Откажи</Button>
                  <Button className="bg-red-500 hover:bg-red-600 text-white" onClick={() => decide('denied')} disabled={busy}>Одбиј</Button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setConfirmDeny(true)} disabled={busy} className="gap-1.5">
                  <X className="w-4 h-4" />
                  Одбиј
                </Button>
                <Button onClick={() => decide('accepted')} disabled={busy} className="gap-1.5 font-bold px-6">
                  <Check className="w-4 h-4" />
                  {busy ? 'Се обработува…' : 'Прифати како ментор'}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 border-t border-border bg-background/40 flex justify-end">
            <Button variant="outline" onClick={onClose}>Затвори</Button>
          </div>
        )}
      </aside>
    </div>,
    document.body
  )
}
