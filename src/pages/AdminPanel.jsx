import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../context/LanguageContext.jsx'
import { supabase } from '../lib/supabase'
import ThemeToggle from '../components/Themetoggle.jsx'
import LanguageToggle from '../components/Languagetoggle.jsx'
import { Button } from '../components/ui/Button'
import LogoutButton from '../components/LogoutButton'
import { ShieldCheck, Check, X, UserPlus, AlertCircle, GraduationCap, Menu, X as CloseIcon } from 'lucide-react'

export default function AdminPanel() {
  const { t } = useLanguage()
  const [admins, setAdmins] = useState([])
  const [mentorApps, setMentorApps] = useState([])
  const [approvedMentors, setApprovedMentors] = useState([])
  const [newAdminEmail, setNewAdminEmail] = useState('')
  const [msg, setMsg] = useState(null)
  const [loading, setLoading] = useState(true)
  const [mobileOpen, setMobileOpen] = useState(false)

  const load = async () => {
    const [{ data: applications }, { data: adminList }, { data: approvedList }] = await Promise.all([
      supabase.from('mentor_applications').select('*').order('created_at', { ascending: false }),
      supabase.from('admin_emails').select('email, added_at').order('added_at'),
      supabase.from('approved_mentors').select('*'),
    ])
    setMentorApps(applications || [])
    setAdmins(adminList || [])
    setApprovedMentors(approvedList || [])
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

  const removeApprovedMentor = async (email) => {
    if (!confirm(`Are you sure you want to remove ${email} as an approved mentor? Their role will revert to student.`)) return

    const cleanEmail = email.trim()

    try {
      const { error } = await supabase.rpc('remove_approved_mentor', {
        target_email: cleanEmail
      })

      if (error) throw error

      await load()
    } catch (err) {
      console.error('Error removing approved mentor:', err)
      alert('Failed to remove mentor: ' + err.message)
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

  const setStatus = async (session, status) => {
    await supabase.from('sessions').update({ status }).eq('id', session.id)
    if (status === 'denied' && session.availability_id) {
      await supabase.from('availability').update({ is_booked: false }).eq('id', session.availability_id)
    }
    load()
  }

  const addAdmin = async (e) => {
    e.preventDefault()
    setMsg(null)
    const email = newAdminEmail.trim().toLowerCase()
    if (!email) return
    const { error } = await supabase.from('admin_emails').insert({ email })
    if (error) {
      setMsg({ type: 'error', text: error.message })
    } else {
      setMsg({ type: 'ok', text: `${email} can now sign in as an admin.` })
      setNewAdminEmail('')
      load()
    }
  }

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
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">

        {/* Mentor Applications Section */}
        <section className="mb-12">
          <h1 className="text-2xl md:text-3xl font-extrabold text-dark mb-6">
            {t('mentorApplications')}
          </h1>

          {loading ? (
            <p className="text-sm text-muted-foreground">{t('loading')}</p>
          ) : mentorApps.filter((a) => a.status === 'pending').length === 0 ? (
            <div className="p-6 bg-card rounded-2xl border border-border text-sm text-muted-foreground">
              {t('noPendingApplications')}
            </div>
          ) : (
            <div className="space-y-4">
              {mentorApps
                .filter((a) => a.status === 'pending')
                .map((a) => (
                  <div key={a.id} className="bg-card rounded-2xl p-5 border border-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1 break-words">
                      <p className="text-sm font-bold text-dark">
                        {a.full_name} — <span className="text-muted-foreground font-normal">{a.email}</span> — <span className="text-muted-foreground font-normal">{a.phone}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(a.created_at).toLocaleString()}
                      </p>
                      {a.education_detail && (
                        <p className="text-xs text-dark/80 pt-1">
                          <span className="font-semibold">Образование:</span> {a.education_detail}
                        </p>
                      )}
                      {a.subject && (
                        <p className="text-xs text-dark/80">
                          <span className="font-semibold">Предмет:</span> {a.subject}
                        </p>
                      )}
                      {a.weekly_availability && (
                        <p className="text-xs text-dark/80">
                          <span className="font-semibold">Достапност:</span> {a.weekly_availability}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => decideApplication(a, 'accepted')}
                        className="gap-1.5 text-xs font-bold"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {t('accept')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => decideApplication(a, 'denied')}
                        className="gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-3.5 h-3.5" />
                        {t('deny')}
                      </Button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>

        {/* Approved Mentors Management Section */}
        <section className="mb-12">
          <h2 className="text-2xl font-extrabold text-dark mb-4">
            Approved Mentors
          </h2>

          <div className="bg-card rounded-2xl p-6 border border-border shadow-soft max-w-xl">
            {approvedMentors.length === 0 ? (
              <p className="text-sm text-muted-foreground">No approved mentors found.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {approvedMentors.map((m) => (
                  <li key={m.email} className="flex items-center justify-between text-dark font-medium bg-background/50 p-2.5 rounded-xl border border-border">
                    <div className="flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-primary" />
                      <div>
                        <span>{m.email}</span>
                        {m.subject && <span className="block text-xs text-muted-foreground">Subject: {m.subject}</span>}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => removeApprovedMentor(m.email)}
                      className="h-7 w-7 p-0 text-red-500 hover:text-red-600 hover:bg-red-500/10 border-red-500/20 rounded-lg"
                      title="Remove mentor"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Admins Management Section */}
        <section>
          <h2 className="text-2xl font-extrabold text-dark mb-4">
            {t('admins')}
          </h2>

          <div className="bg-card rounded-2xl p-6 border border-border shadow-soft max-w-xl">
            <ul className="space-y-2 mb-6 text-sm">
              {admins.map((a) => (
                <li key={a.email} className="flex items-center gap-2 text-dark font-medium">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  <span>{a.email}</span>
                </li>
              ))}
            </ul>

            <form onSubmit={addAdmin} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="new-admin@example.com"
                required
                className="w-full rounded-xl border border-input bg-background px-4 py-2.5 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all flex-1"
              />
              <Button type="submit" variant="default" size="sm" className="w-full sm:w-auto gap-1.5 font-bold">
                <UserPlus className="w-4 h-4" />
                Add admin
              </Button>
            </form>

            {msg && (
              <div className={`p-3 mt-4 rounded-xl text-xs flex items-center gap-2 ${
                msg.type === 'error'
                  ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                  : 'bg-primary/10 text-primary border border-primary/20'
              }`}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{msg.text}</span>
              </div>
            )}

            <p className="text-xs text-muted-foreground mt-4">
              {t('adminNote')}
            </p>
          </div>
        </section>

      </main>
    </div>
  )
}
