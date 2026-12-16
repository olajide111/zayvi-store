import type {LucideIcon} from "lucide-react";
import {
  Activity, Archive, BarChart3, Boxes, ClipboardList, CreditCard, FileText, Globe2,
  House, ImagePlus, Inbox, Layers3, Link2, Package, Palette, RotateCcw, ScanSearch, Settings, Store,
  ShieldCheck, Truck, Users, Warehouse, Calculator, TrendingUp, Printer,
} from "lucide-react";

/** Add a page once here; sidebar, mobile navigation and search consume this registry. */
export type AdminNavigationItem={title:string;href:`/admin${string}`;icon:LucideIcon;label?:string};
export type AdminNavigationGroup={label:string;items:readonly AdminNavigationItem[]};

export const customerPreview = {
  title: "Open Zayvi storefront",
  href: "/",
} as const;

export const adminPrimary = [
  { label: "Home", title: "Overview", href: "/admin/dashboard", icon: House },
  { label: "Orders", title: "Orders", href: "/admin/orders", icon: Package },
  { label: "Products", title: "Products", href: "/admin/products", icon: Layers3 },
  { label: "Inventory", title: "Inventory", href: "/admin/inventory", icon: Boxes },
  { label: "Payments", title: "Payments", href: "/admin/payments", icon: CreditCard },
] as const satisfies readonly AdminNavigationItem[];

export const adminGroups = [
  {
    label: "Operations",
    items: [
      { title: "Fulfilment & automation", href: "/admin/automation", icon: Truck },
      { title: "Staff workspace", href: "/admin/staff", icon: Users },
      { title: "Operations Inbox", href: "/admin/operations-inbox", icon: Inbox },
      { title: "Returns", href: "/admin/returns", icon: RotateCcw },
      { title: "Purchase Orders", href: "/admin/purchase-orders", icon: ClipboardList },
      { title: "Replenishment", href: "/admin/replenishment", icon: Warehouse },
      { title: "Customers", href: "/admin/customers", icon: Users },
      { title: "Suppliers", href: "/admin/suppliers", icon: Truck },
      { title: "Printful drafts", href: "/admin/printful", icon: Printer },
      { title: "Operations Audit", href: "/admin/operations-audit", icon: Archive },
    ],
  },
  {
    label: "Commerce intelligence",
    items: [
      { title: "Product Discovery", href: "/admin/discovery", icon: ScanSearch },
      { title: "Discovery Ranking", href: "/admin/discovery/ranking", icon: ScanSearch },
      { title: "Discovery source connections", href: "/admin/discovery/connections", icon: Link2 },
      { title: "Sourcing intelligence", href: "/admin/sourcing", icon: Boxes },
      { title: "Supplier Performance", href: "/admin/supplier-performance", icon: Activity },
      { title: "Cost and profit", href: "/admin/insights/costs", icon: Calculator },
      { title: "Forecast and trends", href: "/admin/insights/forecast", icon: TrendingUp },
    ],
  },
  {
    label: "Growth & billing",
    items: [
      { title: "Sales Analytics", href: "/admin/analytics", icon: BarChart3 },
      { title: "Marketing & sales growth", href: "/admin/growth", icon: Activity },
      { title: "Plans and billing", href: "/admin/billing", icon: CreditCard },
    ],
  },
  {
    label: "Stores",
    items: [
      { title: "Stores & pilots", href: "/admin/pilots", icon: Store },
      { title: "Store Templates", href: "/admin/pilots/default", icon: Layers3 },
      { title: "Hammy pilot", href: "/admin/pilots/hammy", icon: House },
    ],
  },
  {
    label: "Zayvi storefront",
    items: [
      { title: "Content publishing", href: "/admin/content", icon: FileText },
      { title: "Social links", href: "/admin/settings/social-links", icon: Link2 },
      { title: "Themes", href: "/admin/themes", icon: Palette },
      { title: "Product Images", href: "/admin/product-images", icon: ImagePlus },
    ],
  },
  {
    label: "Platform setup",
    items: [
      { title: "Setup & launch", href: "/admin/launch", icon: ShieldCheck },
      { title: "Design your store", href: "/admin/get-started", icon: Palette },
      { title: "Markets", href: "/admin/markets", icon: Globe2 },
      { title: "Shipping", href: "/admin/shipping", icon: Truck },
      { title: "System Readiness", href: "/admin/system-readiness", icon: ShieldCheck },
      { title: "Store setup", href: "/admin/settings", icon: Settings },
    ],
  },
] as const satisfies readonly AdminNavigationGroup[];

export const adminDestinations=[
 ...adminPrimary.map(item=>({...item,group:'Workspace'})),
 ...adminGroups.flatMap(({label,items})=>items.map(item=>({...item,group:label}))),
];

const adminKeywords:Record<string,string>={
 '/admin/pilots':'store pilots merchant workspace directory management ola launch catalogue seller preview registration marketplace',
 '/admin/pilots/default':'default store starter baseline template templates version reference',
 '/admin/pilots/hammy':'hammy my store custom fashion workspace launch departments',
 '/admin/discovery':'ai product ideas supplier feeds candidates insights',
 '/admin/discovery/ranking':'ai score market demand evidence insights',
 '/admin/discovery/connections':'supplier feeds cj dropshipping csv sources',
 '/admin/sourcing':'ai supplier offers allocation recommendations insights',
 '/admin/settings/social-links':'facebook instagram tiktok youtube social profiles footer',
 '/admin/content':'blog articles guides pages privacy terms contact about',
 '/admin/markets':'country countries nigeria uk currencies where sell',
 '/admin/settings':'start onboarding configuration settings',
 '/admin/returns':'refund returns requests',
 '/admin/payments':'kredal paypal square verify refund webhook',
 '/admin/growth':'marketing sales growth campaigns abandoned cart recovery conversion opportunities',
 '/admin/themes':'design appearance colours layout',
};
export function searchAdminPages(query:string){
 const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return terms.length?adminDestinations.filter(({title,href,group})=>{
  const text=`${title} ${group} ${adminKeywords[href]||''}`.toLowerCase();
  return terms.every(term=>text.includes(term));
 }):[];
}

export function isAdminRouteActive(pathname: string, href: string) {
  if (pathname === href) return true;
  if (href === "/admin" || href === "/admin/dashboard" || !pathname.startsWith(href + "/")) return false;
  // Prefer a named child page over its parent settings section.
  return !adminDestinations.some((item) =>
    item.href.startsWith(href + "/") &&
    (pathname === item.href || pathname.startsWith(item.href + "/")),
  );
}
