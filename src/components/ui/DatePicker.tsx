import { forwardRef } from 'react';
import { CalendarIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input, type InputProps } from './Input';

export type DatePickerProps = Omit<InputProps, 'type' | 'startAdornment'>;

export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(function DatePicker(
  { className, ...props },
  ref,
) {
  return (
    <Input
      {...props}
      ref={ref}
      type="date"
      className={cn('[&::-webkit-calendar-picker-indicator]:cursor-pointer', className)}
      startAdornment={<CalendarIcon className="h-4 w-4" aria-hidden="true" />}
    />
  );
});
