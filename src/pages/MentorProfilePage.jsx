import { useState, useEffect } from 'react'
import { useParams, Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Award, BookOpen, CalendarDays, CheckCircle2, GraduationCap, MessageSquareQuote, Star, Users, Video,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { BookingModal } from '../components/mentor/BookingModal'
import { useLanguage } from '../context/LanguageContext'
import { formatPrice } from '../lib/price'
import { subjectLabel } from '../lib/subjects'
import { loadMentorPage } from '../lib/mentorPublic'

const MONTHS_MK = ['јануари', 'февруари', 'март', 'април', 'мај', 'јуни', 'јули', 'август', 'септември', 'октомври', 'ноември', 'декември']
const LEVEL_MK = { Beginner: 'Почетник', Intermediate: 'Средно ниво', Advanced: 'Напредно' }

function monthYear(iso, isMk) {
  if (!iso) return null
  const d = new Date(iso)
  return isMk ? `${MONTHS_MK[d.getMonth()]} ${d.getFullYear()}` : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

function Stars({ value, size = 'w-4 h-4' }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`${size} ${i <= Math.round(value) ? 'text-accent fill-accent' : 'text-muted-foreground/30'}`} />
      ))}
    </span>
  )
}

export function MentorProfilePage() {
  const { slug } = useParams()
  const { t, language } = useLanguage()
  const isMk = language !== 'en'

  const [mentor, setMentor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [searchParams] = useSearchParams()
  // ?book=1 (coming back after sign in) opens the booking window right away.
  const [bookingOpen, setBookingOpen] = useState(searchParams.get('book') === '1')

  useEffect(() => {
    let alive = true
    setLoading(true)
    loadMentorPage(slug)
      .then((m) => alive && setMentor(m))
      .catch(() => alive && setMentor(null))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [slug])

  useEffect(() => {
    if (loading) return
    document.title = mentor
      ? `${mentor.name} | PeerUp`
      : isMk ? 'Ментор не е пронајден | PeerUp' : 'Mentor not found | PeerUp'
  }, [mentor, isMk, loading])

  if (loading) {
    return (
      <div className="min-h-screen pt-32 pb-20 container mx-auto px-4 text-center text-muted-foreground animate-pulse">
        {t('loading')}
      </div>
    )
  }

  if (!mentor) {
    return (
      <div className="min-h-screen pt-32 pb-20 container mx-auto px-4 text-center max-w-md">
        <h2 className="text-2xl font-bold text-dark mb-2">
          {isMk ? 'Менторот не е пронајден' : 'Mentor not found'}
        </h2>
        <p className="text-muted-foreground text-sm mb-6 leading-relaxed">
          {isMk
            ? 'Профилот што го барате не постои или е деактивиран.'
            : 'The profile you are looking for does not exist or has been deactivated.'}
        </p>
        <Link to="/mentori">
          <Button variant="default">{isMk ? 'Назад кон сите ментори' : 'Back to all mentors'}</Button>
        </Link>
      </div>
    )
  }

  const firstName = mentor.name.split(/\s+/)[0]
  const achievements = mentor.achievements.split('\n').map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean)
  const since = monthYear(mentor.mentorSince, isMk)

  const stats = [
    { icon: CheckCircle2, value: mentor.lessonsDone ?? 0, label: isMk ? 'одржани часови' : 'lessons held' },
    { icon: Users, value: mentor.students ?? 0, label: isMk ? 'ученици' : 'students' },
    {
      icon: Star,
      value: mentor.reviews > 0 ? mentor.rating.toFixed(1) : '–',
      label: mentor.reviews > 0
        ? (isMk ? `оцена (${mentor.reviews})` : `rating (${mentor.reviews})`)
        : (isMk ? 'сè уште нема оцени' : 'no reviews yet'),
    },
    ...(since ? [{ icon: CalendarDays, value: since.charAt(0).toUpperCase() + since.slice(1), label: isMk ? 'ментор од' : 'mentor since', small: true }] : []),
  ]

  const bookingPanel = (
    <div className="lg:sticky lg:top-28 rounded-3xl border border-border bg-card p-6 shadow-soft">
      <p className="text-3xl font-extrabold text-dark leading-none">{formatPrice(mentor.price, isMk)}</p>
      <p className="text-sm text-muted-foreground mt-1">{isMk ? 'за час од 60 минути' : 'per 60-minute lesson'}</p>
      <Button className="w-full mt-5" size="lg" onClick={() => setBookingOpen(true)}>
        {isMk ? 'Закажи час' : 'Book a lesson'}
      </Button>
      <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
        <li className="flex items-center gap-2"><Video className="w-4 h-4 text-primary shrink-0" />{isMk ? 'Онлајн на Google Meet' : 'Online on Google Meet'}</li>
        <li className="flex items-center gap-2"><CalendarDays className="w-4 h-4 text-primary shrink-0" />
          {mentor.freeSlots > 0
            ? (isMk ? `${mentor.freeSlots} слободни термини` : `${mentor.freeSlots} free times`)
            : (isMk ? 'Нема слободни термини во моментов' : 'No free times right now')}
        </li>
        <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-primary shrink-0" />{isMk ? 'Потврда веднаш по закажувањето' : 'Confirmed right after booking'}</li>
      </ul>
    </div>
  )

  return (
    <div className="min-h-screen pt-24 pb-20">
      <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
        <Link
          to="/mentori"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-dark font-medium mb-8 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {isMk ? 'Назад кон сите ментори' : 'Back to all mentors'}
        </Link>

        <div className="grid lg:grid-cols-[1fr_320px] gap-10 lg:gap-14 items-start">
          <div className="min-w-0">
            {/* Hero */}
            <header className="flex flex-col sm:flex-row sm:items-center gap-6">
              <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-[2rem] gradient-primary flex items-center justify-center text-6xl shrink-0 shadow-lg">
                {mentor.avatar}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {mentor.subjects.map((s) => (
                    <span key={s} className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold">
                      {subjectLabel(s, isMk)}
                    </span>
                  ))}
                  {mentor.level && (
                    <span className="px-3 py-1 rounded-full bg-muted text-dark text-xs font-semibold">
                      {isMk ? (LEVEL_MK[mentor.level] || mentor.level) : mentor.level}
                    </span>
                  )}
                </div>
                <h1 className="text-4xl sm:text-5xl font-extrabold text-dark tracking-tight">{mentor.name}</h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-sm">
                  {mentor.reviews > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Stars value={mentor.rating} />
                      <strong className="text-dark">{mentor.rating.toFixed(1)}</strong>
                      <span className="text-muted-foreground">({mentor.reviews})</span>
                    </span>
                  ) : (
                    <span className="text-primary font-semibold">{isMk ? 'Нов ментор' : 'New mentor'}</span>
                  )}
                  <span className={`inline-flex items-center gap-1.5 font-semibold ${mentor.available ? 'text-green' : 'text-muted-foreground'}`}>
                    <span className={`w-2 h-2 rounded-full ${mentor.available ? 'bg-green' : 'bg-muted-foreground'}`} />
                    {mentor.available
                      ? (isMk ? 'Достапен за нови часови' : 'Available for new lessons')
                      : (isMk ? 'Моментално нема слободни термини' : 'No free times right now')}
                  </span>
                </div>
              </div>
            </header>

            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-6 mt-10 py-6 border-y border-border">
              {stats.map(({ icon: Icon, value, label, small }) => (
                <div key={label} className="flex flex-col items-center sm:items-start text-center sm:text-left px-2 sm:border-l first:border-l-0 border-border sm:pl-5 first:pl-0">
                  <Icon className="w-5 h-5 text-primary mb-2" />
                  <p className={`${small ? 'text-lg' : 'text-3xl'} font-extrabold text-dark leading-tight`}>{value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
                </div>
              ))}
            </div>

            {/* Booking panel on small screens */}
            <div className="lg:hidden mt-8">{bookingPanel}</div>

            {/* About */}
            <section className="mt-10">
              <h2 className="text-xl font-extrabold text-dark mb-3 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-primary" />
                {isMk ? `За ${firstName}` : `About ${firstName}`}
              </h2>
              <p className="text-base text-dark/80 leading-relaxed whitespace-pre-line">
                {mentor.bio || (isMk ? 'Менторот сè уште нема напишано опис.' : 'This mentor hasn’t written a description yet.')}
              </p>
            </section>

            {/* Achievements */}
            {achievements.length > 0 && (
              <section className="mt-10">
                <h2 className="text-xl font-extrabold text-dark mb-4 flex items-center gap-2">
                  <Award className="w-5 h-5 text-primary" />
                  {isMk ? 'Награди и достигнувања' : 'Awards & achievements'}
                </h2>
                <ul className="space-y-3">
                  {achievements.map((a, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="w-8 h-8 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
                        <Award className="w-4 h-4" />
                      </span>
                      <span className="text-dark/90 pt-1">{a}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Education */}
            {mentor.education && (
              <section className="mt-10">
                <h2 className="text-xl font-extrabold text-dark mb-3 flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-primary" />
                  {isMk ? 'Образование' : 'Education'}
                </h2>
                <p className="text-dark/80 leading-relaxed whitespace-pre-line">{mentor.education}</p>
              </section>
            )}

            {/* Reviews */}
            <section className="mt-12 pt-10 border-t border-border">
              <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
                <h2 className="text-xl font-extrabold text-dark flex items-center gap-2">
                  <MessageSquareQuote className="w-5 h-5 text-primary" />
                  {isMk ? 'Оценки од ученици' : 'Student reviews'}
                </h2>
                {mentor.reviews > 0 && (
                  <span className="inline-flex items-center gap-2 text-sm">
                    <Stars value={mentor.rating} />
                    <strong className="text-dark">{mentor.rating.toFixed(1)}</strong>
                    <span className="text-muted-foreground">{isMk ? `од ${mentor.reviews} оценки` : `from ${mentor.reviews} reviews`}</span>
                  </span>
                )}
              </div>

              {mentor.reviewList.length === 0 ? (
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {isMk
                    ? `Сè уште нема оценки. Само ученици кои имале час со ${firstName} можат да остават оценка, по завршувањето на часот.`
                    : `No reviews yet. Only students who had a lesson with ${firstName} can leave one, after the lesson.`}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {mentor.reviewList.map((r) => (
                    <li key={r.id} className="py-5 first:pt-0">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="w-9 h-9 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center">
                          {(r.student || '?').charAt(0).toUpperCase()}
                        </span>
                        <div>
                          <p className="text-sm font-bold text-dark">{r.student}</p>
                          <p className="text-xs text-muted-foreground">{monthYear(r.created_at, isMk)}</p>
                        </div>
                        <span className="ml-auto"><Stars value={r.rating} size="w-3.5 h-3.5" /></span>
                      </div>
                      {r.comment && <p className="text-dark/80 leading-relaxed pl-12">{r.comment}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Booking panel on large screens */}
          <aside className="hidden lg:block">{bookingPanel}</aside>
        </div>
      </div>

      {bookingOpen && (
        <BookingModal isOpen={bookingOpen} mentor={mentor} onClose={() => setBookingOpen(false)} />
      )}
    </div>
  )
}
