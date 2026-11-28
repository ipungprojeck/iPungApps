import {
  ArrowLeftRight,
  BarChart3,
  ChartPie,
  HandCoins,
  LayoutDashboard,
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

export interface NavigationGroup {
  labelKey: string;
  items: NavigationItem[];
}

const dashboardItem: NavigationItem = {
  to: '/',
  labelKey: 'navigation.dashboard',
  icon: LayoutDashboard,
  end: true,
};

const transactionsItem: NavigationItem = {
  to: '/transactions',
  labelKey: 'navigation.transactions',
  icon: ArrowLeftRight,
  end: false,
};

const walletsItem: NavigationItem = {
  to: '/wallets',
  labelKey: 'navigation.wallets',
  icon: WalletCards,
  end: false,
};

const planningItem: NavigationItem = {
  to: '/planning',
  labelKey: 'navigation.planning',
  icon: ChartPie,
  end: false,
};

const debtsItem: NavigationItem = {
  to: '/debts',
  labelKey: 'navigation.debts',
  icon: HandCoins,
  end: false,
};

const businessItem: NavigationItem = {
  to: '/business',
  labelKey: 'navigation.business',
  icon: Store,
  end: false,
};

const reportsItem: NavigationItem = {
  to: '/reports',
  labelKey: 'navigation.reports',
  icon: BarChart3,
  end: false,
};

const settingsItem: NavigationItem = {
  to: '/settings',
  labelKey: 'navigation.settings',
  icon: Settings,
  end: false,
};

export const navigationGroups: NavigationGroup[] = [
  {
    labelKey: 'navigation.groups.finance',
    items: [dashboardItem, transactionsItem, walletsItem, planningItem],
  },
  {
    labelKey: 'navigation.groups.debtBusiness',
    items: [debtsItem, businessItem],
  },
  {
    labelKey: 'navigation.groups.analysis',
    items: [reportsItem],
  },
  {
    labelKey: 'navigation.groups.account',
    items: [settingsItem],
  },
];

export const navigation: NavigationItem[] = navigationGroups.flatMap((group) => group.items);

export const mobilePrimaryNavigation: NavigationItem[] = [
  dashboardItem,
  transactionsItem,
  debtsItem,
];
