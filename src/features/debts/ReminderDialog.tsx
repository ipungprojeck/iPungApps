import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, MessageCircle, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useMoney } from '@/hooks/useMoney';
import { getDebtBalance, getDebtDisplayStatus } from '@/lib/debt-calculations';
import { buildWhatsAppUrl } from '@/lib/debt-statement';
import type { Debt, DebtPayment } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';

interface ReminderDialogProps {
  open: boolean;
  contactName: string;
  phone?: string;
  debts: readonly Debt[];
  paymentsByDebt: ReadonlyMap<string, DebtPayment[]>;
  today: string;
  onClose: () => void;
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

export function ReminderDialog({
  open,
  contactName,
  phone,
  debts,
  paymentsByDebt,
  today,
  onClose,
}: ReminderDialogProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const [copied, setCopied] = useState(false);
  const outstandingOf = (debt: Debt) =>
    getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []).outstandingMinor;
  const orderedDebts = useMemo(() => {
    const score = (debt: Debt) => {
      const status = getDebtDisplayStatus(debt, paymentsByDebt.get(debt.id) ?? [], today);
      if (status === 'overdue') return 0;
      return debt.dueDate ? 1 : 2;
    };
    return [...debts].sort(
      (left, right) =>
        score(left) - score(right) ||
        (left.dueDate || '9999-12-31').localeCompare(right.dueDate || '9999-12-31'),
    );
  }, [debts, paymentsByDebt, today]);
  const [debtId, setDebtId] = useState(() => orderedDebts[0]?.id ?? '');
  const selected = orderedDebts.find((debt) => debt.id === debtId) ?? orderedDebts[0];

  const buildMessage = (debt: Debt) => {
    const product = debt.productType || debt.description || t('debts.card.loan');
    const amount = money.format(outstandingOf(debt), debt.currency);
    const dueDate = debt.dueDate
      ? money.formatDate(`${debt.dueDate}T00:00:00`, { dateStyle: 'long' })
      : t('debts.card.noDueDate');
    const templateKey =
      debt.direction === 'payable'
        ? debt.dueDate
          ? 'debts.reminder.templates.payable'
          : 'debts.reminder.templates.payableNoDue'
        : debt.dueDate && debt.dueDate < today
          ? 'debts.reminder.templates.receivableOverdue'
          : debt.dueDate
            ? 'debts.reminder.templates.receivable'
            : 'debts.reminder.templates.receivableNoDue';
    return t(templateKey, { name: contactName, product, amount, dueDate });
  };

  const [message, setMessage] = useState(() => (selected ? buildMessage(selected) : ''));

  const chooseDebt = (nextId: string) => {
    setDebtId(nextId);
    const debt = orderedDebts.find((item) => item.id === nextId);
    if (debt) setMessage(buildMessage(debt));
    setCopied(false);
  };

  const handleCopy = async () => {
    try {
      await copyText(message);
      setCopied(true);
      toast.success(t('debts.reminder.copied'));
    } catch {
      toast.error(t('debts.reminder.copyFailed'));
    }
  };

  const handleWhatsApp = () => {
    if (!phone) return;
    window.open(buildWhatsAppUrl(phone, message), '_blank', 'noopener,noreferrer');
  };

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t('debts.reminder.title')}
      description={t('debts.reminder.description')}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
          <Button
            variant="secondary"
            leftIcon={
              copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )
            }
            onClick={() => void handleCopy()}
          >
            {t('debts.reminder.copy')}
          </Button>
          <Button
            leftIcon={<MessageCircle className="h-4 w-4" aria-hidden="true" />}
            onClick={handleWhatsApp}
            disabled={!phone}
          >
            {t('debts.reminder.whatsapp')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-muted/50 p-3.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
              {t('debts.details.contact')}
            </p>
            <p className="mt-0.5 font-semibold text-content">{contactName}</p>
          </div>
          {phone ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-content-muted">
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              {phone}
            </span>
          ) : (
            <span className="text-xs font-medium text-warning-700 dark:text-warning-300">
              {t('debts.person.noPhone')}
            </span>
          )}
        </div>

        {orderedDebts.length > 1 && (
          <Select
            id="debt-reminder-record"
            label={t('debts.reminder.chooseRecord')}
            value={debtId}
            onChange={(event) => chooseDebt(event.currentTarget.value)}
            options={orderedDebts.map((debt) => ({
              value: debt.id,
              label: `${debt.productType || debt.description || t('debts.card.loan')} · ${money.format(
                outstandingOf(debt),
                debt.currency,
              )}`,
            }))}
          />
        )}

        <Textarea
          id="debt-reminder-message"
          label={t('debts.reminder.message')}
          value={message}
          rows={7}
          onChange={(event) => {
            setMessage(event.currentTarget.value);
            setCopied(false);
          }}
        />

        {!phone && (
          <p className="rounded-2xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">
            {t('debts.reminder.noPhone')}
          </p>
        )}
      </div>
    </PlanningEditor>
  );
}
