import type { ReactNode } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Drawer } from '@/components/ui/Drawer';
import { useMediaQuery } from '@/hooks/useMediaQuery';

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
  const isDesktop = useMediaQuery('(min-width: 768px)');

  if (isDesktop) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        title={title}
        description={description}
        size={size}
        footer={footer}
      >
        {children}
      </Dialog>
    );
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      side="bottom"
      title={title}
      description={description}
      footer={footer}
    >
      {children}
    </Drawer>
  );
}
