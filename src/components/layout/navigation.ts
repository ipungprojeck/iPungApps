import {
  ArrowLeftRight,
  BarChart3,
  CalendarClock,
  ChartPie,
  Database,
  HandCoins,
  LayoutDashboard,
  ListTree,
  PiggyBank,
  Settings,
  Store,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';

export interface NavigationItem {
  to: string;
  labelKey: string;
  icon: LucideIcon;
  end: boolean;
}

export const navigation: NavigationItem[] = [
  { to: '/', labelKey: 'navigation.dashboard', icon: LayoutDashboard, end: true },
  { to: '/transactions', labelKey: 'navigation.transactions', icon: ArrowLeftRight, end: false },
  { to: '/wallets', labelKey: 'navigation.wallets', icon: WalletCards, end: false },
  { to: '/categories', labelKey: 'navigation.categories', icon: ListTree, end: false },
  { to: '/recurring', labelKey: 'navigation.recurring', icon: CalendarClock, end: false },
  { to: '/budgets', labelKey: 'navigation.budgets', icon: ChartPie, end: false },
  { to: '/savings', labelKey: 'navigation.savings', icon: PiggyBank, end: false },
  { to: '/debts', labelKey: 'navigation.debts', icon: HandCoins, end: false },
  { to: '/business', labelKey: 'navigation.business', icon: Store, end: false },
  { to: '/reports', labelKey: 'navigation.reports', icon: BarChart3, end: false },
  { to: '/data', labelKey: 'navigation.data', icon: Database, end: false },
  { to: '/settings', labelKey: 'navigation.settings', icon: Settings, end: false },
];
