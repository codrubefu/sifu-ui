import React from 'react';
import { Building2, CreditCard, Layers, Lock, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

type Credentials = {
  username: string;
  password: string;
};

type LoginViewProps = {
  credentials: Credentials;
  onChange: (field: keyof Credentials, value: string) => void;
  onSubmit: () => void;
  loading?: boolean;
  error?: string;
  organizationName?: string;
};

const inputClassName =
  'w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-4 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-500 hover:border-slate-400 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-600/20';

function SifuLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3" aria-label="Sifu.ro">
      <span className={compact ? 'brand-seal brand-seal-sm' : 'brand-seal'} aria-hidden="true">s</span>
      <span className={compact ? 'brand-wordmark brand-wordmark-sm' : 'brand-wordmark'} aria-hidden="true">sifu.</span>
    </div>
  );
}

export function LoginView({ credentials, onChange, onSubmit, loading = false, error, organizationName }: LoginViewProps) {
  const { t } = useTranslation();
  const organization = organizationName?.trim();

  const heroTitle = organization ? t('login.heroTitleOrganization', { organization }) : t('login.heroTitle');
  const heroDescription = organization ? t('login.heroDescriptionOrganization', { organization }) : t('login.heroDescription');
  const subtitle = organization ? t('login.subtitleOrganization', { organization }) : t('login.subtitle');
  const description = organization ? t('login.descriptionOrganization', { organization }) : t('login.description');

  const cards = [
    { icon: Building2, title: t('login.cardOrganization'), description: t('login.cardOrganizationDescription') },
    { icon: Layers, title: t('login.cardServices'), description: t('login.cardServicesDescription') },
    { icon: CreditCard, title: t('login.cardPayments'), description: t('login.cardPaymentsDescription') },
  ];

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-200 p-4 sm:p-6">
      <div className="grid w-full max-w-6xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl shadow-slate-900/15 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="hidden bg-gradient-to-br from-(--sidebar-bg) via-(--sidebar-bg-via) to-(--sidebar-bg-to) p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div>
            <SifuLogo />
            {organization ? (
              <p className="mt-16 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold text-white ring-1 ring-white/25">
                <Building2 className="h-4 w-4" aria-hidden="true" /> {organization}
              </p>
            ) : null}
            <h1 className="mt-8 text-4xl! font-semibold leading-tight text-white!">{heroTitle}</h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-white">{heroDescription}</p>
          </div>
          <div className="mt-16 grid grid-cols-1 gap-5 md:grid-cols-3">
            {cards.map(({ icon: Icon, title, description: cardDescription }) => (
              <div key={title} className="rounded-2xl border border-white/20 bg-white/10 p-5">
                <Icon className="h-5 w-5 text-white" aria-hidden="true" />
                <p className="mt-4 text-base font-semibold text-white">{title}</p>
                <p className="mt-2 text-sm text-white">{cardDescription}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="p-6 sm:p-8 md:p-12">
          <div className="mx-auto max-w-md">
            <div className="mb-8">
              <div className="mb-6 flex items-center gap-3 text-slate-900 lg:hidden">
                <SifuLogo compact />
                {organization ? <span className="truncate border-l border-slate-300 pl-3 text-sm font-semibold text-slate-700">{organization}</span> : null}
              </div>
              <p className="text-sm font-semibold text-indigo-700">{t('login.title')}</p>
              <h2 className="mt-3 text-3xl font-semibold text-slate-900">{subtitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
            </div>
            <form
              className="space-y-5"
              onSubmit={(e: React.FormEvent<HTMLFormElement>) => {
                e.preventDefault();
                onSubmit();
              }}
            >
              <div>
                <label htmlFor="login-email" className="mb-2 block text-sm font-medium text-slate-800">
                  {t('login.email')}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    value={credentials.username}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange('username', e.target.value)}
                    placeholder={t('login.emailPlaceholder')}
                    className={inputClassName}
                  />
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-800">
                    {t('login.password')}
                  </label>
                  <Link to="/forgot-password" className="rounded text-sm font-medium text-indigo-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/40">
                    {t('login.forgotPassword')}
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={credentials.password}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange('password', e.target.value)}
                    placeholder={t('login.passwordPlaceholder')}
                    className={inputClassName}
                  />
                </div>
              </div>
              {error ? (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                  {error}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-indigo-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-600/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? t('login.loading') : t('login.submit')}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
