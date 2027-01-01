import {
  History,
  LayoutDashboard,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
};

// Only list routes that actually exist as real pages. As new dashboard
// pages ship (scan history, account settings, etc.), add them here —
// this is the only file you need to touch to extend the nav.
export const navItems: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Scan history", href: "/dashboard/history", icon: History },
  { title: "Settings", href: "/dashboard/settings", icon: Settings },
];
