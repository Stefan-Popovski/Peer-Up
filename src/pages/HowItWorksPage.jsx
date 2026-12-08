import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Search, Calendar, Video, Trophy, CheckCircle, Sparkles, ArrowRight } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { useLanguage } from '../context/LanguageContext'

export function HowItWorksPage() {
  const { t, language } = useLanguage()
  const isMk = language !== 'en'

  const steps = useMemo(() => [
    {
      num: '01',
      icon: Search,
      title: isMk ? 'Пребарај и избери ментор' : 'Search & choose a mentor',
      description: isMk
        ? 'Избери го предметот што ти задава потешкотии (Математика, Физика, Хемија, Јазици, Програмирање итн.). Прегледај ги верификуваните ментори, нивните натпреварувачки успеси и оценки од други ученици.'
        : 'Choose the subject you need help with (Math, Physics, Chemistry, Languages, Programming, etc.). Browse verified mentors, their competition achievements, and student ratings.',
      highlights: isMk
        ? ['Филтрирај според достапност', 'Провери натпреварувачки достигнувања', 'Реални рецензии од врсници']
        : ['Filter by availability', 'Check competition achievements', 'Real reviews from peers'],
    },
    {
      num: '02',
      icon: Calendar,
      title: isMk ? 'Закажи термин според твој распоред' : 'Schedule a time that fits your calendar',
      description: isMk
        ? 'Избери датум и време кои најмногу ти одговараат. Без фиксни неделни обврски — можеш да закажеш часови за подготовка за контролна, натпревар или редовно неделно вежбање.'
        : 'Choose the date and time that work best for you. No rigid weekly lock-in — schedule sessions for exam prep, competitions, or regular practice.',
      highlights: isMk
        ? ['Флексибилни сесии од 60 минути', 'Инстантна потврда на е-пошта', 'Лесно презакажување при потреба']
        : ['Flexible 60-minute sessions', 'Instant email confirmation', 'Easy rescheduling when needed'],
    },
    {
      num: '03',
      icon: Video,
      title: isMk ? 'Учи онлајн од удобноста на твојот дом' : 'Learn online from the comfort of home',
      description: isMk
        ? 'Часовите ќе се одвиваат 100% онлајн преку Google Meet. Ќе користите споделување екран и интерактивна дигитална табла за заедничко решавање задачи, без губење време и пари на патување низ градот.'
        : 'Lessons will take place 100% online via Google Meet. You will use screen sharing and interactive digital whiteboards to solve problems together, without wasting time and money commuting across the city.',
      highlights: isMk
        ? ['Без патување и гужви', 'Интерактивна виртуелна табла', 'Директно прашување без срам']
        : ['No travel or commuting', 'Interactive virtual whiteboard', 'Direct questions without hesitation'],
    },
    {
      num: '04',
      icon: Trophy,
      title: isMk ? 'Постигни ги твоите академски цели' : 'Achieve your academic goals',
      description: isMk
        ? 'Гледај како твоите оценки и самодоверба растат! Твојот ментор ќе ти помогне не само со моменталните задачи, туку и ќе те научи како поефикасно да учиш и да размислуваш самостојно.'
        : 'Watch your grades and confidence grow! Your mentor helps not only with current homework, but also teaches you how to study effectively and think independently.',
      highlights: isMk
        ? ['Подобрен успех', 'Подготовка за натпревари и тестови', 'Развивање критичко размислување']
        : ['Improved academic performance', 'Preparation for competitions & finals', 'Developing critical thinking'],
    },
  ], [isMk])

  return (
    <div className="min-h-screen pt-24 pb-20">
      {/* Header Banner */}
      <section className="relative overflow-hidden py-16 bg-gradient-to-b from-primary/10 via-background to-background">
        <div className="container mx-auto px-4 sm:px-6 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/15 text-primary text-sm font-semibold mb-6 border border-primary/20">
            <Sparkles className="w-4 h-4 text-accent" />
            <span>{t('howBadge')}</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold text-dark mb-6 leading-tight max-w-4xl mx-auto">
            {t('howTitle')}{' '}
            <span className="text-gradient">{t('howTitleHighlight')}</span>
          </h1>
          <p className="text-muted-foreground text-lg md:text-xl max-w-2xl mx-auto mb-8 leading-relaxed">
            {t('howSubtitle')}
          </p>
          <div className="flex flex-wrap gap-4 justify-center">
            <Link to="/mentori">
              <Button variant="hero" size="lg" className="shadow-lg shadow-primary/25">
                {t('howFindMentorBtn')}
                <ArrowRight className="w-5 h-5 ml-1" />
              </Button>
            </Link>
            <Link to="/predmeti">
              <Button variant="heroOutline" size="lg">
                {t('howExploreSubjectsBtn')}
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* 4 Steps Section */}
      <section className="py-20 container mx-auto px-4 sm:px-6">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-dark mb-4">
            {t('howStepsTitle')}
          </h2>
          <p className="text-muted-foreground text-lg">
            {t('howStepsSubtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
          {steps.map((step) => {
            const Icon = step.icon
            return (
              <div
                key={step.num}
                className="bg-card rounded-3xl p-8 shadow-card border border-border hover:shadow-hover transition-all duration-300 relative group"
              >
                <div className="flex items-center justify-between mb-6">
                  <div className="w-14 h-14 rounded-2xl gradient-primary flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform">
                    <Icon className="w-7 h-7" />
                  </div>
                  <span className="text-3xl font-black text-muted-foreground/30">
                    {step.num}
                  </span>
                </div>
                <h3 className="text-xl font-bold text-dark mb-3">
                  {step.title}
                </h3>
                <p className="text-muted-foreground text-sm leading-relaxed mb-6">
                  {step.description}
                </p>
                <ul className="space-y-2 border-t border-border pt-4">
                  {step.highlights.map((h, i) => (
                    <li key={i} className="flex items-center gap-2 text-xs font-semibold text-dark">
                      <CheckCircle className="w-4 h-4 text-green shrink-0" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </section>

      <section className="pb-20 container mx-auto px-4 sm:px-6">
        <div className="rounded-3xl border border-primary/20 bg-primary/5 p-8 text-center">
          <h2 className="text-2xl md:text-3xl font-bold text-dark mb-3">
            {t('howAdvantageTitle')}
          </h2>
          <p className="text-muted-foreground max-w-2xl mx-auto mb-6">
            {t('howAdvantageSubtitle')}
          </p>
          <Link to="/prednosti">
            <Button variant="heroOutline" size="lg">
              {isMk ? 'Дознај повеќе' : 'Learn more'}
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </Link>
        </div>
      </section>

    </div>
  )
}
