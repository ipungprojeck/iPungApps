import { useMemo, useState } from 'react';
import { Controller, useForm, type SubmitHandler } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { addGoalContribution } from '@/lib/savings-service';
import { useAuthStore } from '@/store/authStore';
import type { CurrencyCode, SavingsGoal } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  definedProperties,
  localDateTimeValue,
  majorToMinor,
} from '@/features/planning-shared/planning-utils';

function createContributionSchema(currency: CurrencyCode) {
  return z
    .object({
      amount: z
        .number('savings.validation.contributionAmountRequired')
        .positive('savings.validation.contributionAmountPositive'),
      contributedAt: z
        .string()
        .min(1, 'savings.validation.contributionDateRequired')
        .refine(
          (value) => !Number.isNaN(new Date(value).getTime()),
          'savings.validation.contributionDateInvalid',
        ),
      note: z.string().max(500, 'savings.validation.noteTooLong').optional(),
    })
    .superRefine((values, context) => {
      const amountMinor = majorToMinor(values.amount, currency);
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        context.addIssue({
          code: 'custom',
          path: ['amount'],
          message: 'savings.validation.contributionAmountTooSmall',
        });
      }
    });
}

type ContributionValues = z.infer<ReturnType<typeof createContributionSchema>>;

interface ContributionFormProps {
  open: boolean;
  goal: SavingsGoal;
  onClose: () => void;
  onSaved?: () => void;
}

export function ContributionForm({ open, goal, onClose, onSaved }: ContributionFormProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const [serverError, setServerError] = useState<string>();
  const schema = useMemo(() => createContributionSchema(goal.currency), [goal.currency]);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ContributionValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      contributedAt: localDateTimeValue(),
      note: '',
    },
  });

  const submit: SubmitHandler<ContributionValues> = async (values) => {
    if (!user) return;
    setServerError(undefined);
    try {
      await addGoalContribution(user.id, goal.id, {
        amountMinor: majorToMinor(values.amount, goal.currency),
        contributedAt: new Date(values.contributedAt).toISOString(),
        ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      });
      toast.success(t('savings.contributionAdded'));
      onSaved?.();
      onClose();
    } catch (error) {
      const messageKey = getFinanceErrorMessage(error);
      setServerError(messageKey);
      toast.error(t(messageKey));
    }
  };

  return (
    <PlanningEditor
      open={open}
      onClose={onClose}
      title={t('savings.contributionTitle')}
      description={t('savings.contributionDescription', { name: goal.name })}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="savings-contribution-form" loading={isSubmitting}>
            {t('savings.addContribution')}
          </Button>
        </>
      }
    >
      <form
        id="savings-contribution-form"
        className="space-y-5"
        onSubmit={handleSubmit(submit)}
        noValidate
      >
        {serverError && (
          <p
            role="alert"
            className="rounded-2xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {t(serverError)}
          </p>
        )}
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <CurrencyInput
              id="contribution-amount"
              label={t('savings.contributionAmount')}
              currency={goal.currency}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              ref={field.ref}
              {...definedProperties({
                error: errors.amount?.message ? t(errors.amount.message) : undefined,
              })}
              className="h-14 text-lg"
            />
          )}
        />
        <Input
          id="contribution-date"
          type="datetime-local"
          label={t('savings.contributionDate')}
          {...definedProperties({
            error: errors.contributedAt?.message ? t(errors.contributedAt.message) : undefined,
          })}
          {...definedProperties(register('contributedAt'))}
        />
        <Textarea
          id="contribution-note"
          label={t('savings.note')}
          placeholder={t('savings.notePlaceholder')}
          {...definedProperties({
            error: errors.note?.message ? t(errors.note.message, { max: 500 }) : undefined,
          })}
          {...definedProperties(register('note'))}
        />
      </form>
    </PlanningEditor>
  );
}
