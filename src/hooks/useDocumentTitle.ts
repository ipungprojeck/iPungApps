import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

export function useDocumentTitle(title?: string) {
  const { t } = useTranslation();
  useEffect(() => {
    const appName = t('common.appName');
    document.title = title ? t('common.documentTitle', { title, appName }) : appName;
  }, [t, title]);
}
