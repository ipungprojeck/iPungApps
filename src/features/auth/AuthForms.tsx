import { ArrowLeft, KeyRound, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { passwordScore } from '@/lib/password';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/store/uiStore';
import {
  AuthError,
  loginUser,
  registerUser,
  resetPassword,
  type AuthResult,
  type RecoveryResult,
  type RegisterResult,
} from '@/lib/auth';

interface AuthFormsProps {
  initialIdentifier?: string;
  onAuthenticated: (result: AuthResult, rememberMe: boolean) => void;
  onRegistered: (result: RegisterResult) => void;
  onRecovered: (result: RecoveryResult) => void;
  onModeChange: (mode: 'login' | 'register' | 'recovery') => void;
}

function PasswordStrength({ password }: { password: string }) {
  const { t } = useTranslation();
  const score = passwordScore(password);
  const tones = [
    'bg-line-strong',
    'bg-expense-500',
    'bg-warning-500',
    'bg-brand-500',
    'bg-income-500',
  ];
  const labels = [
    'auth.passwordWeak',
    'auth.passwordWeak',
    'auth.passwordFair',
    'auth.passwordGood',
    'auth.passwordStrong',
  ];

  return (
    <div className="mt-1" aria-live="polite">
      <div className="grid grid-cols-4 gap-1.5">
        {Array.from({ length: 4 }, (_, index) => (
          <span
            key={index}
            className={cn(
              'h-1.5 rounded-pill transition-colors duration-200',
              index < score ? tones[score] : 'bg-line',
            )}
          />
        ))}
      </div>
      <p className="mt-2 text-xs text-content-muted">
        {password ? t(labels[score] ?? 'auth.passwordWeak') : t('auth.passwordRequirement')}
      </p>
    </div>
  );
}

type AuthErrorMessageKey =
  | 'auth.emailTaken'
  | 'auth.usernameTaken'
  | 'auth.invalidCredentials'
  | 'auth.invalidRecovery'
  | 'auth.unexpectedError';

function FormError({ messageKey, attempt }: { messageKey: AuthErrorMessageKey; attempt: number }) {
  const { t } = useTranslation();

  return (
    <div
      key={`${messageKey}-${attempt}`}
      role="alert"
      className="animate-shake rounded-2xl border border-expense-200 bg-expense-50 px-4 py-3 text-sm font-medium text-expense-700 dark:border-expense-500/30 dark:bg-expense-500/10 dark:text-expense-300"
    >
      {t(messageKey)}
    </div>
  );
}

function translateValidation(message: string | undefined, t: (key: string) => string): string {
  return message ? t(message) : '';
}

function authErrorMessage(error: unknown): AuthErrorMessageKey {
  if (error instanceof AuthError) {
    if (error.code === 'email_taken') return 'auth.emailTaken';
    if (error.code === 'username_taken') return 'auth.usernameTaken';
    if (error.code === 'invalid_credentials') return 'auth.invalidCredentials';
    if (error.code === 'invalid_recovery') return 'auth.invalidRecovery';
  }
  return 'auth.unexpectedError';
}

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'auth.identifierRequired'),
  password: z.string().min(1, 'auth.passwordRequired'),
  rememberMe: z.boolean(),
});

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'auth.nameRequired'),
    email: z.string().trim().email('auth.emailInvalid'),
    username: z
      .string()
      .trim()
      .min(3, 'auth.usernameRequired')
      .max(24, 'auth.usernameTooLong')
      .regex(/^[a-z0-9_]+$/i, 'auth.usernameInvalid'),
    password: z
      .string()
      .min(8, 'auth.passwordRequired')
      .refine((value) => passwordScore(value) >= 3, 'auth.passwordTooWeak'),
    confirmPassword: z.string().min(1, 'auth.confirmRequired'),
    terms: z.boolean().refine(Boolean, 'auth.termsRequired'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'auth.passwordMismatch',
  });

const recoverySchema = z
  .object({
    identifier: z.string().trim().min(1, 'auth.identifierRequired'),
    recoveryCode: z.string().trim().min(8, 'auth.recoveryCodeRequired'),
    password: z
      .string()
      .min(8, 'auth.passwordRequired')
      .refine((value) => passwordScore(value) >= 3, 'auth.passwordTooWeak'),
    confirmPassword: z.string().min(1, 'auth.confirmRequired'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'auth.passwordMismatch',
  });

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;
type RecoveryValues = z.infer<typeof recoverySchema>;

export function LoginForm({
  initialIdentifier,
  onAuthenticated,
  onModeChange,
}: Pick<AuthFormsProps, 'initialIdentifier' | 'onAuthenticated' | 'onModeChange'>) {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<AuthErrorMessageKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: initialIdentifier ?? '',
      password: '',
      rememberMe: true,
    },
  });

  const submit = async (values: LoginValues) => {
    setFormError(null);
    try {
      const result = await loginUser(values.identifier, values.password);
      onAuthenticated(result, values.rememberMe);
    } catch (error) {
      const messageKey = authErrorMessage(error);
      setFormError(messageKey);
      setAttempt((value) => value + 1);
    }
  };

  return (
    <form className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
      {formError && <FormError messageKey={formError} attempt={attempt} />}
      <Input
        id="login-identifier"
        label={t('auth.identifier')}
        placeholder={t('auth.identifierPlaceholder')}
        autoComplete="username"
        autoFocus
        required
        error={translateValidation(errors.identifier?.message, t)}
        {...register('identifier')}
      />
      <div>
        <PasswordInput
          id="login-password"
          label={t('auth.password')}
          placeholder={t('auth.passwordPlaceholder')}
          autoComplete="current-password"
          required
          showPasswordLabel={t('common.showPassword')}
          hidePasswordLabel={t('common.hidePassword')}
          error={translateValidation(errors.password?.message, t)}
          {...register('password')}
        />
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={() => onModeChange('recovery')}
            className="text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-brand-300 dark:hover:text-brand-200"
          >
            {t('auth.forgotPassword')}
          </button>
        </div>
      </div>
      <label className="flex w-fit items-center gap-3 text-sm text-content-muted">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-line-strong accent-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          {...register('rememberMe')}
        />
        {t('auth.rememberMe')}
      </label>
      <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
        {isSubmitting ? t('auth.signingIn') : t('auth.signIn')}
      </Button>
    </form>
  );
}

export function RegisterForm({
  onRegistered,
  onModeChange,
}: Pick<AuthFormsProps, 'onRegistered' | 'onModeChange'>) {
  const { t, i18n } = useTranslation();
  const theme = useUIStore((state) => state.theme);
  const [formError, setFormError] = useState<AuthErrorMessageKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      email: '',
      username: '',
      password: '',
      confirmPassword: '',
      terms: false,
    },
  });
  const password = useWatch({ control, name: 'password' }) ?? '';

  const submit = async (values: RegisterValues) => {
    setFormError(null);
    try {
      const result = await registerUser({
        name: values.name,
        email: values.email,
        username: values.username,
        password: values.password,
        locale: i18n.resolvedLanguage?.startsWith('id') ? 'id' : 'en',
        theme,
        idleTimeoutMinutes: 15,
      });
      onRegistered(result);
    } catch (error) {
      const messageKey = authErrorMessage(error);
      setFormError(messageKey);
      setAttempt((value) => value + 1);
      if (error instanceof AuthError && error.code === 'email_taken') {
        setError('email', { type: 'server', message: messageKey });
      }
      if (error instanceof AuthError && error.code === 'username_taken') {
        setError('username', { type: 'server', message: messageKey });
      }
    }
  };

  return (
    <form className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
      {formError && <FormError messageKey={formError} attempt={attempt} />}
      <Input
        id="register-name"
        label={t('auth.name')}
        placeholder={t('auth.namePlaceholder')}
        autoComplete="name"
        autoFocus
        required
        error={translateValidation(errors.name?.message, t)}
        {...register('name')}
      />
      <Input
        id="register-email"
        label={t('auth.email')}
        type="email"
        placeholder={t('auth.emailPlaceholder')}
        autoComplete="email"
        required
        error={translateValidation(errors.email?.message, t)}
        {...register('email')}
      />
      <Input
        id="register-username"
        label={t('auth.username')}
        placeholder={t('auth.usernamePlaceholder')}
        autoComplete="username"
        required
        hint={t('auth.usernameHint')}
        error={translateValidation(errors.username?.message, t)}
        {...register('username')}
      />
      <div>
        <PasswordInput
          id="register-password"
          label={t('auth.password')}
          placeholder={t('auth.passwordPlaceholder')}
          autoComplete="new-password"
          required
          showPasswordLabel={t('common.showPassword')}
          hidePasswordLabel={t('common.hidePassword')}
          error={translateValidation(errors.password?.message, t)}
          {...register('password')}
        />
        <PasswordStrength password={password} />
      </div>
      <PasswordInput
        id="register-confirm-password"
        label={t('auth.confirmPassword')}
        placeholder={t('auth.confirmPasswordPlaceholder')}
        autoComplete="new-password"
        required
        showPasswordLabel={t('common.showPassword')}
        hidePasswordLabel={t('common.hidePassword')}
        error={translateValidation(errors.confirmPassword?.message, t)}
        {...register('confirmPassword')}
      />
      <div>
        <label className="flex items-start gap-3 text-sm leading-relaxed text-content-muted">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
            aria-invalid={Boolean(errors.terms)}
            {...register('terms')}
          />
          {t('auth.terms')}
        </label>
        {errors.terms && (
          <p
            role="alert"
            className="mt-2 text-xs font-medium text-expense-700 dark:text-expense-400"
          >
            {translateValidation(errors.terms.message, t)}
          </p>
        )}
      </div>
      <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
        {isSubmitting ? t('auth.creatingAccount') : t('auth.createAccount')}
      </Button>
      <p className="text-center text-sm text-content-muted">
        {t('auth.hasAccount')}{' '}
        <button
          type="button"
          onClick={() => onModeChange('login')}
          className="font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-brand-300"
        >
          {t('auth.signIn')}
        </button>
      </p>
    </form>
  );
}

export function RecoveryForm({
  initialIdentifier,
  onRecovered,
  onModeChange,
}: Pick<AuthFormsProps, 'initialIdentifier' | 'onRecovered' | 'onModeChange'>) {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<AuthErrorMessageKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RecoveryValues>({
    resolver: zodResolver(recoverySchema),
    defaultValues: {
      identifier: initialIdentifier ?? '',
      recoveryCode: '',
      password: '',
      confirmPassword: '',
    },
  });
  const password = useWatch({ control, name: 'password' }) ?? '';

  const submit = async (values: RecoveryValues) => {
    setFormError(null);
    try {
      const result = await resetPassword({
        identifier: values.identifier,
        recoveryCode: values.recoveryCode,
        password: values.password,
      });
      onRecovered(result);
    } catch (error) {
      const messageKey = authErrorMessage(error);
      setFormError(messageKey);
      setAttempt((value) => value + 1);
      if (error instanceof AuthError && error.code === 'invalid_recovery') {
        setError('recoveryCode', { type: 'server', message: messageKey });
      }
    }
  };

  return (
    <form className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
      <div className="flex gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-4 text-sm text-brand-900 dark:border-brand-500/20 dark:bg-brand-500/10 dark:text-brand-100">
        <KeyRound className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p>{t('auth.recoveryDescription')}</p>
      </div>
      {formError && <FormError messageKey={formError} attempt={attempt} />}
      <Input
        id="recovery-identifier"
        label={t('auth.identifier')}
        placeholder={t('auth.identifierPlaceholder')}
        autoComplete="username"
        autoFocus
        required
        error={translateValidation(errors.identifier?.message, t)}
        {...register('identifier')}
      />
      <Input
        id="recovery-code"
        label={t('auth.recoveryCode')}
        placeholder={t('auth.recoveryCodePlaceholder')}
        autoComplete="one-time-code"
        required
        className="uppercase tracking-wider"
        error={translateValidation(errors.recoveryCode?.message, t)}
        {...register('recoveryCode')}
      />
      <div>
        <PasswordInput
          id="recovery-password"
          label={t('auth.newPassword')}
          placeholder={t('auth.passwordPlaceholder')}
          autoComplete="new-password"
          required
          showPasswordLabel={t('common.showPassword')}
          hidePasswordLabel={t('common.hidePassword')}
          error={translateValidation(errors.password?.message, t)}
          {...register('password')}
        />
        <PasswordStrength password={password} />
      </div>
      <PasswordInput
        id="recovery-confirm-password"
        label={t('auth.confirmPassword')}
        placeholder={t('auth.confirmPasswordPlaceholder')}
        autoComplete="new-password"
        required
        showPasswordLabel={t('common.showPassword')}
        hidePasswordLabel={t('common.hidePassword')}
        error={translateValidation(errors.confirmPassword?.message, t)}
        {...register('confirmPassword')}
      />
      <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
        {isSubmitting ? t('auth.resettingPassword') : t('auth.resetPassword')}
      </Button>
      <Button
        variant="ghost"
        fullWidth
        leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
        onClick={() => onModeChange('login')}
      >
        {t('auth.backToLogin')}
      </Button>
      <p className="flex items-center justify-center gap-2 text-center text-xs text-content-muted">
        <ShieldCheck className="h-4 w-4 text-income-700" aria-hidden="true" />
        {t('auth.recoveryLocalOnly')}
      </p>
    </form>
  );
}
