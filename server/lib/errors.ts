export class AppError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: Record<string, unknown>) { super(message); this.name = "AppError"; }
}
export const badRequest = (message: string, code = "BAD_REQUEST"): AppError => new AppError(400, code, message);
export const unauthorized = (): AppError => new AppError(401, "UNAUTHORIZED", "Sign in to continue.");
export const forbidden = (message = "You do not have permission to do that.", code = "FORBIDDEN"): AppError => new AppError(403, code, message);
export const notFound = (what = "Item"): AppError => new AppError(404, "NOT_FOUND", `${what} was not found.`);
export const notConfigured = (message: string): AppError => new AppError(503, "NOT_CONFIGURED", message);
export const conflict = (message: string, code = "CONFLICT"): AppError => new AppError(409, code, message);
