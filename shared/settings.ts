export interface AllSettings {
  site: { siteName: string; tagline: string; supportEmail: string; supportPhone: string; logoUrl: string; homeTitle: string; homeDescription: string; notice: string };
  email: { senderEmail: string; senderName: string };
  seo: { titleSuffix: string; allowIndexing: boolean; socialImageUrl: string };
  notifications: { newMessageEmail: boolean; favoritePriceEmail: boolean; dealEmail: boolean };
  policies: { terms: string; privacy: string; rules: string };
}
export const DEFAULT_SETTINGS: AllSettings = {
  site: {
    siteName: "Nearbuy", tagline: "Buy and sell electronics, directly with people near you.", supportEmail: "", supportPhone: "", logoUrl: "",
    homeTitle: "Nearbuy · Buy and sell electronics nearby",
    homeDescription: "A classified advertisement marketplace for laptops, phones, computer parts, gadgets and electronics spare parts in Bangladesh.",
    notice: "Nearbuy connects buyers and sellers. Payments and delivery are arranged directly between both parties.",
  },
  email: { senderEmail: "", senderName: "Nearbuy" },
  seo: { titleSuffix: "Nearbuy", allowIndexing: true, socialImageUrl: "" },
  notifications: { newMessageEmail: true, favoritePriceEmail: true, dealEmail: true },
  policies: {
    terms: "Nearbuy is a classified advertisement marketplace. Buyers and sellers communicate directly and arrange payment, inspection and delivery themselves. Nearbuy does not process, hold or guarantee payments. Never send money before verifying the item and the other party.",
    privacy: "Your name and public location are visible on your seller profile. Phone, email and date of birth are private by default and are only shown when you explicitly allow it. Private messages, deals, delivery destinations and payment proofs are visible only to their participants. Authorized moderators can access report-related conversations and files only through audited, report-scoped tools.",
    rules: "List accurate electronics advertisements with real photographs and honest condition details. Do not list stolen, prohibited or fraudulent items. Sellers must honour agreed deals and buyers must confirm completion accurately.",
  },
};
