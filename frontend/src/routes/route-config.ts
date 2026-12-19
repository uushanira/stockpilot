import type { LucideIcon } from 'lucide-react';
import {
  Activity, Archive, Bell, Boxes, Building2, ClipboardList, CreditCard, FileBarChart2, FileText,
  FolderTree, LayoutDashboard, Package, Receipt, Settings2, Shield, Truck, Users, Warehouse,
} from 'lucide-react';
import type { Permission } from '@/utils/permissions';

export interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  permission: Permission;
}

export interface NavigationGroup { label: string; items: NavigationItem[] }

export const navigationGroups: NavigationGroup[] = [
  { label: 'Overview', items: [{ label: 'Dashboard', path: '/', icon: LayoutDashboard, permission: 'operational' }] },
  { label: 'Catalog', items: [
    { label: 'Products', path: '/products', icon: Package, permission: 'operational' },
    { label: 'Categories', path: '/categories', icon: FolderTree, permission: 'operational' },
    { label: 'Warehouses', path: '/warehouses', icon: Warehouse, permission: 'operational' },
  ] },
  { label: 'Inventory', items: [
    { label: 'Inventory', path: '/inventory', icon: Boxes, permission: 'operational' },
    { label: 'Stock movements', path: '/stock-movements', icon: Activity, permission: 'operational' },
    { label: 'Low-stock items', path: '/inventory/low-stock', icon: Archive, permission: 'operational' },
  ] },
  { label: 'Business partners', items: [
    { label: 'Suppliers', path: '/suppliers', icon: Truck, permission: 'operational' },
    { label: 'Customers', path: '/customers', icon: Users, permission: 'operational' },
  ] },
  { label: 'Purchasing', items: [
    { label: 'Purchase orders', path: '/purchase-orders', icon: ClipboardList, permission: 'operational' },
    { label: 'Goods receipts', path: '/goods-receipts', icon: Receipt, permission: 'operational' },
  ] },
  { label: 'Sales', items: [
    { label: 'Sales orders', path: '/sales-orders', icon: FileText, permission: 'operational' },
    { label: 'Sales shipments', path: '/sales-shipments', icon: Truck, permission: 'operational' },
  ] },
  { label: 'Billing', items: [
    { label: 'Invoices', path: '/invoices', icon: Receipt, permission: 'operational' },
    { label: 'Payments', path: '/payments', icon: CreditCard, permission: 'operational' },
  ] },
  { label: 'Monitoring', items: [
    { label: 'Notifications', path: '/notifications', icon: Bell, permission: 'operational' },
    { label: 'Reports', path: '/reports', icon: FileBarChart2, permission: 'operational' },
    { label: 'Audit logs', path: '/audit-logs', icon: Shield, permission: 'admin' },
  ] },
  { label: 'Administration', items: [
    { label: 'Company settings', path: '/settings/company', icon: Building2, permission: 'operational' },
    { label: 'Tax rates', path: '/settings/tax-rates', icon: Settings2, permission: 'operational' },
    { label: 'User directory', path: '/users', icon: Users, permission: 'user-directory' },
  ] },
];

export const pageTitles: Record<string, string> = Object.fromEntries(
  navigationGroups.flatMap((group) => group.items.map((item) => [item.path, item.label])),
);
pageTitles['/profile'] = 'Your profile';

export const routesByPermission: Record<string, Permission> = Object.fromEntries(
  navigationGroups.flatMap((group) => group.items.map((item) => [item.path, item.permission])),
);
