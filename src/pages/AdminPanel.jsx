import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AdminLessons from '../components/admin/AdminLessons.jsx'
import AdminUsers from '../components/admin/AdminUsers.jsx'
import AdminApplications from '../components/admin/AdminApplications.jsx'
import { useLanguage } from '../context/LanguageContext.jsx'
import { supabase } from '../lib/supabase'
import ThemeToggle from '../components/Themetoggle.jsx'
import LanguageToggle from '../components/Languagetoggle.jsx'
import { Button } from '../components/ui/Button'
import LogoutButton from '../components/LogoutButton'
import { ShieldCheck, Check, X, AlertCircle, Menu, X as CloseIcon, PenLine, ArrowRight, CalendarDays, FileText, Users } from 'lucide-react'
import { subjectLabel } from '../lib/subjects'

const FIELD_LABELS = {
  full_name: 'Име и презиме',
  bio: 'Што точно предава',
  achievements: 'Награди и достигнувања',
  education: 'Образование',
  level: 'Ниво',
  hourly_rate: 'Цена по час',
}
const LEVEL_MK = { Beginner: 'Почетник', Intermediate: 'Средно ниво', Advanced: 'Напредно' }
function showValue(key, v) {
  if (v === null || v === undefined || v === '') return '–'
  if (key === 'level') return LEVEL_MK[v] || v
  if (key === 'hourly_rate') return `${v} ден.`
  return String(v)
}

export default function AdminPanel() {
  const { t } = useLanguage()
  const [mentorApps, setMentorApps] = useState([])
  const [loading, setLoading] = useState(true)
  const [mobileOpen, setMobileOpen] = useState(false)
  // Tabs: ?tab=lessons | applications | requests | team
  const [params, setParams] = useSearchParams()
  const tab = ['lessons', 'applications', 'requests', 'team'].includes(params.get('tab')) ? params.get('tab') : 'lessons'
  const setTab = (t) => setParams(t === 'lessons' ? {} : { tab: t }, { replace: true })
  // Mentor change requests (supabase/mentor-change-requests.sql).
  const [changeRequests, setChangeRequests] = useState([])
  const [notes, setNotes] = useState({})
  const [decidingId, setDecidingId] = useState(null)
  const [requestMsg, setRequestMsg] = useState(null)

  const decideChange = async (r, approve) => {
    setDecidingId(r.id)
    setRequestMsg(null)
    const { error } = await supabase.rpc('decide_mentor_request', {
      p_id: r.id,
      p_approve: approve,
      p_note: notes[r.id] || null,
    })
    setDecidingId(null)
    if (error) {
      setRequestMsg({ type: 'error', text: error.message })
    } else {
      setRequestMsg({
        type: 'ok',
        text: approve
          ? `Одобрено. Профилот на ${r.mentor_name || 'менторот'} е ажуриран и тој доби е-пошта.`
          : `Одбиено. ${r.mentor_name || 'Менторот'} доби е-пошта.`,
      })
    }
    load()
  }

  const load = async () => {
    const { data: applications } = await supabase
      .from('mentor_applications').select('*').order('created_at', { ascending: false })
    setMentorApps(applications || [])
    const { data: changes } = await supabase.rpc('admin_mentor_requests')
    setChangeRequests(changes || [])
    setLoading(false)
  }

  const decideApplication = async (app, decision) => {
    try {
      const { error: appError } = await supabase
        .from('mentor_applications')
        .update({ status: decision })
        .eq('id', app.id)
      
      if (appError) throw appError

      if (decision === 'accepted') {
        const assignedSubject = app.subject || 'General'

        const { error: approvedError } = await supabase
          .from('approved_mentors')
          .upsert({ email: app.email, subject: assignedSubject }, { onConflict: 'email' })
        
        if (approvedError) console.warn('Warning inserting into approved_mentors:', approvedError.message)

        const { data: updatedRows, error: profileError } = await supabase
          .from('profiles')
          .update({ role: 'mentor' })
          .eq('email', app.email)
          .select()
        
        if (profileError) console.warn('Warning updating profile role by email:', profileError.message)

        if (updatedRows && updatedRows.length > 0) {
          const teacherId = updatedRows[0].id

          const { data: subjectData } = await supabase
            .from('subjects')
            .select('id')
            .ilike('name', `%${assignedSubject}%`)
            .maybeSingle()

          if (subjectData) {
            await supabase.from('teacher_subjects').upsert(
              { teacher_id: teacherId, subject_id: subjectData.id, level: 'Beginner' },
              { onConflict: 'teacher_id,subject_id' }
            )
          }
        }
      }

      load()
    } catch (err) {
      console.error('Error deciding application:', err)
      alert('Failed to process application: ' + err.message)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    if (!mobileOpen) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileOpen])

  return (
    <div className="min-h-screen bg-background">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-50 bg-card/90 backdrop-blur-lg border-b border-border">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2" aria-label="PeerUp">
              <img src="/logo.svg" alt="PeerUp Logo" className="h-16 w-auto object-contain" />
            </Link>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Admin
            </span>
          </div>
          <div className="hidden lg:flex w-full sm:w-auto flex-wrap items-center justify-start sm:justify-end gap-2">
            <Link to="/student" className="min-w-0">
              <Button variant="ghost" size="sm" className="max-w-full font-semibold text-muted-foreground hover:text-foreground">
                {t('studentPanel')}
              </Button>
            </Link>
            <Link to="/mentor" className="min-w-0">
              <Button variant="ghost" size="sm" className="max-w-full font-semibold text-muted-foreground hover:text-foreground">
                {t('mentorPanel')}
              </Button>
            </Link>
            <ThemeToggle />
            <LanguageToggle />
            <LogoutButton
              className="font-semibold text-muted-foreground hover:text-foreground border border-border rounded-full px-4"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            className="lg:hidden p-2 text-foreground hover:text-primary rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={mobileOpen ? 'Close admin menu' : 'Open admin menu'}
            aria-expanded={mobileOpen}
            aria-controls="admin-mobile-navigation"
          >
            {mobileOpen ? <CloseIcon className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
        {mobileOpen && (
          <div id="admin-mobile-navigation" className="lg:hidden border-t border-border bg-card/95 px-4 py-4 shadow-lg">
            <div className="max-w-5xl mx-auto flex flex-col gap-2">
              <Link to="/student" onClick={() => setMobileOpen(false)}>
                <Button variant="ghost" size="sm" className="w-full justify-center font-semibold text-muted-foreground hover:text-foreground">
                  {t('studentPanel')}
                </Button>
              </Link>
              <Link to="/mentor" onClick={() => setMobileOpen(false)}>
                <Button variant="ghost" size="sm" className="w-full justify-center font-semibold text-muted-foreground hover:text-foreground">
                  {t('mentorPanel')}
                </Button>
              </Link>
              <div className="flex items-center justify-center gap-3 border-t border-border pt-3 mt-1">
                <ThemeToggle />
                <LanguageToggle />
              </div>
              <LogoutButton className="w-full justify-center border border-border rounded-full px-4" />
            </div>
          </div>
        )}
      </header>

      {/* Main Container */}
      {/* Tabs */}
      <nav className="sticky top-[89px] z-40 bg-background/90 backdrop-blur-lg border-b border-border">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
          {[
            { id: 'lessons', label: 'Часови', icon: CalendarDays },
            { id: 'applications', label: 'Апликации', icon: FileText, count: mentorApps.filter((a) => a.status === 'pending').length },
            { id: 'requests', label: 'Барања од ментори', icon: PenLine, count: changeRequests.length },
            { id: 'team', label: 'Корисници', icon: Users },
          ].map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`relative shrink-0 inline-flex items-center gap-2 px-4 py-3.5 text-sm font-semibold transition-colors ${
                tab === id ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {count > 0 && (
                <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-accent text-white text-[11px] font-bold inline-flex items-center justify-center">
                  {count}
                </span>
              )}
              {tab === id && <span className="absolute left-3 right-3 bottom-0 h-0.5 rounded-full bg-primary" />}
            </button>
          ))}
        </div>
      </nav>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">

        {tab === 'lessons' && <AdminLessons />}

        {/* Mentor Applications */}
        {tab === 'applications' && (
          <AdminApplications apps={mentorApps} loading={loading} onDecide={decideApplication} onChanged={load} />
        )}

        {/* Mentor change requests */}
        {tab === 'requests' && (
        <section>
          <h2 className="text-2xl md:text-3xl font-extrabold text-dark mb-1 flex items-center gap-2">
            Барања од ментори
            {changeRequests.length > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-accent/15 text-accent text-sm font-bold">{changeRequests.length}</span>
            )}
          </h2>
          <p className="text-sm text-muted-foreground mb-5">
            Промени на профил и предмет. Учениците ги гледаат дури откако ќе одобриш. Менторот добива е-пошта во секој случај.
          </p>
          {requestMsg && (
            <div className={`p-3 mb-4 rounded-xl text-sm flex items-center gap-2 ${
              requestMsg.type === 'error'
                ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                : 'bg-primary/10 text-primary border border-primary/20'
            }`}>
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{requestMsg.text}</span>
            </div>
          )}
          {changeRequests.length === 0 ? (
            <div className="p-6 bg-card rounded-2xl border border-border text-sm text-muted-foreground">
              Нема барања на чекање.
            </div>
          ) : (
            <div className="space-y-4">
              {changeRequests.map((r) => {
                const busy = decidingId === r.id
                const ch = r.changes || {}
                const cur = r.current || {}
                return (
                  <div key={r.id} className="bg-card rounded-2xl p-5 border border-border shadow-soft">
                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      <PenLine className="w-4 h-4 text-primary" />
                      <p className="text-sm font-bold text-dark">{r.mentor_name || 'Ментор'}</p>
                      <span className="text-sm text-muted-foreground">— {r.mentor_email}</span>
                      <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                        {r.kind === 'subject' ? (ch.type === 'change' ? 'Промена на предмет' : 'Нов предмет') : 'Промена на профил'}
                      </span>
                      <span className="text-xs text-muted-foreground ml-auto">{new Date(r.created_at).toLocaleString()}</span>
                    </div>

                    {r.kind === 'subject' ? (
                      <div className="text-sm text-dark space-y-1">
                        <p className="flex items-center gap-2 flex-wrap">
                          <span className="text-muted-foreground line-through">{cur.subject ? subjectLabel(cur.subject) : '–'}</span>
                          <ArrowRight className="w-4 h-4 text-muted-foreground" />
                          <b>{subjectLabel(ch.subject)}</b>
                          {ch.type !== 'change' && <span className="text-xs text-muted-foreground">(дополнително)</span>}
                        </p>
                        {ch.note && <p className="text-muted-foreground italic">„{ch.note}“</p>}
                      </div>
                    ) : (
                      <div className="grid gap-3">
                        {Object.keys(FIELD_LABELS).filter((k) => k in ch).map((k) => (
                          <div key={k} className="rounded-xl border border-border overflow-hidden">
                            <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground bg-background/50 border-b border-border">
                              {FIELD_LABELS[k]}
                            </p>
                            <div className="grid sm:grid-cols-2 text-sm">
                              <div className="px-3 py-2 text-muted-foreground whitespace-pre-line break-words sm:border-r border-border">
                                <span className="block text-[10px] font-bold uppercase text-red-500/80 mb-0.5">Досега</span>
                                {showValue(k, cur[k])}
                              </div>
                              <div className="px-3 py-2 text-dark whitespace-pre-line break-words bg-primary/5">
                                <span className="block text-[10px] font-bold uppercase text-primary mb-0.5">Ново</span>
                                {showValue(k, ch[k])}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-4 flex flex-col sm:flex-row gap-2 sm:items-center">
                      <input
                        value={notes[r.id] || ''}
                        onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                        maxLength={300}
                        placeholder="Порака до менторот (незадолжително, на пр. причина за одбивање)"
                        className="flex-1 rounded-xl border border-input bg-background px-4 py-2.5 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none"
                      />
                      <div className="flex gap-2 shrink-0">
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => decideChange(r, false)} className="gap-1.5 text-xs font-semibold">
                          <X className="w-3.5 h-3.5" />
                          Одбиј
                        </Button>
                        <Button size="sm" disabled={busy} onClick={() => decideChange(r, true)} className="gap-1.5 text-xs font-bold">
                          <Check className="w-3.5 h-3.5" />
                          {busy ? '…' : 'Одобри'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        )}

        {tab === 'team' && <AdminUsers onChanged={load} />}

      </main>
    </div>
  )
}
