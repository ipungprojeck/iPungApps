import { Check, Languages } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { changeLanguage, localeDefinitions } from '@/i18n';
import { cn } from '@/lib/utils';

const VIEWPORT_MARGIN = 16;
const MENU_GAP = 8;
const CLOSE_DURATION = 150;

interface MenuPosition {
  left: number;
  top: number;
  maxHeight: number;
}

export function AuthLanguageMenu({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const selectedIndex = Math.max(
    0,
    localeDefinitions.findIndex((locale) => language.startsWith(locale.code)),
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const closeTimer = useRef<number | undefined>(undefined);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    setVisible(false);
    if (closeTimer.current !== undefined) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setMounted(false);
      setPosition(null);
      closeTimer.current = undefined;
    }, CLOSE_DURATION);
    if (restoreFocus) buttonRef.current?.focus();
  }, []);

  const updatePosition = useCallback(() => {
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!button || !menu) return;

    const buttonRect = button.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    const spaceBelow = viewportHeight - buttonRect.bottom - MENU_GAP - VIEWPORT_MARGIN;
    const spaceAbove = buttonRect.top - MENU_GAP - VIEWPORT_MARGIN;
    const fitsBelow = menuRect.height <= spaceBelow;
    const fitsAbove = menuRect.height <= spaceAbove;
    const placeBelow = fitsBelow || (!fitsAbove && spaceBelow >= spaceAbove);
    const maxHeight = Math.max(
      0,
      Math.min(viewportHeight - VIEWPORT_MARGIN * 2, placeBelow ? spaceBelow : spaceAbove),
    );
    const actualHeight = Math.min(menuRect.height, maxHeight);
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, buttonRect.right - menuRect.width),
      Math.max(VIEWPORT_MARGIN, viewportWidth - menuRect.width - VIEWPORT_MARGIN),
    );
    const preferredTop = placeBelow
      ? buttonRect.bottom + MENU_GAP
      : buttonRect.top - actualHeight - MENU_GAP;
    const top = Math.min(
      Math.max(VIEWPORT_MARGIN, preferredTop),
      viewportHeight - actualHeight - VIEWPORT_MARGIN,
    );

    setPosition({ left, top, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!mounted || !open) return;
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [mounted, open, updatePosition]);

  useEffect(() => {
    if (!open || !position) return;
    const frame = window.requestAnimationFrame(() => setVisible(true));
    if (!visible) optionRefs.current[activeIndex]?.focus({ preventScroll: true });
    return () => window.cancelAnimationFrame(frame);
  }, [activeIndex, open, position, visible]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu(true);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeMenu, open]);

  useEffect(
    () => () => {
      if (closeTimer.current !== undefined) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const toggleMenu = () => {
    if (open) {
      closeMenu();
      return;
    }
    if (closeTimer.current !== undefined) window.clearTimeout(closeTimer.current);
    closeTimer.current = undefined;
    setActiveIndex(selectedIndex);
    setPosition(null);
    setMounted(true);
    setOpen(true);
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const focusedIndex = optionRefs.current.findIndex(
      (option) => option === document.activeElement,
    );
    let nextIndex: number | undefined;
    if (event.key === 'ArrowDown') nextIndex = (focusedIndex + 1) % localeDefinitions.length;
    if (event.key === 'ArrowUp') {
      nextIndex = (focusedIndex - 1 + localeDefinitions.length) % localeDefinitions.length;
    }
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = localeDefinitions.length - 1;
    if (event.key === 'Tab') closeMenu();
    if (nextIndex === undefined) return;
    event.preventDefault();
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  };

  const menuStyle: CSSProperties = {
    left: position?.left ?? VIEWPORT_MARGIN,
    top: position?.top ?? VIEWPORT_MARGIN,
    visibility: position ? 'visible' : 'hidden',
    width: 'min(14rem, calc(100vw - 2rem))',
    minWidth: 'min(180px, calc(100vw - 2rem))',
    maxWidth: 'calc(100vw - 2rem)',
    maxHeight: position ? `${position.maxHeight}px` : 'calc(100vh - 2rem)',
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('auth.language')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={toggleMenu}
        className={cn(
          'flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-content-muted shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
          className,
        )}
      >
        <Languages className="h-5 w-5" aria-hidden="true" />
      </button>
      {mounted &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={t('auth.language')}
            onKeyDown={handleMenuKeyDown}
            style={menuStyle}
            className={`fixed z-[100] overflow-y-auto rounded-2xl border border-line bg-surface-raised p-2 text-content shadow-elevated outline-none transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none ${
              visible ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'
            }`}
          >
            <div className="px-3 pb-1 pt-1 text-xs font-medium text-content-muted">
              {t('auth.language')}
            </div>
            {localeDefinitions.map((locale, index) => {
              const selected = language.startsWith(locale.code);
              return (
                <button
                  key={locale.code}
                  ref={(element) => {
                    optionRefs.current[index] = element;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  tabIndex={activeIndex === index ? 0 : -1}
                  onClick={() => {
                    void changeLanguage(locale.code);
                    closeMenu(true);
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-content hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  <span aria-hidden="true" className="text-base">
                    {locale.flag}
                  </span>
                  <span className="flex-1">{t(locale.nameKey)}</span>
                  {selected && <Check className="h-4 w-4 text-brand-600 dark:text-brand-300" />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
