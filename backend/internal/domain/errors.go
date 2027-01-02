package domain

import "net/http"

// AppError menyelaraskan kode error standar di TRD.md Bab 7.2
type AppError struct {
	HTTPStatus int    `json:"-"`
	Code       string `json:"code"`
	Message    string `json:"message"`
	Details    any    `json:"details,omitempty"`
}

func (e *AppError) Error() string {
	return e.Code + ": " + e.Message
}

func NewError(status int, code, msg string, details ...any) *AppError {
	var d any
	if len(details) > 0 {
		d = details[0]
	}
	return &AppError{
		HTTPStatus: status,
		Code:       code,
		Message:    msg,
		Details:    d,
	}
}

func ErrUnauthorized(msg string) *AppError {
	return NewError(http.StatusUnauthorized, "UNAUTHORIZED", msg)
}

func ErrForbiddenRole(msg string) *AppError {
	return NewError(http.StatusForbidden, "FORBIDDEN_ROLE", msg)
}

func ErrNotFound(msg string) *AppError {
	return NewError(http.StatusNotFound, "NOT_FOUND", msg)
}

func ErrGateLocked(msg string, details ...any) *AppError {
	return NewError(http.StatusConflict, "GATE_LOCKED", msg, details...)
}

func ErrActivityFinalized() *AppError {
	return NewError(http.StatusConflict, "ACTIVITY_FINALIZED", "Kegiatan sudah berstatus final dan tidak dapat diubah lagi.")
}

func ErrUnresolvedCritical(count int) *AppError {
	return NewError(http.StatusConflict, "UNRESOLVED_CRITICAL_FINDING", "Masih ada temuan kritis yang menunggu keputusan Bendahara di Gerbang 2.", map[string]int{"kritis_menunggu": count})
}

func ErrAmbiguousRAB(count int) *AppError {
	return NewError(http.StatusConflict, "AMBIGUOUS_RAB_MAPPING", "Masih ada transaksi dengan pemetaan Pos RAB ambigu yang belum ditentukan.", map[string]int{"rab_ambigu": count})
}

func ErrIdempotencyConflict() *AppError {
	return NewError(http.StatusConflict, "IDEMPOTENCY_CONFLICT", "Idempotency-Key sudah digunakan untuk permintaan lain.")
}

func ErrInvalidFileType(msg string) *AppError {
	return NewError(http.StatusUnsupportedMediaType, "INVALID_FILE_TYPE", msg)
}

func ErrFileTooLarge(msg string) *AppError {
	return NewError(http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", msg)
}

func ErrQuotaExceeded(msg string) *AppError {
	return NewError(http.StatusUnprocessableEntity, "QUOTA_EXCEEDED", msg)
}

func ErrRABValidation(details any) *AppError {
	return NewError(http.StatusUnprocessableEntity, "RAB_VALIDATION_ERROR", "Satu atau lebih baris RAB tidak valid.", details)
}

func ErrReasonRequired(msg string) *AppError {
	return NewError(http.StatusUnprocessableEntity, "REASON_REQUIRED", msg)
}

func ErrBadRequest(msg string) *AppError {
	return NewError(http.StatusBadRequest, "BAD_REQUEST", msg)
}

func ErrRateLimited() *AppError {
	return NewError(http.StatusTooManyRequests, "RATE_LIMITED", "Terlalu banyak permintaan. Coba lagi sebentar lagi.")
}

func ErrAIUnavailable(msg string) *AppError {
	return NewError(http.StatusServiceUnavailable, "AI_PROVIDER_UNAVAILABLE", msg)
}

func ErrInternal(msg string) *AppError {
	return NewError(http.StatusInternalServerError, "INTERNAL_ERROR", msg)
}
