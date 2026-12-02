import {
  ArrowLeftRight,
  CalendarDays,
  CalendarRange,
  ChartBarBig,
  Coins,
  CreditCard,
  FileUp,
  Gauge,
  Lock,
  Mail,
  Network,
  NotebookPen,
  ReceiptText,
  RefreshCw,
  ScrollText,
  SlidersHorizontal,
  Tags,
  Users,
  Wallet,
} from 'lucide-vue-next'
import type { MenuGroup, MenuItemDefinition } from '@/components/layout/menu'
import type { Role } from '@/types'

export interface SectionDefinition extends MenuGroup {
  path: string
  role: Role
}

export interface ModuleItemDefinition extends MenuItemDefinition {
  description: string
}

export interface ModuleSectionDefinition extends SectionDefinition {
  items: ModuleItemDefinition[]
}

export const dashboardsSection: SectionDefinition = {
  path: '/dashboards',
  label: 'menu.dashboards',
  role: 'DASHBOARDS',
  items: [
    { label: 'overview.menu', icon: Gauge, to: '/dashboards/overview' },
    { label: 'period-dashboard.menu', icon: CalendarRange, to: '/dashboards/period' },
    { label: 'composition.menu', icon: ChartBarBig, to: '/dashboards/composition' },
  ],
}

export const financialSection: ModuleSectionDefinition = {
  path: '/financial',
  label: 'menu.financial',
  role: 'FINANCIAL',
  items: [
    {
      label: 'movement.menu',
      icon: NotebookPen,
      to: '/financial/movements',
      description: 'module-home.items.movement',
      group: 'menu.financial-entries',
    },
    {
      label: 'recurrent-movement.menu',
      icon: RefreshCw,
      to: '/financial/recurring-movements',
      description: 'module-home.items.recurrent-movement',
    },
    {
      label: 'imports.menu',
      icon: FileUp,
      to: '/financial/imports',
      description: 'module-home.items.import',
    },
    {
      label: 'balance.menu',
      icon: Coins,
      to: '/financial/balances',
      description: 'module-home.items.balance',
      group: 'menu.financial-wallets',
    },
    {
      label: 'statement.menu',
      icon: ScrollText,
      to: '/financial/statement',
      description: 'module-home.items.statement',
    },
    {
      label: 'transfer.menu',
      icon: ArrowLeftRight,
      to: '/financial/transfers',
      description: 'module-home.items.transfer',
    },
    {
      label: 'credit-card-invoice.menu',
      icon: ReceiptText,
      to: '/financial/invoices',
      description: 'module-home.items.credit-card-invoice',
      group: 'menu.financial-cards',
    },
    {
      label: 'financial-period.menu',
      icon: CalendarDays,
      to: '/financial/periods',
      description: 'module-home.items.financial-period',
      group: 'menu.financial-period',
    },
    {
      label: 'period-closing.menu',
      icon: Lock,
      to: '/financial/closing',
      description: 'module-home.items.period-closing',
    },
  ],
}

export const registrationSection: ModuleSectionDefinition = {
  path: '/registration',
  label: 'menu.registration',
  role: 'REGISTRATION',
  items: [
    {
      label: 'wallet.menu',
      icon: Wallet,
      to: '/registration/wallets',
      description: 'module-home.items.wallet',
      group: 'menu.registration-money',
    },
    {
      label: 'card.menu',
      icon: CreditCard,
      to: '/registration/cards',
      description: 'module-home.items.card',
    },
    {
      label: 'classification.menu',
      icon: Tags,
      to: '/registration/classifications',
      description: 'module-home.items.classification',
      group: 'menu.registration-organization',
    },
    {
      label: 'cost-center.menu',
      icon: Network,
      to: '/registration/cost-centers',
      description: 'module-home.items.cost-center',
    },
  ],
}

export const configurationSection: ModuleSectionDefinition = {
  path: '/configuration',
  label: 'menu.configuration',
  role: 'ADMINISTRATION',
  items: [
    {
      label: 'users.menu',
      icon: Users,
      to: '/configuration/users',
      description: 'module-home.items.users',
    },
    {
      label: 'settings.menu',
      icon: SlidersHorizontal,
      to: '/configuration/settings',
      description: 'module-home.items.settings',
    },
    {
      label: 'mail-settings.menu',
      icon: Mail,
      to: '/configuration/mail',
      description: 'module-home.items.mail',
    },
  ],
}

export const sections: SectionDefinition[] = [
  dashboardsSection,
  financialSection,
  registrationSection,
  configurationSection,
]
