import { ArrowDownLeft, ArrowUpRight, ShieldCheck, Sparkles, WalletCards } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/ui/Logo';
import { Money } from '@/components/ui/Money';
import { useMoney } from '@/hooks/useMoney';

const bars = [38, 54, 44, 66, 58, 78, 70, 88, 76, 96];

export function AuthArtwork() {
  const { t } = useTranslation();
  const { formatNumber } = useMoney();

  return (
    <section className="relative hidden min-h-screen overflow-hidden bg-primary-gradient px-10 py-8 text-white lg:flex lg:flex-col lg:justify-between xl:px-14 xl:py-14">
      <div className="absolute inset-0 bg-mesh opacity-80" aria-hidden="true" />
      <div
        className="animate-art-drift-a absolute -right-28 top-20 h-96 w-96 rounded-full bg-fuchsia-300/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="animate-art-drift-b absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-sky-300/15 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative z-10">
        <Logo className="[&_span]:text-white [&_span]:text-white" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-lg py-6 xl:py-10">
        <div className="animate-auth-fade">
          <span className="inline-flex items-center gap-2 rounded-pill border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t('auth.artworkEyebrow')}
          </span>
          <h2 className="mt-5 text-4xl font-bold leading-[1.1] tracking-[-0.04em] xl:text-5xl">
            {t('auth.artworkTitle')}
          </h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-indigo-100">
            {t('auth.artworkDescription')}
          </p>
        </div>

        <div className="animate-auth-rise relative mt-8 xl:mt-10">
          <div className="rounded-[1.75rem] border border-white/20 bg-white/15 p-5 shadow-elevated backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
                  <WalletCards className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs text-indigo-100">{t('auth.totalBalance')}</p>
                  <Money
                    amountMinor={12_480_000}
                    currency="IDR"
                    convert={false}
                    animate={false}
                    className="text-lg font-bold"
                  />
                </div>
              </div>
              <span className="rounded-pill bg-income-400/20 px-2.5 py-1 text-xs font-semibold text-emerald-100">
                +{formatNumber(8.4, 1)}%
              </span>
            </div>
            <div className="mt-5 flex h-24 items-end gap-2 xl:h-28" aria-hidden="true">
              {bars.map((height, index) => (
                <div
                  key={index}
                  className="animate-art-bar flex-1 rounded-t-lg bg-white/25"
                  style={{ height: `${height}%`, animationDelay: `${0.35 + index * 0.045}s` }}
                />
              ))}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/10 p-3">
                <p className="text-[11px] text-indigo-100">{t('auth.income')}</p>
                <Money
                  amountMinor={4_250_000}
                  currency="IDR"
                  convert={false}
                  showPositiveSign
                  animate={false}
                  className="mt-1 text-sm font-bold"
                />
              </div>
              <div className="rounded-2xl bg-white/10 p-3">
                <p className="text-[11px] text-indigo-100">{t('auth.expenses')}</p>
                <Money
                  amountMinor={-2_130_000}
                  currency="IDR"
                  convert={false}
                  animate={false}
                  className="mt-1 text-sm font-bold"
                />
              </div>
            </div>
          </div>

          <div
            className="animate-art-float absolute -left-8 top-20 flex items-center gap-3 rounded-2xl border border-white/30 bg-white p-3 pr-5 text-slate-900 shadow-elevated"
            style={{ animationDelay: '0.2s' }}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-income-50 text-income-700">
              <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] text-slate-500">{t('auth.income')}</p>
              <Money
                amountMinor={850_000}
                currency="IDR"
                convert={false}
                showPositiveSign
                animate={false}
                className="text-xs font-bold"
              />
            </div>
          </div>
          <div
            className="animate-art-float absolute -right-6 bottom-16 flex items-center gap-3 rounded-2xl border border-white/30 bg-white p-3 pr-5 text-slate-900 shadow-elevated"
            style={{ animationDelay: '1.1s' }}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-expense-50 text-expense-500">
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] text-slate-500">{t('auth.expenses')}</p>
              <Money
                amountMinor={-320_000}
                currency="IDR"
                convert={false}
                animate={false}
                className="text-xs font-bold"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="relative z-10 hidden items-center gap-2 text-sm text-indigo-100 xl:flex">
        <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
        {t('auth.localFirstDescription')}
      </div>
    </section>
  );
}
