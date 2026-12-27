export const CONDITIONS = ["new", "used", "refurbished"] as const;
export type Condition = (typeof CONDITIONS)[number];
export const CONDITION_LABEL: Record<Condition, string> = { new: "New", used: "Used", refurbished: "Refurbished" };

export const AD_STATUSES = ["draft", "active", "reserved", "sold", "expired", "removed"] as const;
export type AdStatus = (typeof AD_STATUSES)[number];
export const MODERATION_STATUSES = ["pending", "approved", "rejected"] as const;

export const PAYMENT_ARRANGEMENTS = ["full_advance", "partial_advance", "custom", "cod", "cod_with_advance"] as const;
export type PaymentArrangement = (typeof PAYMENT_ARRANGEMENTS)[number];
export const PAYMENT_METHODS = ["bkash", "nagad", "rocket", "bank", "cash", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_STATUSES = ["pending", "partially_paid", "paid", "cod_due"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const DEAL_STATUSES = ["requested", "accepted", "agreed", "confirmed", "delivery_scheduled", "completed", "cancelled"] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];
export const DELIVERY_METHODS = ["courier", "local", "pickup"] as const;
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];

export const REPORT_REASONS = ["fake", "scam", "incorrect", "duplicate", "stolen", "spam", "prohibited", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  fake: "Fake advertisement", scam: "Scam or fraud", incorrect: "Incorrect product information", duplicate: "Duplicate advertisement",
  stolen: "Stolen or suspicious goods", spam: "Spam", prohibited: "Prohibited product", other: "Other",
};

export const ADMIN_PERMISSIONS = [
  "overview.view", "users.manage", "ads.manage", "reports.manage", "categories.manage", "settings.manage", "roles.manage", "email.manage", "security.view",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export function hasPermission(permissions: string[] | null | undefined, permission: string): boolean {
  return Boolean(permissions?.includes("*") || permissions?.includes(permission));
}

export const DEAL_TRANSITIONS: Record<string, DealStatus[]> = {
  requested: ["accepted", "cancelled"], accepted: ["agreed", "cancelled"], agreed: ["confirmed", "cancelled"],
  confirmed: ["delivery_scheduled", "cancelled"], delivery_scheduled: ["completed", "cancelled"], completed: [], cancelled: [],
};

export const PAYMENT_LABEL: Record<PaymentArrangement, string> = {
  full_advance: "Full advance payment", partial_advance: "Partial advance payment", custom: "Custom payment arrangement",
  cod: "Cash on Delivery", cod_with_advance: "COD with advance delivery charge",
};
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = { bkash: "bKash", nagad: "Nagad", rocket: "Rocket", bank: "Bank transfer", cash: "Cash", other: "Other" };
export const DELIVERY_LABEL: Record<DeliveryMethod, string> = { courier: "Courier delivery", local: "Local delivery", pickup: "Personal pickup" };

export const CATEGORY_SEED: { id: string; name: string; slug: string; icon: string; children: [string, string][] }[] = [
  { id: "cat_laptop", name: "Laptop", slug: "laptop", icon: "laptop", children: [["Gaming laptops", "gaming-laptops"], ["Business laptops", "business-laptops"], ["Ultrabooks", "ultrabooks"]] },
  { id: "cat_desktop", name: "Desktop PC", slug: "desktop-pc", icon: "desktop", children: [["Gaming desktops", "gaming-desktops"], ["All-in-one PCs", "all-in-one-pcs"], ["Workstations", "workstations"]] },
  { id: "cat_components", name: "Computer Components", slug: "computer-components", icon: "cpu", children: [["Processors", "processors"], ["Graphics cards", "graphics-cards"], ["Motherboards", "motherboards"], ["Memory and storage", "memory-storage"], ["Power supplies", "power-supplies"]] },
  { id: "cat_phone", name: "Smartphone", slug: "smartphone", icon: "smartphone", children: [["Android phones", "android-phones"], ["iPhone", "iphone"], ["Feature phones", "feature-phones"]] },
  { id: "cat_tablet", name: "Tablet", slug: "tablet", icon: "tablet", children: [["Android tablets", "android-tablets"], ["iPad", "ipad"]] },
  { id: "cat_smartwatch", name: "Smartwatch", slug: "smartwatch", icon: "watch", children: [["Fitness watches", "fitness-watches"], ["Smart watches", "smart-watches"]] },
  { id: "cat_console", name: "Gaming Console", slug: "gaming-console", icon: "gamepad", children: [["PlayStation", "playstation"], ["Xbox", "xbox"], ["Nintendo", "nintendo"], ["PC gaming accessories", "pc-gaming-accessories"]] },
  { id: "cat_monitor", name: "Monitor and Display", slug: "monitor-display", icon: "monitor", children: [["Computer monitors", "computer-monitors"], ["TVs and displays", "tvs-displays"]] },
  { id: "cat_keyboard", name: "Keyboard and Mouse", slug: "keyboard-mouse", icon: "keyboard", children: [["Keyboards", "keyboards"], ["Mouse", "mouse"], ["Gaming peripherals", "gaming-peripherals"]] },
  { id: "cat_audio", name: "Headphones and Audio", slug: "headphones-audio", icon: "headphones", children: [["Headphones", "headphones"], ["Earbuds", "earbuds"], ["Speakers", "speakers"] ] },
  { id: "cat_camera", name: "Camera and Photography", slug: "camera-photography", icon: "camera", children: [["Cameras", "cameras"], ["Lenses", "lenses"], ["Tripods and lighting", "tripods-lighting"]] },
  { id: "cat_network", name: "Networking Equipment", slug: "networking-equipment", icon: "network", children: [["Routers", "routers"], ["Switches", "switches"], ["Access points", "access-points"], ["Cables and adapters", "cables-adapters"]] },
  { id: "cat_gadgets", name: "Electronics Gadgets", slug: "electronics-gadgets", icon: "zap", children: [["Drones", "drones"], ["Action cameras", "action-cameras"], ["Smart home devices", "smart-home-devices"]] },
  { id: "cat_accessories", name: "Electronics Accessories", slug: "electronics-accessories", icon: "cable", children: [["Chargers and cables", "chargers-cables"], ["Cases and covers", "cases-covers"], ["Hubs and adapters", "hubs-adapters"]] },
  { id: "cat_parts", name: "Spare Parts", slug: "spare-parts", icon: "wrench", children: [["Laptop parts", "laptop-parts"], ["Phone parts", "phone-parts"], ["Console parts", "console-parts"], ["Other electronic parts", "other-electronic-parts"]] },
  { id: "cat_other", name: "Other Electronics", slug: "other-electronics", icon: "package", children: [["Electronics tools", "electronics-tools"], ["Other gadgets", "other-gadgets"]] },
];

export const money = (minor: number): string => `৳${(minor / 100).toLocaleString("en-BD", { maximumFractionDigits: 2 })}`;
export const dayKey = (at = Date.now()): number => Math.floor(at / 86_400_000) * 86_400_000;
