import { Activity, BellRing, Check, Clock3, Globe2, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Logo } from '../components/ui'
import { useI18n } from '../i18n'
import { api } from '../services/api'
import { useAuth } from '../hooks/useAuth'

export function Landing() {
  const { t, locale, setLocale } = useI18n(),
    { user } = useAuth()
  const { data } = useQuery({
    queryKey: ['config'],
    queryFn: () => api<{ github_url: string }>('/config'),
  })
  return (
    <div className="landing">
      <nav className="landing-nav">
        <Logo />
        <div className="landing-links">
          <a href="#features">{t('features')}</a>
          <a href="#how">{t('howItWorks')}</a>
          <a href="#privacy">{t('privacy')}</a>
        </div>
        <div className="nav-buttons">
          <button
            className="language-toggle"
            onClick={() => setLocale(locale === 'en' ? 'ru' : 'en')}
            aria-label={t('language')}
          >
            <Globe2 size={15} />
            {locale.toUpperCase()}
          </button>
          <Link className="sign-in" to="/login">
            {t('signIn')}
          </Link>
          <Link className="button primary small" to={user ? '/app' : '/register'}>
            {t(user ? 'overview' : 'getStarted')}
          </Link>
        </div>
      </nav>
      <section className="hero">
        <div className="eyebrow">
          <span className="mini-pulse" />
          {t('builtFor')}
        </div>
        <h1>{t('tagline')}</h1>
        <p>{t('heroText')}</p>
        <div className="hero-buttons">
          <Link className="button primary large" to={user ? '/app' : '/register'}>
            {t('getStarted')}
          </Link>
          <a className="button large" href="#how">
            {t('howItWorks')}
          </a>
        </div>
        <div className="hero-note">
          <Check size={14} />
          {t('noFake')}
        </div>
        <div className="product-preview">
          <div className="preview-top">
            <div className="window-dots">
              <i />
              <i />
              <i />
            </div>
            <span>pulse / {t('overview').toLowerCase()}</span>
            <ShieldCheck size={14} />
          </div>
          <div className="preview-content">
            <div className="preview-heading">
              <div>
                <span className="muted">{t('exampleName')}</span>
                <h3>{t('operational')}</h3>
              </div>
              <span className="badge up">
                <span />
                {t('UP')}
              </span>
            </div>
            <div className="example-metrics">
              <div>
                <small>{t('uptime')}</small>
                <strong>
                  99.98<span>%</span>
                </strong>
              </div>
              <div>
                <small>{t('avgResponse')}</small>
                <strong>
                  184 <span>ms</span>
                </strong>
              </div>
              <div>
                <small>{t('interval')}</small>
                <strong>
                  5 <span>{t('minute')}</span>
                </strong>
              </div>
            </div>
            <div className="sample-chart" aria-label={t('sampleLatency')}>
              <svg viewBox="0 0 800 140" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="sample" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#22c55e" stopOpacity=".18" />
                    <stop offset="1" stopColor="#22c55e" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 100 L25 95 50 105 75 78 100 90 125 88 150 96 175 70 200 80 225 72 250 76 275 91 300 81 325 85 350 50 375 64 400 55 425 75 450 69 475 80 500 61 525 78 550 70 575 50 600 55 625 68 650 55 675 62 700 43 725 53 750 48 775 60 800 44 V140 H0Z"
                  fill="url(#sample)"
                />
                <path
                  d="M0 100 L25 95 50 105 75 78 100 90 125 88 150 96 175 70 200 80 225 72 250 76 275 91 300 81 325 85 350 50 375 64 400 55 425 75 450 69 475 80 500 61 525 78 550 70 575 50 600 55 625 68 650 55 675 62 700 43 725 53 750 48 775 60 800 44"
                  fill="none"
                  stroke="#22c55e"
                  strokeWidth="2"
                />
              </svg>
            </div>
            <div className="sample-bars">
              {Array.from({ length: 70 }, (_, i) => (
                <span key={i} className={i === 46 ? 'sample-fail' : ''} />
              ))}
            </div>
            <p className="example-label">{t('example')}</p>
          </div>
        </div>
      </section>
      <section className="marketing-section" id="features">
        <span className="section-label">PULSE / {t('features')}</span>
        <h2>{t('realChecks')}</h2>
        <div className="feature-grid">
          {(
            [
              { icon: Activity, title: 'featureChecks', text: 'featureChecksText' },
              { icon: Clock3, title: 'featureHistory', text: 'featureHistoryText' },
              { icon: BellRing, title: 'featureAlerts', text: 'featureAlertsText' },
            ] as const
          ).map(({ icon: Icon, title, text }) => (
            <article key={title}>
              <div className="feature-icon">
                <Icon size={22} />
              </div>
              <h3>{t(title)}</h3>
              <p>{t(text)}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="marketing-section how-section" id="how">
        <div>
          <span className="section-label">PULSE / {t('howItWorks')}</span>
          <h2>{t('howTitle')}</h2>
          <div className="large-pulse">
            <Activity strokeWidth={1} />
          </div>
        </div>
        <div className="steps">
          {(['step1', 'step2', 'step3'] as const).map((key, index) => (
            <article key={key}>
              <span>
                <Check size={16} />
              </span>
              <div>
                <h3>{t(key)}</h3>
                <p>{t((['step1Text', 'step2Text', 'step3Text'] as const)[index])}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="privacy-section" id="privacy">
        <ShieldCheck size={28} />
        <div>
          <h3>{t('privacyTitle')}</h3>
          <p>{t('privacyText')}</p>
        </div>
      </section>
      <section className="cta">
        <h2>{t('readyTitle')}</h2>
        <Link className="button primary large" to={user ? '/app' : '/register'}>
          {t('getStarted')}
        </Link>
      </section>
      <footer className="landing-footer">
        <Logo />
        <span>{t('footerText')}</span>
        {data?.github_url && /^https:\/\/github.com\//.test(data.github_url) && (
          <a href={data.github_url} rel="noreferrer" target="_blank">
            GitHub
          </a>
        )}
        <span className="copyright">© {new Date().getFullYear()} Pulse · MIT</span>
      </footer>
    </div>
  )
}
