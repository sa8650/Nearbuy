import { z } from "zod";
import type { Ctx } from "../env";
import { AppError } from "./errors";
export { z };
export async function readBody<S extends z.ZodType>(c: Ctx, schema: S): Promise<z.output<S>> {
  let raw: unknown; try { raw = await c.req.json(); } catch { throw new AppError(400, "INVALID_JSON", "The request could not be read."); }
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join(".") || "form"] ??= issue.message.startsWith("Invalid option") ? "Choose one of the listed options." : issue.message.startsWith("Invalid input") ? "This field is missing or not valid." : issue.message;
  throw new AppError(422, "VALIDATION", Object.values(fields)[0] ?? "Check the form and try again.", { fields });
}
export const text = (label: string, min: number, max: number) => z.string({ error: `${label} is required.` }).trim().min(min, min > 1 ? `${label} must be at least ${min} characters.` : `${label} is required.`).max(max, `${label} must be at most ${max} characters.`);
export const optionalText = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`).optional().default("");
export const email = z.string({ error: "Email is required." }).trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address."));
export const password = z.string({ error: "Password is required." }).min(10, "Use at least 10 characters.").max(128, "Use at most 128 characters.").refine((v) => /[a-z]/i.test(v) && /[^a-z]/i.test(v), "Include letters and at least one number or symbol.");
export const otp = z.string({ error: "Enter the six-digit code." }).trim().regex(/^\d{6}$/, "Enter the six-digit code.");
export const phone = z.string({ error: "Mobile number is required." }).trim().transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+?88)(?=01)/, "")).pipe(z.string().regex(/^01[3-9]\d{8}$/, "Enter an 11-digit mobile number."));
export const optionalPhone = z.union([z.literal(""), phone]).optional().default("");
export const id = z.string().trim().min(3).max(80);
export const minor = z.number().int("Enter a valid amount in poisha.").min(0).max(10_000_000_00);
export const jsonObject = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).refine((v) => Object.keys(v).length <= 30, "Keep specifications under 30 fields.").optional().default({});
export const location = z.object({ division: optionalText(80), district: text("District", 1, 80), area: optionalText(100), upazila: optionalText(100) });
