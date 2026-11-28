import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { ResponsiveDialog } from '@/components/ui/ResponsiveDialog';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { periodKeys, type PeriodKey } from '@/lib/periods';

interface PeriodFilterProps {
  value: PeriodKey;
  onChange: (value: PeriodKey) => void;
  customStart: string;
  customEnd: string;
  onCustomRangeChange: (start: string, end: string) => void;
  className?: string;
}

export function PeriodFilter({
  value,
  onChange,
  customStart,
  customEnd,
  onCustomRangeChange,
  className,
}: PeriodFilterProps) {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(customStart);
  const [draftEnd, setDraftEnd] = useState(customEnd);
  const rangeValid = Boolean(draftStart && draftEnd && draftStart <= draftEnd);

  const options = periodKeys.map((key) => ({ value: key, label: t(`periods.${key}`) }));

  const openPicker = () => {
    setDraftStart(customStart);
    setDraftEnd(customEnd);
    setPickerOpen(true);
  };

  const selectPeriod = (next: PeriodKey) => {
    if (next === 'custom') {
      openPicker();
      return;
    }
    onChange(next);
  };

  const applyRange = () => {
    if (!rangeValid) return;
    onCustomRangeChange(draftStart, draftEnd);
    onChange('custom');
    setPickerOpen(false);
  };

  return (
    <>
      <SegmentedControl
        options={options}
        value={value}
        onChange={selectPeriod}
        ariaLabel={t('periods.label')}
        {...(className ? { className } : {})}
      />
      <ResponsiveDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={t('periods.rangeTitle')}
        description={t('periods.rangeDescription')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPickerOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={applyRange} disabled={!rangeValid}>
              {t('periods.apply')}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <DatePicker
            id="period-range-start"
            label={t('periods.start')}
            value={draftStart}
            {...(draftEnd ? { max: draftEnd } : {})}
            onChange={(event) => setDraftStart(event.target.value)}
          />
          <DatePicker
            id="period-range-end"
            label={t('periods.end')}
            value={draftEnd}
            {...(draftStart ? { min: draftStart } : {})}
            onChange={(event) => setDraftEnd(event.target.value)}
          />
        </div>
        {!rangeValid && draftStart && draftEnd && (
          <p className="mt-3 text-xs font-medium text-expense-700 dark:text-expense-400">
            {t('periods.invalidOrder')}
          </p>
        )}
      </ResponsiveDialog>
    </>
  );
}
