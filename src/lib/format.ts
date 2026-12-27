export const money = (minor: number): string => `৳${(minor / 100).toLocaleString("en-BD", { maximumFractionDigits: 2 })}`;
export const date = (at: number | null | undefined): string => at ? new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "short", year: "numeric" }).format(at) : "—";
export const dateTime = (at: number | null | undefined): string => at ? new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(at) : "—";
export const initials = (name: string): string => name.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
export const conditionLabel = (value: string): string => value === "new" ? "New" : value === "refurbished" ? "Refurbished" : "Used";
export const statusLabel = (value: string): string => value.replaceAll("_", " ").replace(/\b\w/g, (x) => x.toUpperCase());
