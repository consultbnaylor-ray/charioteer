/**
 * Every place in the app. The drawer renders this list.
 * Add a new section here when you add a screen. Do not leave it only in a tab.
 */
import { OUTSIDE_SECTION_LABEL } from '@/domain/outsideSection';

export type MenuIcon =
  | 'sun'
  | 'check'
  | 'breath'
  | 'chat'
  | 'people'
  | 'star'
  | 'pulse'
  | 'plan'
  | 'workout'
  | 'path'
  | 'stats'
  | 'meal'
  | 'body'
  | 'photo'
  | 'board'
  | 'glass'
  | 'book'
  | 'quote'
  | 'person'
  | 'bell'
  | 'lock'
  | 'card'
  | 'help'
  | 'leave';

export type MenuGroup = 'main' | 'tools' | 'account';

export type AppSection = {
  id: string;
  label: string;
  href: string;
  /** Short name for the bottom tab bar. */
  tabLabel?: string;
  tab?: boolean;
  sos?: boolean;
  signOut?: boolean;
  /** Only listed when the App Store paywall is switched on in this build. */
  paywall?: boolean;
  /** Drawn beside the label in the menu. The row label is the accessible name. */
  icon: MenuIcon;
  /** Menu cluster. Help and Sign out sit after the named groups. */
  group?: MenuGroup;
};

/** The Breathe screen's full name. The bottom tab keeps the short 'Breathe' so all six tabs stay one size. */
export const BREATHE_SECTION_TITLE = 'Breath Work and Meditation';

export const MENU_GROUPS: readonly { id: MenuGroup; label: string }[] = [
  { id: 'main', label: 'Main' },
  { id: 'tools', label: 'Tools' },
  { id: 'account', label: 'Account' },
];

export const APP_SECTIONS: readonly AppSection[] = [
  { id: 'today', label: 'Today', href: '/home', tab: true, icon: 'sun', group: 'main' },
  { id: 'check-in', label: 'Check-in', href: '/check-in', tab: true, icon: 'check', group: 'main' },
  { id: 'breathe', label: BREATHE_SECTION_TITLE, href: '/breathe', tab: true, tabLabel: 'Breathe', icon: 'breath', group: 'main' },
  { id: 'thumos', label: 'Thumos', href: '/thumos', tab: true, icon: 'chat', group: 'main' },
  { id: 'people', label: 'People', href: '/people', tab: true, icon: 'people', group: 'main' },
  { id: 'gratitude', label: 'Gratitude Diary', href: '/gratitude', tab: true, tabLabel: 'Gratitude', icon: 'star', group: 'main' },
  { id: 'health', label: 'Health Stats', href: '/health', icon: 'pulse', group: 'tools' },
  { id: 'nutrition', label: 'Nutrition', href: '/nutrition', icon: 'meal', group: 'tools' },
  { id: 'body', label: 'Body: weight, waist and BMI', href: '/weight-waist', icon: 'body', group: 'tools' },
  { id: 'health-plan', label: 'Health Plan', href: '/health-plan', icon: 'plan', group: 'tools' },
  { id: 'workouts', label: 'Workouts', href: '/workouts', icon: 'workout', group: 'tools' },
  { id: 'outside', label: OUTSIDE_SECTION_LABEL, href: '/outside', icon: 'path', group: 'tools' },
  { id: 'photos', label: 'Progress photos', href: '/photos', icon: 'photo', group: 'tools' },
  { id: 'shared-photos', label: 'Shared Photos', href: '/shared-photos', icon: 'photo', group: 'tools' },
  { id: 'vision', label: 'Vision Board', href: '/vision', icon: 'board', group: 'tools' },
  { id: 'units', label: 'Drinks & units calculator', href: '/units', icon: 'glass', group: 'tools' },
  { id: 'quotes', label: 'Stoic & Classical Wisdom', href: '/quotes', icon: 'quote', group: 'tools' },
  { id: 'library', label: 'Library', href: '/library', icon: 'book', group: 'tools' },
  { id: 'you', label: 'You', href: '/profile', icon: 'person', group: 'account' },
  { id: 'subscription', label: 'Subscription', href: '/subscription', icon: 'card', group: 'account', paywall: true },
  { id: 'notifications', label: 'Notifications', href: '/notifications', icon: 'bell', group: 'account' },
  { id: 'privacy', label: 'Privacy & consent', href: '/privacy', icon: 'lock', group: 'account' },
  { id: 'help', label: 'Help & crisis lines', href: '/help', sos: true, icon: 'help' },
  { id: 'sign-out', label: 'Sign out', href: '', signOut: true, icon: 'leave' },
];

/** The menu rows for this build. Subscription hides while the paywall flag is off. */
export function menuSections(paywallOn: boolean, sections: readonly AppSection[] = APP_SECTIONS): AppSection[] {
  return sections.filter((section) => paywallOn || !section.paywall);
}

export const TAB_SECTIONS = APP_SECTIONS.filter((section) => section.tab);

/** Menu row highlight. Exact screen match, the same rule Health Plan uses. People also covers an open chat. */
export function menuSectionActive(pathname: string, href: string): boolean {
  return href !== '' && (pathname === href || (href === '/people' && pathname.startsWith('/chat')));
}
