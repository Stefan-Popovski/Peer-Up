import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle, ShieldCheck } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { useLanguage } from '../context/LanguageContext'

export function PeerUpAdvantagesPage() {
  const { t, language } = useLanguage()
  const isMk = language !== 'en'

  const comparisons = useMemo(() => [
    {
      feature: isMk ? 'Пристап на предавање' : 'Teaching approach',
      peerUp: isMk ? 'Другарски и разбирлив јазик, без страв од погрешни одговори' : 'Friendly, relatable language with zero fear of wrong answers',
      traditional: isMk ? 'Често строг, авторитетен и формален пристап' : 'Often strict, authoritative, and formal approach',
    },
    {
      feature: isMk ? 'Локација' : 'Location',
      peerUp: isMk ? '100% онлајн, учи од твојата соба или каде и да си' : '100% online, learn from your room or anywhere you are',
      traditional: isMk ? 'Патување до наставникот, губење време во сообраќај, недостапност надвор од Скопје' : 'Commuting to the tutor, wasted time in traffic, not available outside of Skopje',
    },
    {
      feature: isMk ? 'Флексибилност' : 'Flexibility',
      peerUp: isMk ? 'Закажуваш кога тебе ти одговара, менуваш ментор во секое време' : 'Book whenever it fits you, switch mentors anytime',
      traditional: isMk ? 'Фиксни термини кои тешко се менуваат' : 'Rigid slots that are difficult to reschedule',
    },
  ], [isMk])

  return (
    <div className="min-h-screen pt-24 pb-20">
      <section className="py-16 bg-gradient-to-b from-primary/10 via-background to-background">
        <div className="container mx-auto px-4 sm:px-6 text-center">
          <Link to="/kako-raboti" className="inline-flex items-center gap-2 text-primary font-semibold mb-8">
            <ArrowLeft className="w-4 h-4" />
            {isMk ? 'Назад кон Како работи' : 'Back to How it works'}
          </Link>
          <h1 className="text-4xl md:text-6xl font-extrabold text-dark mb-6 leading-tight max-w-4xl mx-auto">
            {t('howAdvantageTitle')}
          </h1>
          <p className="text-muted-foreground text-lg md:text-xl max-w-2xl mx-auto leading-relaxed">
            {t('howAdvantageSubtitle')}
          </p>
        </div>
      </section>

      <section className="py-16 bg-muted/40 border-y border-border">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl">
          <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-card">
            <div className="grid grid-cols-1 md:grid-cols-3 bg-muted p-4 md:p-6 text-sm font-bold text-dark border-b border-border">
              <div className="hidden md:block">{t('howColFeature')}</div>
              <div className="text-primary flex items-center gap-2">
                <img src="/logo.svg" alt="" className="h-5 w-5 object-contain" />
                <span>{t('howColPeerUp')}</span>
              </div>
              <div className="text-muted-foreground hidden md:block">{t('howColTraditional')}</div>
            </div>

            <div className="divide-y divide-border">
            {comparisons.map((comparison) => (
              <div key={comparison.feature} className="grid grid-cols-1 md:grid-cols-3 p-4 md:p-6 gap-2 md:gap-4 text-sm">
                <div className="font-semibold text-dark md:font-medium">{comparison.feature}</div>
                <div className="text-dark bg-primary/5 md:bg-transparent p-3 md:p-0 rounded-xl md:rounded-none">
                  <span className="md:hidden text-xs font-bold text-primary block mb-1">PeerUp:</span>
                  <span className="flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 text-green shrink-0 mt-0.5" />
                    <span>{comparison.peerUp}</span>
                  </span>
                </div>
                <div className="text-muted-foreground p-3 md:p-0 bg-muted/40 md:bg-transparent rounded-xl md:rounded-none">
                  <span className="md:hidden text-xs font-bold text-muted-foreground block mb-1">{isMk ? 'Традиционално:' : 'Traditional:'}</span>
                  {comparison.traditional}
                </div>
              </div>
            ))}
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 container mx-auto px-4 sm:px-6 max-w-4xl">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-primary/15 text-primary flex items-center justify-center mx-auto mb-6 border border-primary/30">
            <ShieldCheck className="w-9 h-9" />
          </div>
          <h2 className="text-2xl md:text-3xl font-bold text-dark mb-4">{t('howGuaranteeTitle')}</h2>
          <p className="text-muted-foreground text-base max-w-2xl mx-auto mb-8 leading-relaxed">{t('howGuaranteeDesc')}</p>
          <div className="flex flex-wrap gap-4 justify-center">
            <Link to="/mentori"><Button variant="default" size="lg">{t('howChooseMentorBtn')}</Button></Link>
          </div>
        </div>
      </section>
    </div>
  )
}
