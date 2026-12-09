import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle, Check, ChevronRight, GraduationCap, Search, ShieldCheck, ShieldOff,
  ShieldPlus, UserMinus, UserPlus, Users, X,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { subjectLabel } from '../../lib/subjects'
import { useAuth } from '../../context/AuthContext.jsx'
import { Button } from '../ui/Button'

// Admin "Корисници" tab: every user, filters, and a side panel to edit a
// user's profile, remove a mentor, and add/remove administrators.
// Data: supabase/admin-users.sql.

const LEVELS = [
  ['Beginner', 'Почетник'],
  ['Intermediate', 'Средно ниво'],
  ['Advanced', 'Напредно'],
]
const ERRORS = {
  cannot_remove_self: 'Не можеш да се отстраниш себеси.',
  last_admin: 'Мора да остане барем еден администратор.',
  bad_name: 'Името мора да има 2–60 знаци.',
  too_long: 'Некој од текстовите е предолг.',
  bad_price: 'Цената мора да биде помеѓу 0 и 10.000 ден.',
  bad_level: 'Избери ниво.',
}
const errorText = (err) => {
  const code = Object.keys(ERRORS).find((c) => (err?.message || '').includes(c))
  return code ? ERRORS[code] : err?.message || 'Нешто не е во ред.'
}

function initials(nameOrEmail) {
  const base = (nameOrEmail || '?').split('@')[0]
  const parts = base.replace(/[._-]+/g, ' ').trim().split(/\s+/)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?'
}

function Avatar({ user, size = 'md' }) {
  const cls = size === 'lg' ? 'w-16 h-16 rounded-3xl text-xl' : 'w-10 h-10 rounded-2xl text-sm'
  if (user.avatar_url) return <img src={user.avatar_url} alt="" className={`${cls} object-cover shrink-0`} />
  const tone = user.is_admin ? 'bg-accent/15 text-accent' : user.role === 'mentor' ? 'bg-primary/15 text-primary' : 'bg-border/60 text-dark'
  return <div className={`${cls} ${tone} flex items-center justify-center font-extrabold shrink-0`}>{initials(user.full_name || user.email)}</div>
}

function RoleBadges({ user }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {user.role === 'mentor' && (
        <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold">Ментор</span>
      )}
      {user.role === 'student' && (
        <span className="px-2 py-0.5 rounded-full bg-border/60 text-muted-foreground text-[11px] font-bold">Ученик</span>
      )}
      {user.is_admin && (
        <span className="px-2 py-0.5 rounded-full bg-accent/15 text-accent text-[11px] font-bold">Админ</span>
      )}
      {user.noProfile && (
        <span className="px-2 py-0.5 rounded-full bg-amber-400/10 text-amber-500 text-[11px] font-bold">Нема профил</span>
      )}
    </span>
  )
}

function ago(iso) {
  if (!iso) return '–'
  const days = Math.floor((Date.now() - new Date(iso)) / 86400000)
  if (days < 1) return 'денес'
  if (days === 1) return 'вчера'
  if (days < 30) return `пред ${days} дена`
  const d = new Date(iso)
  const months = ['јан', 'фев', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'ное', 'дек']
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`
}

const inputCls =
  'w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none'

export default function AdminUsers({ onChanged }) {
  const { user: me } = useAuth()
  const [users, setUsers] = useState([])
  const [adminEmails, setAdminEmails] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState(null)
  const [addOpen, setAddOpen] = useState(false)
  const [newAdmin, setNewAdmin] = useState('')
  const [topMsg, setTopMsg] = useState(null)

  const load = async () => {
    const [{ data, error }, { data: admins }] = await Promise.all([
      supabase.rpc('admin_users'),
      supabase.from('admin_emails').select('email, added_at').order('added_at'),
    ])
    if (error) {
      setLoadError(error.code === 'PGRST202'
        ? 'Табот „Корисници“ уште не е вклучен: пушти го supabase/admin-users.sql во Supabase.'
        : `Корисниците не можеа да се вчитаат: ${error.message}`)
    } else {
      setLoadError('')
      setUsers(data || [])
    }
    setAdminEmails(admins || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const refresh = async () => {
    await load()
    onChanged?.()
  }

  // Admin emails that have no account yet still show up.
  const all = useMemo(() => {
    const known = new Set(users.map((u) => u.email?.toLowerCase()))
    const ghosts = adminEmails
      .filter((a) => !known.has(a.email.toLowerCase()))
      .map((a) => ({ id: `admin:${a.email}`, email: a.email, is_admin: true, noProfile: true, joined_at: a.added_at }))
    return [...users, ...ghosts]
  }, [users, adminEmails])

  const counts = {
    all: all.length,
    student: all.filter((u) => u.role === 'student').length,
    mentor: all.filter((u) => u.role === 'mentor').length,
    admin: all.filter((u) => u.is_admin).length,
  }
  const q = query.trim().toLowerCase()
  const shown = all.filter((u) =>
    (filter === 'all' || (filter === 'admin' ? u.is_admin : u.role === filter)) &&
    (!q || [u.full_name, u.email, u.approved_subject, subjectLabel(u.approved_subject)].some((v) => v?.toLowerCase().includes(q)))
  )
  const open = all.find((u) => u.id === openId)

  const addAdmin = async (e) => {
    e.preventDefault()
    const email = newAdmin.trim().toLowerCase()
    if (!email) return
    if (all.some((u) => u.role === 'mentor' && u.email?.toLowerCase() === email)) {
      setTopMsg({ type: 'error', text: 'Менторите не можат да бидат администратори.' })
      return
    }
    const { error } = await supabase.from('admin_emails').insert({ email })
    if (error) {
      setTopMsg({
        type: 'error',
        text: error.code === '23505' ? 'Тој е веќе администратор.'
          : (error.message || '').includes('mentor_cannot_be_admin') ? 'Менторите не можат да бидат администратори.'
          : error.message,
      })
    } else {
      setTopMsg({ type: 'ok', text: `${email} е администратор. Пристапот важи од следната најава.` })
      setNewAdmin('')
      setAddOpen(false)
      refresh()
    }
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-dark mb-1">Корисници</h1>
          <p className="text-sm text-muted-foreground">Сите ученици, ментори и администратори. Кликни на некого за да го уредиш.</p>
        </div>
        <Button size="sm" onClick={() => { setAddOpen((v) => !v); setTopMsg(null) }} className="self-start sm:self-auto gap-1.5 font-bold">
          <ShieldPlus className="w-4 h-4" />
          Додај администратор
        </Button>
      </div>

      {addOpen && (
        <form onSubmit={addAdmin} className="mb-5 p-4 bg-card rounded-2xl border border-accent/30 flex flex-col sm:flex-row gap-2 sm:items-center">
          <p className="text-sm text-dark sm:mr-2 shrink-0 font-semibold">Е-пошта на новиот администратор (не ментор):</p>
          <input type="email" required autoFocus value={newAdmin} onChange={(e) => setNewAdmin(e.target.value)} placeholder="ime@peerup.mk" className={`${inputCls} flex-1`} />
          <div className="flex gap-2 shrink-0">
            <Button type="button" size="sm" variant="outline" onClick={() => setAddOpen(false)}>Откажи</Button>
            <Button type="submit" size="sm" className="gap-1.5 font-bold"><UserPlus className="w-4 h-4" />Додај</Button>
          </div>
        </form>
      )}
      {topMsg && (
        <div className={`p-3 mb-5 rounded-xl text-sm flex items-center gap-2 ${
          topMsg.type === 'error' ? 'bg-red-500/10 text-red-500 border border-red-500/20' : 'bg-primary/10 text-primary border border-primary/20'
        }`}>
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{topMsg.text}</span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center gap-3 mb-4">
        <div className="flex gap-1 p-1 bg-card border border-border rounded-2xl overflow-x-auto">
          {[
            ['all', 'Сите', Users],
            ['student', 'Ученици', Users],
            ['mentor', 'Ментори', GraduationCap],
            ['admin', 'Админи', ShieldCheck],
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors ${
                filter === id ? 'bg-primary text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              <span className={`text-xs ${filter === id ? 'text-white/80' : 'text-muted-foreground'}`}>{loading ? '' : counts[id]}</span>
            </button>
          ))}
        </div>
        <label className="relative md:ml-auto md:w-72">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Пребарај по име, е-пошта, предмет…" className={`${inputCls} pl-10`} />
        </label>
      </div>

      {loadError && <div className="p-3 mb-4 rounded-xl text-sm bg-red-500/10 text-red-500 border border-red-500/20">{loadError}</div>}

      {/* List */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        <div className="hidden md:grid grid-cols-[1fr_9rem_6rem_8rem_1.5rem] gap-4 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border bg-background/40">
          <span>Корисник</span><span>Улога</span><span>Часови</span><span>Зачленет</span><span />
        </div>
        {loading ? (
          <div className="divide-y divide-border">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse bg-border/20" />)}
          </div>
        ) : shown.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Нема корисници{q ? ` за „${query}“` : ''}.</p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(u.id)}
                  className="w-full text-left grid grid-cols-[1fr_auto] md:grid-cols-[1fr_9rem_6rem_8rem_1.5rem] gap-4 items-center px-4 sm:px-5 py-3 hover:bg-primary/5 transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Avatar user={u} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-bold text-dark truncate">
                        {u.full_name || u.email?.split('@')[0]}
                        {me?.email?.toLowerCase() === u.email?.toLowerCase() && (
                          <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-bold">ТИ</span>
                        )}
                      </span>
                      <span className="block text-xs text-muted-foreground truncate">
                        {u.email}
                        {u.role === 'mentor' && u.approved_subject && <> · {subjectLabel(u.approved_subject)}</>}
                      </span>
                      <span className="md:hidden mt-1 block"><RoleBadges user={u} /></span>
                    </span>
                  </span>
                  <span className="hidden md:block"><RoleBadges user={u} /></span>
                  <span className="hidden md:block text-sm text-dark">{u.noProfile ? '–' : u.lessons_count}</span>
                  <span className="hidden md:block text-sm text-muted-foreground">{ago(u.joined_at)}</span>
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {open && (
        <UserPanel
          key={open.id}
          user={open}
          isMe={me?.email?.toLowerCase() === open.email?.toLowerCase()}
          adminCount={counts.admin}
          onClose={() => setOpenId(null)}
          onSaved={refresh}
        />
      )}
    </div>
  )
}

function UserPanel({ user, isMe, adminCount, onClose, onSaved }) {
  const isMentor = user.role === 'mentor'
  const [form, setForm] = useState({
    full_name: user.full_name || '',
    bio: user.bio || '',
    achievements: user.achievements || '',
    education: user.education || '',
    level: user.level || 'Beginner',
    hourly_rate: user.hourly_rate != null ? String(Math.round(user.hourly_rate)) : '',
  })
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  const [confirm, setConfirm] = useState(null) // 'mentor' | 'admin'

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    const changes = { full_name: form.full_name }
    if (isMentor) {
      Object.assign(changes, {
        bio: form.bio, achievements: form.achievements, education: form.education,
        level: form.level, hourly_rate: form.hourly_rate === '' ? null : Number(form.hourly_rate),
      })
    }
    const { error } = await supabase.rpc('admin_update_user', { p_user: user.id, p_changes: changes })
    setSaving(false)
    if (error) {
      setMsg({ type: 'error', text: errorText(error) })
    } else {
      setMsg({ type: 'ok', text: 'Зачувано. Промените веднаш се видливи на сајтот.' })
      onSaved()
    }
  }

  const run = async (fn, okText) => {
    setMsg(null)
    const { error } = await fn()
    setConfirm(null)
    if (error) {
      setMsg({ type: 'error', text: errorText(error) })
    } else {
      setMsg({ type: 'ok', text: okText })
      onSaved()
    }
  }

  const name = user.full_name || user.email?.split('@')[0]

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end" role="dialog" aria-modal="true" aria-label={name}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <aside className="relative w-full sm:max-w-lg h-full bg-card border-l border-border shadow-2xl flex flex-col">
        <div className="flex items-start gap-4 p-6 border-b border-border">
          <Avatar user={user} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold text-dark truncate">{name}</h2>
            <p className="text-sm text-muted-foreground truncate mb-2">{user.email}</p>
            <RoleBadges user={user} />
          </div>
          <button type="button" onClick={onClose} className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-border/50 shrink-0" aria-label="Затвори">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {!user.noProfile && (
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['Часови', user.lessons_count ?? 0],
                ['Зачленет', ago(user.joined_at)],
                ['Последна најава', ago(user.last_sign_in)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-border px-2 py-3">
                  <p className="text-sm font-extrabold text-dark">{value}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{label}</p>
                </div>
              ))}
            </div>
          )}

          {msg && (
            <div className={`p-3 rounded-xl text-sm flex items-center gap-2 ${
              msg.type === 'error' ? 'bg-red-500/10 text-red-500 border border-red-500/20' : 'bg-primary/10 text-primary border border-primary/20'
            }`}>
              {msg.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
              <span>{msg.text}</span>
            </div>
          )}

          {user.noProfile ? (
            <p className="text-sm text-muted-foreground">
              Оваа е-пошта е администратор, но уште нема направено профил на сајтот.
            </p>
          ) : (
            <form id="user-form" onSubmit={save} className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Профил</h3>
              <label className="block">
                <span className="block text-sm font-semibold text-dark mb-1.5">Име и презиме</span>
                <input value={form.full_name} onChange={set('full_name')} maxLength={60} className={inputCls} />
              </label>

              {isMentor && (
                <>
                  <label className="block">
                    <span className="flex justify-between text-sm font-semibold text-dark mb-1.5">
                      Што точно предава <span className="text-xs font-normal text-muted-foreground">{form.bio.length}/500</span>
                    </span>
                    <textarea value={form.bio} onChange={set('bio')} maxLength={500} rows={4} className={`${inputCls} resize-y`} />
                  </label>
                  <label className="block">
                    <span className="block text-sm font-semibold text-dark mb-1.5">Награди и достигнувања</span>
                    <textarea value={form.achievements} onChange={set('achievements')} maxLength={800} rows={3} className={`${inputCls} resize-y`} />
                  </label>
                  <label className="block">
                    <span className="block text-sm font-semibold text-dark mb-1.5">Образование</span>
                    <input value={form.education} onChange={set('education')} maxLength={300} className={inputCls} />
                  </label>
                  <div className="grid sm:grid-cols-[1fr_9rem] gap-4">
                    <div>
                      <span className="block text-sm font-semibold text-dark mb-1.5">Ниво</span>
                      <div className="flex gap-1 p-1 border border-border rounded-xl">
                        {LEVELS.map(([v, label]) => (
                          <button key={v} type="button" onClick={() => setForm({ ...form, level: v })}
                            className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-semibold ${form.level === v ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="block">
                      <span className="block text-sm font-semibold text-dark mb-1.5">Цена (ден.)</span>
                      <input type="number" min="0" max="10000" step="10" value={form.hourly_rate} onChange={set('hourly_rate')} placeholder="По договор" className={inputCls} />
                    </label>
                  </div>
                  {user.approved_subject && (
                    <p className="text-xs text-muted-foreground">
                      Предмет: <b className="text-dark">{subjectLabel(user.approved_subject)}</b>. Предметот се менува преку „Барања од ментори“.
                    </p>
                  )}
                </>
              )}
            </form>
          )}

          {/* Access */}
          {(user.is_admin || isMentor) && (
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Пристап</h3>

            {user.is_admin ? (
              confirm === 'admin' ? (
                <ConfirmBox
                  text={`Да се отстрани ${name} како администратор? Ќе го изгуби пристапот до овој панел.`}
                  action="Отстрани"
                  onCancel={() => setConfirm(null)}
                  onConfirm={() => run(() => supabase.rpc('remove_admin', { p_email: user.email }), `${name} повеќе не е администратор.`)}
                />
              ) : (
                <AccessRow
                  icon={ShieldOff}
                  title="Отстрани администратор"
                  hint={isMe ? 'Не можеш да се отстраниш себеси.' : adminCount <= 1 ? 'Мора да остане барем еден администратор.' : 'Го губи пристапот до админ панелот.'}
                  disabled={isMe || adminCount <= 1}
                  danger
                  onClick={() => setConfirm('admin')}
                />
              )
            ) : null}

            {isMentor && (
              confirm === 'mentor' ? (
                <ConfirmBox
                  text={`Да се отстрани ${name} како ментор? Ќе стане ученик и профилот нема да се гледа.`}
                  action="Отстрани ментор"
                  onCancel={() => setConfirm(null)}
                  onConfirm={() => run(() => supabase.rpc('remove_approved_mentor', { target_email: user.email }), `${name} повеќе не е ментор.`)}
                />
              ) : (
                <AccessRow icon={UserMinus} title="Отстрани ментор" hint="Станува ученик; неговиот профил се крие од учениците." danger onClick={() => setConfirm('mentor')} />
              )
            )}
          </div>
          )}
        </div>

        {!user.noProfile && (
          <div className="p-4 border-t border-border flex gap-2 justify-end bg-background/40">
            <Button type="button" variant="outline" onClick={onClose}>Затвори</Button>
            <Button type="submit" form="user-form" disabled={saving} className="gap-1.5 font-bold px-6">
              <Check className="w-4 h-4" />
              {saving ? 'Се зачувува…' : 'Зачувај'}
            </Button>
          </div>
        )}
      </aside>
    </div>,
    document.body
  )
}

function AccessRow({ icon: Icon, title, hint, onClick, disabled, danger }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`w-full flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        danger ? 'border-border hover:border-red-500/40 hover:bg-red-500/5' : 'border-border hover:border-primary/40 hover:bg-primary/5'
      }`}
    >
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${danger ? 'bg-red-500/10 text-red-500' : 'bg-primary/10 text-primary'}`}>
        <Icon className="w-4 h-4" />
      </span>
      <span className="min-w-0">
        <span className={`block text-sm font-bold ${danger ? 'text-red-500' : 'text-dark'}`}>{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </button>
  )
}

function ConfirmBox({ text, action, onCancel, onConfirm }) {
  return (
    <div className="p-4 rounded-2xl border border-red-500/40 bg-red-500/5">
      <p className="text-sm text-dark mb-3">{text}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="flex-1" onClick={onCancel}>Откажи</Button>
        <Button size="sm" className="flex-1 bg-red-500 hover:bg-red-600 text-white" onClick={onConfirm}>{action}</Button>
      </div>
    </div>
  )
}
