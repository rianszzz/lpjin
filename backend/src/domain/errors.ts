export class AppError extends Error {
  readonly httpStatus: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(httpStatus: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.httpStatus = httpStatus;
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

export const errUnauthorized = (msg: string) => new AppError(401, "UNAUTHORIZED", msg);
export const errForbiddenRole = (msg: string) => new AppError(403, "FORBIDDEN_ROLE", msg);
export const errNotFound = (msg: string) => new AppError(404, "NOT_FOUND", msg);
export const errGateLocked = (msg: string, details?: unknown) =>
  new AppError(409, "GATE_LOCKED", msg, details);
export const errActivityFinalized = () =>
  new AppError(
    409,
    "ACTIVITY_FINALIZED",
    "Kegiatan sudah berstatus final dan tidak dapat diubah lagi.",
  );
export const errUnresolvedCritical = (count: number) =>
  new AppError(
    409,
    "UNRESOLVED_CRITICAL_FINDING",
    "Masih ada temuan kritis yang menunggu keputusan Bendahara di Gerbang 2.",
    { kritis_menunggu: count },
  );
export const errAmbiguousRAB = (count: number) =>
  new AppError(
    409,
    "AMBIGUOUS_RAB_MAPPING",
    "Masih ada transaksi dengan pemetaan Pos RAB ambigu yang belum ditentukan.",
    { rab_ambigu: count },
  );
export const errIdempotencyConflict = () =>
  new AppError(409, "IDEMPOTENCY_CONFLICT", "Idempotency-Key sudah digunakan untuk permintaan lain.");
export const errInvalidFileType = (msg: string) => new AppError(415, "INVALID_FILE_TYPE", msg);
export const errFileTooLarge = (msg: string) => new AppError(413, "FILE_TOO_LARGE", msg);
export const errQuotaExceeded = (msg: string) => new AppError(422, "QUOTA_EXCEEDED", msg);
export const errRABValidation = (details: unknown) =>
  new AppError(422, "RAB_VALIDATION_ERROR", "Satu atau lebih baris RAB tidak valid.", details);
export const errReasonRequired = (msg: string) => new AppError(422, "REASON_REQUIRED", msg);
export const errBadRequest = (msg: string) => new AppError(400, "BAD_REQUEST", msg);
export const errRateLimited = () =>
  new AppError(429, "RATE_LIMITED", "Terlalu banyak permintaan. Coba lagi sebentar lagi.");
export const errAIUnavailable = (msg: string) =>
  new AppError(503, "AI_PROVIDER_UNAVAILABLE", msg);
export const errInternal = (msg: string) => new AppError(500, "INTERNAL_ERROR", msg);
