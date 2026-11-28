import { Plus, Trash2, Wand2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Textarea } from '@/components/ui/Textarea';
import { generatePassword } from '@/lib/password-generator';
import type { CredentialPayload } from '@/types';

interface CredentialEditorProps {
  value: CredentialPayload;
  onChange: (next: CredentialPayload) => void;
  disabled?: boolean;
}

export function CredentialEditor({ value, onChange, disabled = false }: CredentialEditorProps) {
  const { t } = useTranslation();

  const update = (patch: Partial<CredentialPayload>) => onChange({ ...value, ...patch });

  const updateField = (
    index: number,
    patch: Partial<CredentialPayload['customFields'][number]>,
  ) => {
    update({
      customFields: value.customFields.map((field, position) =>
        position === index ? { ...field, ...patch } : field,
      ),
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-xs leading-5 text-content-muted">{t('business.credentials.hint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label={t('business.credentials.email')}
          value={value.email}
          onChange={(event) => update({ email: event.currentTarget.value })}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
        />
        <div className="flex flex-col gap-1.5">
          <PasswordInput
            label={t('business.credentials.password')}
            value={value.password}
            onChange={(event) => update({ password: event.currentTarget.value })}
            autoComplete="new-password"
            disabled={disabled}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start px-2 text-xs"
            leftIcon={<Wand2 className="h-3.5 w-3.5" aria-hidden="true" />}
            disabled={disabled}
            onClick={() => update({ password: generatePassword() })}
          >
            {t('business.credentials.generate')}
          </Button>
        </div>
        <Input
          label={t('business.credentials.profileName')}
          value={value.profileName}
          onChange={(event) => update({ profileName: event.currentTarget.value })}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
        />
        <PasswordInput
          label={t('business.credentials.pin')}
          value={value.pin}
          onChange={(event) => update({ pin: event.currentTarget.value })}
          autoComplete="off"
          disabled={disabled}
        />
        <Input
          label={t('business.credentials.recoveryEmail')}
          value={value.recoveryEmail}
          onChange={(event) => update({ recoveryEmail: event.currentTarget.value })}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
        />
        <Textarea
          label={t('business.credentials.backupCodes')}
          value={value.backupCodes}
          onChange={(event) => update({ backupCodes: event.currentTarget.value })}
          rows={2}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-content">
          {t('business.credentials.customTitle')}
        </p>
        {value.customFields.length === 0 && (
          <p className="text-xs text-content-muted">{t('business.credentials.customEmpty')}</p>
        )}
        {value.customFields.map((field, index) => (
          <div
            key={index}
            className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end"
          >
            <Input
              aria-label={t('business.credentials.fieldLabel')}
              placeholder={t('business.credentials.fieldLabel')}
              value={field.label}
              onChange={(event) => updateField(index, { label: event.currentTarget.value })}
              disabled={disabled}
            />
            <Input
              aria-label={t('business.credentials.fieldValue')}
              placeholder={t('business.credentials.fieldValue')}
              value={field.value}
              onChange={(event) => updateField(index, { value: event.currentTarget.value })}
              disabled={disabled}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('business.credentials.removeField')}
              disabled={disabled}
              onClick={() =>
                update({
                  customFields: value.customFields.filter((_, position) => position !== index),
                })
              }
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          disabled={disabled}
          onClick={() =>
            update({ customFields: [...value.customFields, { label: '', value: '' }] })
          }
        >
          {t('business.credentials.addField')}
        </Button>
      </div>
    </div>
  );
}
