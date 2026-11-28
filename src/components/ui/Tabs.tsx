import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TabItem<T extends string = string> {
  value: T;
  label: ReactNode;
  content: ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
}

export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value?: T;
  defaultValue?: T;
  onChange?: (value: T) => void;
  className?: string;
  'aria-label'?: string;
}

export function Tabs<T extends string = string>({
  items,
  value,
  defaultValue,
  onChange,
  className,
  'aria-label': ariaLabel,
}: TabsProps<T>) {
  const { t } = useTranslation();
  const resolvedAriaLabel = ariaLabel ?? t('tabs.label');
  const id = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [internalValue, setInternalValue] = useState<T | undefined>(defaultValue);
  const reduceMotion = useReducedMotion();
  const isControlled = value !== undefined;
  const firstEnabledItem = items.find((item) => !item.disabled);
  const requestedValue = isControlled ? value : (internalValue ?? defaultValue);
  const activeItem =
    items.find((item) => item.value === requestedValue && !item.disabled) ??
    (isControlled ? undefined : firstEnabledItem);
  const activeValue = activeItem?.value;
  const tabbableValue = activeValue ?? firstEnabledItem?.value;

  const selectTab = (nextItem: TabItem<T>) => {
    if (nextItem.disabled || nextItem.value === activeValue) return;
    if (!isControlled) setInternalValue(nextItem.value);
    onChange?.(nextItem.value);
  };

  const findEnabledIndex = (start: number, direction: 1 | -1) => {
    for (let step = 1; step < items.length; step += 1) {
      const index = (start + direction * step + items.length) % items.length;
      const item = items[index];
      if (item && !item.disabled) return index;
    }
    return -1;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    let nextIndex = -1;
    if (event.key === 'ArrowRight') nextIndex = findEnabledIndex(index, 1);
    if (event.key === 'ArrowLeft') nextIndex = findEnabledIndex(index, -1);
    if (event.key === 'Home') nextIndex = items.findIndex((item) => !item.disabled);
    if (event.key === 'End') {
      for (let itemIndex = items.length - 1; itemIndex >= 0; itemIndex -= 1) {
        const item = items[itemIndex];
        if (item && !item.disabled) {
          nextIndex = itemIndex;
          break;
        }
      }
    }

    if (nextIndex < 0) return;
    event.preventDefault();
    const nextItem = items[nextIndex];
    if (!nextItem) return;
    selectTab(nextItem);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className={cn('min-w-0', className)}>
      <div
        role="tablist"
        aria-label={resolvedAriaLabel}
        aria-orientation="horizontal"
        className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-line bg-surface-muted p-1 shadow-sm"
      >
        {items.map((item, index) => {
          const isActive = item.value === activeValue;
          const Icon = item.icon;
          const tabId = `${id}-tab-${index}`;
          const panelId = `${id}-panel-${index}`;

          return (
            <button
              key={item.value}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={panelId}
              disabled={item.disabled}
              tabIndex={!item.disabled && item.value === tabbableValue ? 0 : -1}
              onClick={() => selectTab(item)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'relative isolate inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none',
                isActive
                  ? 'text-content'
                  : 'text-content-muted hover:bg-surface/60 hover:text-content active:bg-surface',
              )}
            >
              {isActive && (
                <motion.span
                  layoutId={`${id}-active-tab`}
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-xl bg-surface shadow-sm ring-1 ring-line"
                  transition={
                    reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 34 }
                  }
                />
              )}
              {Icon && <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-4">
        {items.map((item, index) => {
          const isActive = item.value === activeValue;
          return (
            <div
              key={item.value}
              id={`${id}-panel-${index}`}
              role="tabpanel"
              aria-labelledby={`${id}-tab-${index}`}
              hidden={!isActive}
              tabIndex={0}
              className="rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500"
            >
              {item.content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
