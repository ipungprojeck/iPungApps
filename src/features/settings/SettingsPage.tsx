import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  Camera,
  Clock3,
  Database,
  Download,
  Eye,
  Info,
  KeyRound,
  Languages,
  LockKeyhole,
  LogOut,
  Palette,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Tabs } from '@/components/ui/Tabs';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { db } from '@/db';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';
import { useBalancePrivacy } from '@/hooks/useBalancePrivacy';
import { useMoney } from '@/hooks/useMoney';
import { usePreferences } from '@/hooks/usePreferences';
import { getSettingsForUser, updateIdleTimeout } from '@/lib/auth';
import { APP_LOCK_DELAY_OPTIONS, VAULT_AUTO_LOCK_OPTIONS } from '@/lib/app-lock';
import { APP_VERSION } from '@/lib/app-info';
import {
  BackupError,
  createBackup,
  deleteAllUserData,
  markBackupExported,
  parseBackup,
  restoreBackup,
  type BackupFile,
} from '@/lib/backup-service';
import { downloadBlob } from '@/lib/data-portability';
import { runDataIntegrityCheck, type IntegrityReport } from '@/lib/integrity-check';
import { FinanceError } from '@/lib/finance-errors';
import {
  APP_LOCK_PIN_MAX_LENGTH,
  APP_LOCK_PIN_MIN_LENGTH,
  changePassword,
  disableAppLock,
  isValidAppLockPin,
  setAppLockPin,
  SettingsError,
  updateProfile,
  updateSettings,
  type SettingsPatch,
} from '@/lib/settings-service';
import { changeVaultPin } from '@/lib/vault-service';
import { isBiometricSupported, registerBiometric } from '@/lib/webauthn';
import { accentOptions } from '@/lib/theme';
import { SESSION_TIMEOUT_OPTIONS } from '@/lib/session';
import { useAuthStore } from '@/store/authStore';
import type {
  AccentColor,
  DateFormatPreference,
  FirstDayOfWeek,
  NumberFormatPreference,
  ThemePreference,
} from '@/types';
import DataPageRoute from '@/features/data/DataPageRoute';
import ExchangeRatesPage from './ExchangeRatesPage';
import { cn } from '@/lib/utils';

type UpdateKey = 'backup' | 'restore' | 'delete' | null;
type SettingsTab = 'general' | 'data' | 'currency';

const SETTINGS_TABS: SettingsTab[] = ['general', 'data', 'currency'];

export default function SettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab: SettingsTab = SETTINGS_TABS.includes(requestedTab as SettingsTab)
    ? (requestedTab as SettingsTab)
    : 'general';
  const selectTab = (next: SettingsTab) => {
    setSearchParams(next === 'general' ? {} : { tab: next }, { replace: true });
  };
  const money = useMoney();
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  const setUser = useAuthStore((state) => state.setUser);
  const patchSettings = useAuthStore((state) => state.patchSettings);
  const setIdleTimeoutMinutes = useAuthStore((state) => state.setIdleTimeoutMinutes);
  const signOut = useAuthStore((state) => state.signOut);
  const { hideBalance, setHideBalance } = useBalancePrivacy();
  const { saveTheme, saveLanguage } = usePreferences();
  const installPrompt = useInstallPrompt();

  const [profileOpen, setProfileOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [vaultOpen, setVaultOpen] = useState(false);
  const [currentVaultPin, setCurrentVaultPin] = useState('');
  const [newVaultPin, setNewVaultPin] = useState('');
  const [confirmVaultPin, setConfirmVaultPin] = useState('');
  const [vaultSaving, setVaultSaving] = useState(false);

  const [lockPinOpen, setLockPinOpen] = useState(false);
  const [lockPin, setLockPin] = useState('');
  const [lockPinConfirm, setLockPinConfirm] = useState('');
  const [lockSaving, setLockSaving] = useState(false);
  const [lockDisableOpen, setLockDisableOpen] = useState(false);
  const [lockDisablePin, setLockDisablePin] = useState('');

  const [idleSaving, setIdleSaving] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricSaving, setBiometricSaving] = useState(false);

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const [notificationSaving, setNotificationSaving] = useState(false);

  const [busy, setBusy] = useState<UpdateKey>(null);
  const [integrityBusy, setIntegrityBusy] = useState(false);
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport>();
  const [pendingBackup, setPendingBackup] = useState<BackupFile | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteStage, setDeleteStage] = useState<0 | 1 | 2>(0);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void isBiometricSupported().then((supported) => {
      if (active) setBiometricSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!user || !settings) return null;

  const idleTimeoutLabel = (minutes: number) => {
    switch (minutes) {
      case 0:
        return t('settings.idleNever');
      case 60:
        return t('settings.idle1Hour');
      case 480:
        return t('settings.idle8Hours');
      case 1440:
        return t('settings.idle1Day');
      case 10080:
        return t('settings.idle7Days');
      default:
        return t('settings.idle30Days');
    }
  };

  const appLockDelayLabel = (minutes: number) => {
    switch (minutes) {
      case 0:
        return t('settings.lockDelayImmediately');
      case 1:
        return t('settings.lockDelay1');
      case 5:
        return t('settings.lockDelay5');
      case 15:
        return t('settings.lockDelay15');
      default:
        return t('settings.lockDelay60');
    }
  };

  const saveSetting = async (patch: SettingsPatch, message: string): Promise<boolean> => {
    try {
      const next = await updateSettings(user.id, patch);
      patchSettings(next);
      toast.success(message);
      return true;
    } catch {
      toast.error(t('settings.saveFailed'));
      return false;
    }
  };

  const saveIdleTimeout = async (minutes: number) => {
    const previous = settings.idleTimeoutMinutes;
    setIdleSaving(true);
    patchSettings({ idleTimeoutMinutes: minutes });
    setIdleTimeoutMinutes(minutes);
    try {
      const result = await updateIdleTimeout(user.id, minutes);
      patchSettings({
        idleTimeoutMinutes: result.idleTimeoutMinutes,
        updatedAt: result.updatedAt,
      });
      toast.success(t('settings.saved'));
    } catch {
      patchSettings({ idleTimeoutMinutes: previous });
      setIdleTimeoutMinutes(previous);
      toast.error(t('settings.saveFailed'));
    } finally {
      setIdleSaving(false);
    }
  };

  const toggleBiometric = async (enabled: boolean) => {
    setBiometricSaving(true);
    try {
      if (enabled) {
        if (!(await isBiometricSupported())) {
          toast.error(t('settings.biometricUnavailable'));
          return;
        }
        const credentialId = await registerBiometric(user.id, user.displayName);
        await saveSetting(
          { biometricLockEnabled: true, biometricCredentialId: credentialId },
          t('settings.biometricSaved'),
        );
      } else {
        await saveSetting(
          { biometricLockEnabled: false, biometricCredentialId: '' },
          t('settings.saved'),
        );
      }
    } catch {
      toast.error(t('settings.biometricFailed'));
    } finally {
      setBiometricSaving(false);
    }
  };

  const openProfile = () => {
    setNameDraft(user.displayName);
    setAvatarDraft(null);
    setProfileOpen(true);
  };

  const handleAvatarFile = (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      toast.error(t('settings.avatarHint'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarDraft(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const saveProfile = async () => {
    if (nameDraft.trim().length < 2) {
      toast.error(t('settings.nameHint'));
      return;
    }
    setProfileSaving(true);
    try {
      const result = await updateProfile(user.id, {
        displayName: nameDraft,
        ...(avatarDraft !== null ? { avatarUrl: avatarDraft } : {}),
      });
      const nextUser = { ...user, displayName: result.displayName };
      if (result.avatarUrl) nextUser.avatarUrl = result.avatarUrl;
      else delete nextUser.avatarUrl;
      setUser(nextUser);
      setProfileOpen(false);
      toast.success(t('settings.nameSaved'));
    } catch (error) {
      toast.error(
        error instanceof SettingsError && error.code === 'invalid_name'
          ? t('settings.nameHint')
          : t('settings.saveFailed'),
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const submitPassword = async () => {
    if (newPassword !== confirmPassword) {
      toast.error(t('settings.passwordMismatch'));
      return;
    }
    setPasswordSaving(true);
    try {
      await changePassword(user.id, currentPassword, newPassword);
      setPasswordOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(t('settings.passwordChanged'));
    } catch (error) {
      if (error instanceof SettingsError && error.code === 'invalid_password') {
        toast.error(t('settings.passwordWrong'));
      } else if (error instanceof SettingsError && error.code === 'weak_password') {
        toast.error(t('settings.passwordWeak'));
      } else {
        toast.error(t('settings.saveFailed'));
      }
    } finally {
      setPasswordSaving(false);
    }
  };

  const submitVaultPin = async () => {
    if (newVaultPin !== confirmVaultPin) {
      toast.error(t('settings.passwordMismatch'));
      return;
    }
    setVaultSaving(true);
    try {
      await changeVaultPin(user.id, currentVaultPin, newVaultPin);
      setVaultOpen(false);
      setCurrentVaultPin('');
      setNewVaultPin('');
      setConfirmVaultPin('');
      toast.success(t('settings.vaultPinChanged'));
    } catch (error) {
      if (error instanceof FinanceError) {
        if (error.code === 'VAULT_NOT_FOUND') toast.error(t('settings.vaultMissing'));
        else if (error.code === 'VAULT_PIN_TOO_SHORT') toast.error(t('settings.vaultPinHint'));
        else if (error.code === 'VAULT_PIN_INVALID' || error.code === 'VAULT_DECRYPT_FAILED') {
          toast.error(t('settings.vaultPinWrong'));
        } else {
          toast.error(t('settings.saveFailed'));
        }
      } else {
        toast.error(t('settings.saveFailed'));
      }
    } finally {
      setVaultSaving(false);
    }
  };

  const openLockPin = () => {
    setLockPin('');
    setLockPinConfirm('');
    setLockPinOpen(true);
  };

  const submitLockPin = async () => {
    if (!isValidAppLockPin(lockPin)) {
      toast.error(t('settings.pinRequired'));
      return;
    }
    if (lockPin !== lockPinConfirm) {
      toast.error(t('settings.pinInvalid'));
      return;
    }
    setLockSaving(true);
    try {
      const next = await setAppLockPin(user.id, lockPin);
      patchSettings(next);
      setLockPinOpen(false);
      toast.success(t('settings.pinSaved'));
    } catch {
      toast.error(t('settings.saveFailed'));
    } finally {
      setLockSaving(false);
    }
  };

  const submitDisableLock = async () => {
    setLockSaving(true);
    try {
      const next = await disableAppLock(user.id, lockDisablePin);
      patchSettings(next);
      setLockDisableOpen(false);
      setLockDisablePin('');
      toast.success(t('settings.appLockDisabled'));
    } catch (error) {
      toast.error(
        error instanceof SettingsError && error.code === 'invalid_pin'
          ? t('settings.pinInvalid')
          : t('settings.saveFailed'),
      );
    } finally {
      setLockSaving(false);
    }
  };

  const requestPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      await saveSetting({ notificationsEnabled: true }, t('settings.notificationsSaved'));
    } else {
      toast.error(t('settings.notificationDenied'));
    }
  };

  const toggleNotifications = async (enabled: boolean) => {
    if (enabled && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') {
        toast.error(t('settings.notificationDenied'));
        return;
      }
    }
    setNotificationSaving(true);
    await saveSetting({ notificationsEnabled: enabled }, t('settings.notificationsSaved'));
    setNotificationSaving(false);
  };

  const saveNotificationToggle = async (patch: SettingsPatch) => {
    setNotificationSaving(true);
    await saveSetting(patch, t('settings.notificationsSaved'));
    setNotificationSaving(false);
  };

  const exportBackup = async () => {
    setBusy('backup');
    try {
      const backup = await createBackup(user.id);
      const file = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      });
      const ok = downloadBlob(
        file,
        `ipungapps-backup-${new Date().toISOString().slice(0, 10)}.json`,
      );
      if (!ok) throw new Error('download_failed');
      await markBackupExported(user.id);
      patchSettings({ lastBackupAt: new Date().toISOString() });
      toast.success(t('settings.backupExported'));
    } catch {
      toast.error(t('settings.backupFailed'));
    } finally {
      setBusy(null);
    }
  };

  const checkIntegrity = async () => {
    if (!user) return;
    setIntegrityBusy(true);
    try {
      const report = await runDataIntegrityCheck(user.id);
      setIntegrityReport(report);
      if (report.issues.length === 0) toast.success(t('settings.integrity.clean'));
      else toast.warning(t('settings.integrity.issues', { count: report.issues.length }));
    } catch (caught) {
      toast.error(
        t(
          caught instanceof FinanceError
            ? `finance.errors.${caught.code}`
            : 'settings.integrity.failed',
        ),
      );
    } finally {
      setIntegrityBusy(false);
    }
  };

  const pickBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const backup = parseBackup(raw);
      setPendingBackup(backup);
      setRestoreOpen(true);
    } catch {
      toast.error(t('settings.restoreInvalid'));
    }
  };

  const confirmRestore = async () => {
    if (!pendingBackup) return;
    setBusy('restore');
    try {
      await restoreBackup(user.id, pendingBackup);
      const [restoredUser, restoredSettings] = await Promise.all([
        db.users.get(user.id),
        getSettingsForUser(user.id),
      ]);
      if (restoredUser) {
        const nextUser = {
          ...user,
          displayName: restoredUser.displayName,
          baseCurrency: restoredUser.baseCurrency,
          locale: restoredUser.locale,
        };
        if (restoredUser.avatarUrl) nextUser.avatarUrl = restoredUser.avatarUrl;
        else delete nextUser.avatarUrl;
        setUser(nextUser);
      }
      if (restoredSettings) {
        patchSettings(restoredSettings);
        setIdleTimeoutMinutes(restoredSettings.idleTimeoutMinutes);
      }
      toast.success(t('settings.restoreComplete'));
    } catch (error) {
      toast.error(
        error instanceof BackupError ? t('settings.restoreInvalid') : t('settings.restoreFailed'),
      );
    } finally {
      setBusy(null);
      setRestoreOpen(false);
      setPendingBackup(null);
    }
  };

  const confirmDelete = async () => {
    setBusy('delete');
    try {
      await deleteAllUserData(user.id);
      setDeleteStage(0);
      toast.success(t('settings.deleteComplete'));
      signOut();
    } catch {
      toast.error(t('settings.deleteFailed'));
    } finally {
      setBusy(null);
    }
  };

  const avatarSrc = avatarDraft === null ? user.avatarUrl : avatarDraft;

  const permissionBadge =
    permission === 'granted' ? (
      <Badge variant="success">{t('settings.permissionGranted')}</Badge>
    ) : permission === 'denied' ? (
      <Badge variant="danger">{t('settings.permissionDenied')}</Badge>
    ) : (
      <Badge variant="neutral">{t('settings.permissionDefault')}</Badge>
    );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
            {t('common.workspace')}
          </p>
          <h1 className="mt-2 text-title text-content">{t('navigation.settings')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-content-muted">{t('settings.description')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="neutral">
            {t('settings.appVersion')} {APP_VERSION}
          </Badge>
          <Button
            variant="secondary"
            size="sm"
            rightIcon={<Info className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/settings/about')}
          >
            {t('settings.about')}
          </Button>
        </div>
      </header>

      <Tabs<SettingsTab>
        value={activeTab}
        onChange={selectTab}
        aria-label={t('settings.tabsLabel')}
        items={[
          {
            value: 'general',
            label: t('settings.tabs.general'),
            content: (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <UserRound className="h-5 w-5 text-brand-500" aria-hidden="true" />
                      {t('settings.profile')}
                    </CardTitle>
                    <CardDescription>{t('settings.profileDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-4 rounded-2xl bg-surface-muted p-4">
                      {user.avatarUrl ? (
                        <img
                          src={user.avatarUrl}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-2xl object-cover"
                        />
                      ) : (
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-gradient text-sm font-bold text-white shadow-glow">
                          {user.displayName.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-content">
                          {user.displayName}
                        </p>
                        <p className="truncate text-sm text-content-muted">@{user.username}</p>
                        {user.email && (
                          <p className="truncate text-xs text-content-muted">{user.email}</p>
                        )}
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Button variant="secondary" size="sm" onClick={openProfile}>
                        {t('settings.editProfile')}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setPasswordOpen(true)}>
                        {t('settings.changePassword')}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setVaultOpen(true)}>
                        {t('settings.changeVaultPin')}
                      </Button>
                    </div>
                    <div className="flex items-start gap-3 rounded-2xl border border-line p-4">
                      <KeyRound
                        className="mt-0.5 h-5 w-5 shrink-0 text-brand-500"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-sm font-semibold text-content">
                          {t('settings.vaultPin')}
                        </p>
                        <p className="mt-1 text-xs text-content-muted">
                          {t('settings.vaultPinDescription')}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Eye className="h-5 w-5 text-brand-500" aria-hidden="true" />
                      {t('settings.privacy')}
                    </CardTitle>
                    <CardDescription>{t('settings.privacyDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Switch
                      checked={hideBalance}
                      onCheckedChange={(checked) =>
                        void setHideBalance(checked).catch(() =>
                          toast.error(t('settings.saveFailed')),
                        )
                      }
                      label={t('settings.hideBalanceByDefault')}
                      description={t('settings.hideBalanceByDefaultHint')}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Palette className="h-5 w-5 text-accent-500" aria-hidden="true" />
                      {t('settings.appearance')}
                    </CardTitle>
                    <CardDescription>{t('settings.appearanceDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-content">{t('settings.theme')}</p>
                        <p className="mt-1 text-xs text-content-muted">
                          {t('settings.themeDescription')}
                        </p>
                      </div>
                      <ThemeToggle
                        onChange={(theme: ThemePreference) => {
                          void saveTheme(theme).catch(() => toast.error(t('settings.saveFailed')));
                        }}
                      />
                    </div>
                    <div>
                      <p className="flex items-center gap-2 text-sm font-semibold text-content">
                        <Languages className="h-4 w-4 text-content-muted" aria-hidden="true" />
                        {t('settings.accent')}
                      </p>
                      <p className="mt-1 text-xs text-content-muted">
                        {t('settings.accentDescription')}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {accentOptions.map(({ value, swatch }) => (
                          <button
                            key={value}
                            type="button"
                            aria-label={t(`settings.accents.${value}`)}
                            aria-pressed={settings.accentColor === value}
                            title={t(`settings.accents.${value}`)}
                            onClick={() =>
                              void saveSetting(
                                { accentColor: value as AccentColor },
                                t('settings.accentSaved'),
                              )
                            }
                            className={cn(
                              'relative h-11 w-11 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                              settings.accentColor === value
                                ? 'ring-2 ring-slate-900 dark:ring-white'
                                : 'ring-1 ring-line',
                            )}
                            style={{ backgroundColor: swatch }}
                          />
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <CalendarDays className="h-5 w-5 text-brand-500" aria-hidden="true" />
                      {t('settings.formats')}
                    </CardTitle>
                    <CardDescription>{t('settings.formatsDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4 sm:grid-cols-2">
                    <Select
                      id="date-format"
                      label={t('settings.dateFormat')}
                      value={settings.dateFormat}
                      onChange={(event) =>
                        void saveSetting(
                          { dateFormat: event.target.value as DateFormatPreference },
                          t('settings.formatsSaved'),
                        )
                      }
                      options={(['short', 'medium', 'long', 'full'] as const).map((value) => ({
                        value,
                        label: t(`settings.dateFormats.${value}`),
                      }))}
                    />
                    <Select
                      id="number-format"
                      label={t('settings.numberFormat')}
                      value={settings.numberFormat}
                      onChange={(event) =>
                        void saveSetting(
                          { numberFormat: event.target.value as NumberFormatPreference },
                          t('settings.formatsSaved'),
                        )
                      }
                      options={(['locale', 'dotComma', 'commaDot'] as const).map((value) => ({
                        value,
                        label: t(`settings.numberFormats.${value}`),
                      }))}
                    />
                    <Select
                      id="first-day"
                      label={t('settings.firstDayOfWeek')}
                      value={String(settings.firstDayOfWeek)}
                      onChange={(event) =>
                        void saveSetting(
                          {
                            firstDayOfWeek: Number(event.target.value) as FirstDayOfWeek,
                          },
                          t('settings.formatsSaved'),
                        )
                      }
                      options={[0, 1, 2, 3, 4, 5, 6].map((day) => ({
                        value: String(day),
                        label: t(`settings.days.${day}`),
                      }))}
                      containerClassName="sm:col-span-2"
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Bell className="h-5 w-5 text-warning-500" aria-hidden="true" />
                      {t('settings.notifications')}
                    </CardTitle>
                    <CardDescription>{t('settings.notificationsDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-muted p-4">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-5 w-5 text-income-700" aria-hidden="true" />
                        <span className="text-sm font-semibold text-content">
                          {t('settings.notificationPermission')}
                        </span>
                        {permissionBadge}
                      </div>
                      {permission !== 'granted' && permission !== 'unsupported' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void requestPermission()}
                        >
                          {t('settings.requestPermission')}
                        </Button>
                      )}
                    </div>
                    {permission === 'denied' && (
                      <p className="text-xs text-expense-700 dark:text-expense-400">
                        {t('settings.permissionDeniedHint')}
                      </p>
                    )}
                    <Switch
                      checked={settings.notificationsEnabled}
                      disabled={notificationSaving}
                      onCheckedChange={(checked) => void toggleNotifications(checked)}
                      label={t('settings.notificationsEnable')}
                      description={t('settings.notificationsEnableHint')}
                    />
                    <Switch
                      checked={settings.dueDateRemindersEnabled}
                      disabled={notificationSaving || !settings.notificationsEnabled}
                      onCheckedChange={(checked) =>
                        void saveNotificationToggle({ dueDateRemindersEnabled: checked })
                      }
                      label={t('settings.dueReminders')}
                      description={t('settings.dueRemindersHint')}
                    />
                    <Switch
                      checked={settings.budgetAlertsEnabled}
                      disabled={notificationSaving || !settings.notificationsEnabled}
                      onCheckedChange={(checked) =>
                        void saveNotificationToggle({ budgetAlertsEnabled: checked })
                      }
                      label={t('settings.budgetAlerts')}
                      description={t('settings.budgetAlertsHint')}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Clock3 className="h-5 w-5 text-warning-500" aria-hidden="true" />
                      {t('settings.security')}
                    </CardTitle>
                    <CardDescription>{t('settings.securityDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="space-y-2">
                      <Select
                        id="idle-timeout"
                        label={t('settings.idleTimeout')}
                        hint={t('settings.idleTimeoutHint')}
                        value={String(settings.idleTimeoutMinutes)}
                        disabled={idleSaving}
                        onChange={(event) => void saveIdleTimeout(Number(event.target.value))}
                        options={SESSION_TIMEOUT_OPTIONS.map((minutes) => ({
                          value: String(minutes),
                          label: idleTimeoutLabel(minutes),
                        }))}
                        containerClassName="max-w-sm"
                      />
                      {settings.idleTimeoutMinutes === 0 && (
                        <p className="max-w-sm text-xs leading-relaxed text-content-muted">
                          {t('settings.idleNeverHint')}
                        </p>
                      )}
                    </div>
                    <div className="rounded-2xl border border-line p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <LockKeyhole className="h-5 w-5 text-brand-500" aria-hidden="true" />
                          <div>
                            <p className="flex items-center gap-2 text-sm font-semibold text-content">
                              {t('settings.appLock')}
                              {settings.appLockEnabled && (
                                <Badge variant="success" size="sm">
                                  {t('settings.appLockActive')}
                                </Badge>
                              )}
                            </p>
                            <p className="mt-1 text-xs text-content-muted">
                              {t('settings.appLockDescription')}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="secondary" size="sm" onClick={openLockPin}>
                            {settings.appLockEnabled
                              ? t('settings.setPin')
                              : t('settings.appLockEnable')}
                          </Button>
                          {settings.appLockEnabled && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setLockDisablePin('');
                                setLockDisableOpen(true);
                              }}
                            >
                              {t('settings.disableAppLock')}
                            </Button>
                          )}
                        </div>
                      </div>
                      <p className="mt-3 text-xs text-content-muted">
                        {t('settings.appLockEnableHint')}
                      </p>
                      {settings.appLockEnabled && (
                        <div className="mt-4 space-y-4 border-t border-line pt-4">
                          <Select
                            id="app-lock-delay"
                            label={t('settings.appLockDelay')}
                            hint={t('settings.appLockDelayHint')}
                            value={String(settings.appLockDelayMinutes ?? 0)}
                            onChange={(event) =>
                              void saveSetting(
                                { appLockDelayMinutes: Number(event.target.value) },
                                t('settings.saved'),
                              )
                            }
                            options={APP_LOCK_DELAY_OPTIONS.map((minutes) => ({
                              value: String(minutes),
                              label: appLockDelayLabel(minutes),
                            }))}
                            containerClassName="max-w-sm"
                          />
                          {biometricSupported && (
                            <Switch
                              checked={settings.biometricLockEnabled === true}
                              disabled={biometricSaving}
                              onCheckedChange={(checked) => void toggleBiometric(checked)}
                              label={t('settings.biometric')}
                              description={t('settings.biometricDescription')}
                            />
                          )}
                        </div>
                      )}
                    </div>
                    <div className="border-t border-line pt-4">
                      <Select
                        id="vault-auto-lock"
                        label={t('settings.vaultAutoLock')}
                        hint={t('settings.vaultAutoLockHint')}
                        value={String(settings.vaultAutoLockMinutes ?? 5)}
                        onChange={(event) =>
                          void saveSetting(
                            { vaultAutoLockMinutes: Number(event.target.value) },
                            t('settings.saved'),
                          )
                        }
                        options={VAULT_AUTO_LOCK_OPTIONS.map((minutes) => ({
                          value: String(minutes),
                          label: t('settings.minutes', { count: minutes }),
                        }))}
                        containerClassName="max-w-sm"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-muted p-4">
                      <div className="flex items-center gap-3">
                        <ShieldCheck className="h-5 w-5 text-income-700" aria-hidden="true" />
                        <div>
                          <p className="text-sm font-semibold text-content">
                            {t('settings.localProtection')}
                          </p>
                          <p className="mt-1 text-xs text-content-muted">
                            {t('settings.localProtectionDescription')}
                          </p>
                        </div>
                      </div>
                      <Badge variant="success">{t('settings.appLockActive')}</Badge>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Smartphone className="h-5 w-5 text-brand-500" aria-hidden="true" />
                      {t('settings.installSection')}
                    </CardTitle>
                    <CardDescription>{t('settings.installHint')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Button
                      variant="primary"
                      fullWidth
                      disabled={!installPrompt.available || installPrompt.installed}
                      leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => void installPrompt.install()}
                    >
                      {installPrompt.installed
                        ? t('settings.installedAlready')
                        : t('settings.installNow')}
                    </Button>
                    {!installPrompt.available && !installPrompt.installed && (
                      <p className="text-xs text-content-muted">
                        {t('settings.installUnavailable')}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-muted p-4">
                      <div>
                        <p className="text-sm font-semibold text-content">{t('settings.about')}</p>
                        <p className="mt-1 text-xs text-content-muted">
                          {t('settings.aboutDescription')}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        rightIcon={<ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => navigate('/settings/about')}
                      >
                        {t('settings.openAbout')}
                      </Button>
                    </div>
                    <Button
                      variant="danger"
                      fullWidth
                      leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                      onClick={signOut}
                    >
                      {t('auth.logout')}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            ),
          },
          {
            value: 'data',
            label: t('settings.tabs.data'),
            content: (
              <div className="grid gap-6">
                <DataPageRoute embedded />
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Database className="h-5 w-5 text-income-500" aria-hidden="true" />
                      {t('settings.data')}
                    </CardTitle>
                    <CardDescription>{t('settings.dataDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="rounded-2xl bg-surface-muted p-4 text-sm">
                      <p className="text-xs font-semibold uppercase tracking-wide text-content-muted">
                        {t('settings.lastBackup')}
                      </p>
                      <p className="mt-1 font-semibold text-content">
                        {settings.lastBackupAt
                          ? money.formatDate(settings.lastBackupAt)
                          : t('settings.neverBackedUp')}
                      </p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button
                        variant="secondary"
                        leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                        loading={busy === 'backup'}
                        disabled={busy != null && busy !== 'backup'}
                        onClick={() => void exportBackup()}
                      >
                        {t('settings.exportBackup')}
                      </Button>
                      <Button
                        variant="secondary"
                        leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
                        loading={busy === 'restore'}
                        disabled={busy != null}
                        onClick={() => restoreInputRef.current?.click()}
                      >
                        {t('settings.restoreBackup')}
                      </Button>
                    </div>
                    <p className="text-xs text-content-muted">{t('settings.exportBackupHint')}</p>
                    {import.meta.env.DEV && (
                      <div className="space-y-3">
                        <Button
                          variant="secondary"
                          loading={integrityBusy}
                          onClick={() => void checkIntegrity()}
                        >
                          {t('settings.integrity.run')}
                        </Button>
                        {integrityReport && (
                          <div
                            className="rounded-2xl border border-line bg-surface-muted/60 p-4 text-sm"
                            aria-live="polite"
                          >
                            <p className="font-semibold text-content">
                              {integrityReport.issues.length === 0
                                ? t('settings.integrity.clean')
                                : t('settings.integrity.issues', {
                                    count: integrityReport.issues.length,
                                  })}
                            </p>
                            <p className="mt-1 text-xs text-content-muted">
                              {t('settings.integrity.checkedAt', {
                                date: money.formatDate(integrityReport.checkedAt),
                              })}
                            </p>
                            {integrityReport.issues.length > 0 && (
                              <ul className="mt-3 list-disc space-y-1 pl-5 text-expense-700 dark:text-expense-300">
                                {integrityReport.issues.map((issue) => (
                                  <li key={issue}>{issue}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="sr-only"
                      onChange={(event) => void pickBackup(event)}
                    />
                    <div className="rounded-2xl border border-expense-200 bg-expense-50/60 p-4 dark:border-expense-500/30 dark:bg-expense-500/10">
                      <p className="text-sm font-semibold text-expense-800 dark:text-expense-200">
                        {t('settings.deleteAll')}
                      </p>
                      <p className="mt-1 text-xs text-expense-700/80 dark:text-expense-200/80">
                        {t('settings.deleteAllHint')}
                      </p>
                      <Button
                        variant="danger"
                        size="sm"
                        className="mt-3"
                        leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        loading={busy === 'delete'}
                        onClick={() => setDeleteStage(1)}
                      >
                        {t('settings.deleteAll')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ),
          },
          {
            value: 'currency',
            label: t('settings.tabs.currency'),
            content: (
              <div className="grid gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Languages className="h-5 w-5 text-brand-500" aria-hidden="true" />
                      {t('auth.language')}
                    </CardTitle>
                    <CardDescription>{t('settings.languageDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <LanguageSwitcher
                      onChange={(locale) => {
                        void saveLanguage(locale).catch(() =>
                          toast.error(t('settings.saveFailed')),
                        );
                      }}
                    />
                  </CardContent>
                </Card>
                <ExchangeRatesPage embedded />
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title={t('settings.profileDialogTitle')}
        description={t('settings.profileDescription')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setProfileOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={profileSaving} onClick={() => void saveProfile()}>
              {t('common.save')}
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            {avatarSrc ? (
              <img src={avatarSrc} alt="" className="h-16 w-16 rounded-2xl object-cover" />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-gradient text-lg font-bold text-white">
                {(nameDraft || user.displayName).slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Camera className="h-4 w-4" aria-hidden="true" />}
                onClick={() => avatarInputRef.current?.click()}
              >
                {t('settings.uploadAvatar')}
              </Button>
              {(avatarDraft !== null ? avatarDraft !== '' : Boolean(user.avatarUrl)) && (
                <Button variant="ghost" size="sm" onClick={() => setAvatarDraft('')}>
                  {t('settings.removeAvatar')}
                </Button>
              )}
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              onChange={(event) => {
                handleAvatarFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
          <p className="text-xs text-content-muted">{t('settings.avatarHint')}</p>
          <Input
            id="display-name"
            label={t('settings.name')}
            hint={t('settings.nameHint')}
            value={nameDraft}
            maxLength={40}
            onChange={(event) => setNameDraft(event.target.value)}
          />
        </div>
      </Dialog>

      <Dialog
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title={t('settings.passwordDialogTitle')}
        description={t('settings.passwordWeak')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPasswordOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={passwordSaving} onClick={() => void submitPassword()}>
              {t('settings.changePassword')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <PasswordInput
            id="current-password"
            label={t('settings.currentPassword')}
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <PasswordInput
            id="new-password"
            label={t('settings.newPassword')}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <PasswordInput
            id="confirm-password"
            label={t('settings.confirmPassword')}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </div>
      </Dialog>

      <Dialog
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        title={t('settings.vaultPinDialogTitle')}
        description={t('settings.vaultPinDescription')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setVaultOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={vaultSaving} onClick={() => void submitVaultPin()}>
              {t('settings.changeVaultPin')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <PasswordInput
            id="current-vault-pin"
            label={t('settings.currentVaultPin')}
            inputMode="numeric"
            maxLength={12}
            value={currentVaultPin}
            onChange={(event) => setCurrentVaultPin(event.target.value)}
          />
          <PasswordInput
            id="new-vault-pin"
            label={t('settings.newVaultPin')}
            hint={t('settings.vaultPinHint')}
            inputMode="numeric"
            maxLength={12}
            value={newVaultPin}
            onChange={(event) => setNewVaultPin(event.target.value)}
          />
          <PasswordInput
            id="confirm-vault-pin"
            label={t('settings.confirmVaultPin')}
            inputMode="numeric"
            maxLength={12}
            value={confirmVaultPin}
            onChange={(event) => setConfirmVaultPin(event.target.value)}
          />
        </div>
      </Dialog>

      <Dialog
        open={lockPinOpen}
        onClose={() => setLockPinOpen(false)}
        title={t('settings.setPin')}
        description={t('settings.appLockEnableHint')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLockPinOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={lockSaving} onClick={() => void submitLockPin()}>
              {t('settings.save')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <PasswordInput
            id="app-lock-pin"
            label={t('settings.pin')}
            hint={t('settings.pinHint')}
            inputMode="numeric"
            autoComplete="off"
            minLength={APP_LOCK_PIN_MIN_LENGTH}
            maxLength={APP_LOCK_PIN_MAX_LENGTH}
            value={lockPin}
            onChange={(event) => setLockPin(event.target.value.replace(/\D/g, ''))}
          />
          <PasswordInput
            id="app-lock-pin-confirm"
            label={t('settings.pinConfirm')}
            inputMode="numeric"
            autoComplete="off"
            maxLength={APP_LOCK_PIN_MAX_LENGTH}
            value={lockPinConfirm}
            onChange={(event) => setLockPinConfirm(event.target.value.replace(/\D/g, ''))}
          />
        </div>
      </Dialog>

      <Dialog
        open={lockDisableOpen}
        onClose={() => setLockDisableOpen(false)}
        title={t('settings.disableAppLock')}
        description={t('settings.appLockDescription')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLockDisableOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={lockSaving} onClick={() => void submitDisableLock()}>
              {t('settings.disableAppLock')}
            </Button>
          </div>
        }
      >
        <PasswordInput
          id="disable-lock-pin"
          label={t('settings.pin')}
          inputMode="numeric"
          autoComplete="off"
          maxLength={APP_LOCK_PIN_MAX_LENGTH}
          value={lockDisablePin}
          onChange={(event) => setLockDisablePin(event.target.value.replace(/\D/g, ''))}
        />
      </Dialog>

      <ConfirmDialog
        open={restoreOpen}
        onClose={() => {
          setRestoreOpen(false);
          setPendingBackup(null);
        }}
        onConfirm={() => void confirmRestore()}
        title={t('settings.restoreConfirmTitle')}
        description={t('settings.restoreConfirmDescription')}
        confirmLabel={t('settings.restoreBackup')}
        loading={busy === 'restore'}
      />

      <ConfirmDialog
        open={deleteStage === 1}
        onClose={() => setDeleteStage(0)}
        onConfirm={() => setDeleteStage(2)}
        title={t('settings.deleteFirstTitle')}
        description={t('settings.deleteFirstDescription')}
        confirmLabel={t('common.confirm')}
      />
      <ConfirmDialog
        open={deleteStage === 2}
        onClose={() => setDeleteStage(0)}
        onConfirm={() => void confirmDelete()}
        title={t('settings.deleteSecondTitle')}
        description={t('settings.deleteSecondDescription')}
        confirmLabel={t('settings.deleteAllConfirm')}
        loading={busy === 'delete'}
      />
    </div>
  );
}
