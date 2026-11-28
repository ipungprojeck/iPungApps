import type { ReactNode } from 'react';
import { ResponsiveDialog } from '@/components/ui/ResponsiveDialog';

interface PlanningEditorProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

export function PlanningEditor({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'lg',
}: PlanningEditorProps) {
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={footer}
      size={size}
    >
      {children}
    </ResponsiveDialog>
  );
}
