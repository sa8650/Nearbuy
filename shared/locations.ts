import raw from "./locations.json";

export interface LocationRow { division: string; district: string; upazila: string; area: string; level: "division" | "district" | "upazila" | "area" }
export const LOCATIONS = raw as LocationRow[];
export const DIVISIONS = [...new Set(LOCATIONS.filter((l) => l.level === "division").map((l) => l.division))];
export const DISTRICTS = [...new Set(LOCATIONS.filter((l) => l.level === "district").map((l) => l.district))];
export const isDistrict = (value: string): boolean => DISTRICTS.includes(value);
export const isArea = (district: string, area: string): boolean => LOCATIONS.some((l) => l.district === district && (l.area === area || l.upazila === area));
export const divisionFor = (district: string): string => LOCATIONS.find((l) => l.level === "district" && l.district === district)?.division ?? "";
export const locationLabel = (division: string, district: string, area: string): string => [area || district, district, division].filter(Boolean).join(", ");
