package middleware

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/golang-jwt/jwt/v5"

	"lpjin/backend/internal/domain"
)

type ctxKey string

const userCtxKey ctxKey = "lpjin_user_ctx"

func WithUser(ctx context.Context, u domain.UserContext) context.Context {
	return context.WithValue(ctx, userCtxKey, u)
}

func UserFromContext(ctx context.Context) (domain.UserContext, bool) {
	u, ok := ctx.Value(userCtxKey).(domain.UserContext)
	return u, ok
}

// SupabaseJWTAuth memverifikasi signature, algoritma HS256, dan exp JWT Supabase (SEC-01).
// Tidak pernah mempercayai user_id dari body/query request.
func SupabaseJWTAuth(jwtSecret string) func(http.Handler) http.Handler {
	secretBytes := []byte(jwtSecret)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
			if authHeader == "" {
				// Izinkan query ?access_token= khusus untuk EventSource SSE yang tidak bisa mengirim custom header
				if strings.HasSuffix(r.URL.Path, "/events") {
					if qTok := strings.TrimSpace(r.URL.Query().Get("access_token")); qTok != "" {
						authHeader = "Bearer " + qTok
					}
				}
			}
			if !strings.HasPrefix(authHeader, "Bearer ") {
				WriteAppError(w, domain.ErrUnauthorized("Header Authorization Bearer token wajib disertakan."))
				return
			}
			tokenStr := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
			if tokenStr == "" || len(secretBytes) == 0 {
				WriteAppError(w, domain.ErrUnauthorized("Token tidak valid atau autentikasi server belum dikonfigurasi."))
				return
			}

			claims := jwt.MapClaims{}
			token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
				if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
					return nil, fmt.Errorf("algoritma JWT tidak didukung: %v", t.Header["alg"])
				}
				return secretBytes, nil
			}, jwt.WithValidMethods([]string{"HS256", "HS384", "HS512"}), jwt.WithExpirationRequired())
			if err != nil || !token.Valid {
				WriteAppError(w, domain.ErrUnauthorized("Sesi masuk tidak valid atau telah kedaluwarsa."))
				return
			}

			sub, _ := claims["sub"].(string)
			if strings.TrimSpace(sub) == "" {
				WriteAppError(w, domain.ErrUnauthorized("Token tidak memuat identitas pengguna (sub)."))
				return
			}
			email, _ := claims["email"].(string)
			nama := email
			if meta, ok := claims["user_metadata"].(map[string]any); ok {
				if full, ok2 := meta["full_name"].(string); ok2 && strings.TrimSpace(full) != "" {
					nama = full
				}
			}

			ctx := WithUser(r.Context(), domain.UserContext{
				UserID: sub,
				Email:  email,
				Nama:   nama,
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}
