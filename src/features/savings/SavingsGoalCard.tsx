import { useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Archive,
  CalendarDays,
  Check,
  ChevronDown,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  Trash2,
  Wallet as WalletIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Money } from '@/components/ui/Money';
import { useMoney } from '@/hooks/useMoney';
import type { SavingsGoal, SavingsGoalContribution, Wallet } from '@/types';
import { walletLabel } from '@/features/planning-shared/planning-utils';

interface SavingsGoalCardProps {
  goal: SavingsGoal;
  currentAmountMinor: number;
  contributions: readonly SavingsGoalContribution[];
  wallets: readonly Wallet[];
  updating?: boolean;
  onEdit: () => void;
  onAddContribution: () => void;
  onArchive: () => void;
  onComplete: () => void;
  onReopen: () => void;
  onRestore: () => void;
  onDeleteContribution: (contribution: SavingsGoalContribution) => void;
}

function safeColor(value: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#6366f1';
}

export function SavingsGoalCard({
  goal,
  currentAmountMinor,
  contributions,
  wallets,
  updating = false,
  onEdit,
  onAddContribution,
  onArchive,
  onComplete,
  onReopen,
  onRestore,
  onDeleteContribution,
}: SavingsGoalCardProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const reduceMotion = useReducedMotion();
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyId = useId();
  const wallet = wallets.find((item) => item.id === goal.walletId);
  const remainingMinor = Math.max(0, goal.targetAmountMinor - currentAmountMinor);
  const exactProgress =
    goal.targetAmountMinor > 0 ? currentAmountMinor / goal.targetAmountMinor : 0;
  const progress = Math.max(0, Math.min(1, exactProgress));
  const percent = Math.round(exactProgress * 100);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const ringColor = safeColor(goal.color);

  return (
    <Card className="h-full min-w-0 p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
          style={{ backgroundColor: `${ringColor}18`, color: ringColor }}
        >
          <PiggyBank className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="min-w-0 break-words text-base font-semibold text-content">
              {goal.name}
            </h2>
            <Badge
              variant={
                goal.status === 'completed'
                  ? 'success'
                  : goal.status === 'active'
                    ? 'primary'
                    : 'neutral'
              }
              size="sm"
              dot
            >
              {t(`savings.statuses.${goal.status}`)}
            </Badge>
          </div>
          {wallet && (
            <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-content-muted">
              <WalletIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{walletLabel(wallet, t)}</span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 flex min-w-0 flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
        <div className="relative h-32 w-32 shrink-0">
          <svg
            viewBox="0 0 120 120"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label={t('savings.progressLabel', { name: goal.name, percent })}
          >
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              strokeWidth="10"
              className="stroke-surface-muted"
            />
            <motion.circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{
                duration: reduceMotion ? 0 : 0.85,
                ease: [0.22, 1, 0.36, 1],
              }}
            />
          </svg>
          <div
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
            aria-hidden="true"
          >
            <span className="text-2xl font-bold tabular-nums text-content">{percent}%</span>
            <span className="mt-0.5 text-[11px] text-content-muted">{t('savings.saved')}</span>
          </div>
        </div>

        <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-4">
          <div className="min-w-0">
            <dt className="text-xs text-content-muted">{t('savings.current')}</dt>
            <dd className="mt-1">
              <Money
                amountMinor={currentAmountMinor}
                currency={goal.currency}
                className="max-w-full text-sm font-bold text-content [overflow-wrap:anywhere]"
              />
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-content-muted">{t('savings.target')}</dt>
            <dd className="mt-1">
              <Money
                amountMinor={goal.targetAmountMinor}
                currency={goal.currency}
                className="break-words text-sm font-semibold text-content"
              />
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-content-muted">{t('savings.remaining')}</dt>
            <dd className="mt-1">
              <Money
                amountMinor={remainingMinor}
                currency={goal.currency}
                className="break-words text-sm font-semibold text-content"
              />
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-content-muted">{t('savings.deadline')}</dt>
            <dd className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-content">
              <CalendarDays
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-content-muted"
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">
                {goal.targetDate
                  ? money.formatDate(`${goal.targetDate}T12:00:00`, { dateStyle: 'medium' })
                  : t('savings.noDeadline')}
              </span>
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        {goal.status === 'active' && (
          <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={onAddContribution}>
            {t('savings.addContribution')}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Pencil className="h-4 w-4" />}
          aria-label={t('savings.editItem', { name: goal.name })}
          onClick={onEdit}
        >
          {t('savings.edit')}
        </Button>
        {goal.status === 'active' && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Check className="h-4 w-4" />}
            loading={updating}
            onClick={onComplete}
          >
            {t('savings.complete')}
          </Button>
        )}
        {goal.status === 'completed' && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RotateCcw className="h-4 w-4" />}
            loading={updating}
            onClick={onReopen}
          >
            {t('savings.reopen')}
          </Button>
        )}
        {goal.status === 'archived' ? (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RotateCcw className="h-4 w-4" />}
            loading={updating}
            onClick={onRestore}
          >
            {t('savings.restore')}
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Archive className="h-4 w-4" />}
            loading={updating}
            onClick={onArchive}
          >
            {t('savings.archive')}
          </Button>
        )}
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <button
          type="button"
          aria-expanded={historyOpen}
          aria-controls={historyId}
          onClick={() => setHistoryOpen((value) => !value)}
          className="flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-1 text-sm font-semibold text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        >
          <span>{t('savings.history')}</span>
          <span className="flex items-center gap-2 text-content-muted">
            <Badge size="sm">{contributions.length}</Badge>
            <ChevronDown
              className={`h-4 w-4 transition-transform motion-reduce:transition-none ${historyOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
        </button>
        <AnimatePresence initial={false}>
          {historyOpen && (
            <motion.div
              id={historyId}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.25 }}
              className="overflow-hidden"
            >
              {contributions.length === 0 ? (
                <p className="px-1 py-4 text-sm text-content-muted">
                  {t('savings.noContributions')}
                </p>
              ) : (
                <ul className="space-y-2 py-2">
                  {contributions.map((contribution) => (
                    <li
                      key={contribution.id}
                      className="flex min-w-0 items-start gap-3 rounded-2xl bg-surface-muted/60 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                          <Money
                            amountMinor={contribution.amountMinor}
                            currency={contribution.currency}
                            animate={false}
                            className="text-sm font-bold text-income-700 dark:text-income-300"
                          />
                          <time
                            dateTime={contribution.contributedAt}
                            className="text-xs text-content-muted"
                          >
                            {money.formatDate(contribution.contributedAt, {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </time>
                        </div>
                        {contribution.note && (
                          <p className="mt-1 break-words text-xs leading-5 text-content-muted">
                            {contribution.note}
                          </p>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-expense-700 hover:bg-expense-50 dark:text-expense-400 dark:hover:bg-expense-500/10"
                        aria-label={t('savings.deleteContribution', {
                          amount: money.money(contribution.amountMinor, contribution.currency),
                        })}
                        onClick={() => onDeleteContribution(contribution)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Card>
  );
}
