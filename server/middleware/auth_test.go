package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/stretchr/testify/assert"
	"herbst-server/db"
)

func init() {
	gin.SetMode(gin.TestMode)
}

// Helper to generate a valid JWT token for testing
func generateTestToken(userID uint, email string, isAdmin bool) string {
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, &Claims{
		UserID:  userID,
		Email:   email,
		IsAdmin: isAdmin,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
		},
	})
	tokenString, _ := token.SignedString(getJWTSecret())
	return tokenString
}

// Helper to generate an expired JWT token for testing
func generateExpiredToken() string {
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, &Claims{
		UserID:  1,
		Email:   "test@example.com",
		IsAdmin: false,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(-time.Hour)),
		},
	})
	tokenString, _ := token.SignedString(getJWTSecret())
	return tokenString
}

// TestAuthMiddleware_NoHeader is part of the Herbst Mud implementation.
func TestAuthMiddleware_NoHeader(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)

	AuthMiddleware(nil)(c)

	assert.Equal(t, http.StatusUnauthorized, w.Code)
	assert.Contains(t, w.Body.String(), "Authorization header required")
}

// TestAuthMiddleware_InvalidFormat is part of the Herbst Mud implementation.
func TestAuthMiddleware_InvalidFormat(t *testing.T) {
	tests := []struct {
		name   string
		header string
	}{
		{"No Bearer prefix", "some-token"},
		{"Empty after Bearer", "Bearer "},
		{"Wrong prefix", "Basic some-token"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest("GET", "/", nil)
			c.Request.Header.Set("Authorization", tt.header)

			AuthMiddleware(nil)(c)

			assert.Equal(t, http.StatusUnauthorized, w.Code)
		})
	}
}

// TestAuthMiddleware_ValidToken is part of the Herbst Mud implementation.
func TestAuthMiddleware_ValidToken(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Request.Header.Set("Authorization", "Bearer "+generateTestToken(1, "test@example.com", true))

	// Set up a nil db client in context (simulating routes without database access)
	c.Set("db_client", (*db.Client)(nil))

	AuthMiddleware(nil)(c)

	// Should pass through (Gin test context returns 200 when no handler writes a response)
	assert.Equal(t, http.StatusOK, w.Code)

	// Check context values
	userID, exists := c.Get("user_id")
	assert.True(t, exists)
	assert.Equal(t, uint(1), userID)

	email, exists := c.Get("email")
	assert.True(t, exists)
	assert.Equal(t, "test@example.com", email)

	isAdmin, exists := c.Get("is_admin")
	assert.True(t, exists)
	assert.Equal(t, true, isAdmin)
}

// TestAuthMiddleware_ExpiredToken is part of the Herbst Mud implementation.
func TestAuthMiddleware_ExpiredToken(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Request.Header.Set("Authorization", "Bearer "+generateExpiredToken())

	AuthMiddleware(nil)(c)

	assert.Equal(t, http.StatusUnauthorized, w.Code)
}

// TestAuthMiddleware_InvalidToken is part of the Herbst Mud implementation.
func TestAuthMiddleware_InvalidToken(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Request.Header.Set("Authorization", "Bearer invalid.token.here")

	AuthMiddleware(nil)(c)

	assert.Equal(t, http.StatusUnauthorized, w.Code)
}

// TestAdminMiddleware_NoUser is part of the Herbst Mud implementation.
func TestAdminMiddleware_NoUser(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)

	AdminMiddleware()(c)

	assert.Equal(t, http.StatusForbidden, w.Code)
	assert.Contains(t, w.Body.String(), "Admin access required")
}

// TestAdminMiddleware_NonAdminUser is part of the Herbst Mud implementation.
func TestAdminMiddleware_NonAdminUser(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Set("is_admin", false)

	AdminMiddleware()(c)

	assert.Equal(t, http.StatusForbidden, w.Code)
}

// TestAdminMiddleware_AdminUser is part of the Herbst Mud implementation.
func TestAdminMiddleware_AdminUser(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Set("is_admin", true)

	AdminMiddleware()(c)

	// Should pass through without writing response
	assert.Equal(t, http.StatusOK, w.Code)
}

// TestOptionalAuthMiddleware_NoHeader is part of the Herbst Mud implementation.
func TestOptionalAuthMiddleware_NoHeader(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Set("db_client", (*db.Client)(nil))

	OptionalAuthMiddleware(nil)(c)

	// Should pass through without setting user info
	assert.Equal(t, http.StatusOK, w.Code)
}

// TestOptionalAuthMiddleware_InvalidToken is part of the Herbst Mud implementation.
func TestOptionalAuthMiddleware_InvalidToken(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Request.Header.Set("Authorization", "Bearer invalid")
	c.Set("db_client", (*db.Client)(nil))

	OptionalAuthMiddleware(nil)(c)

	// Should pass through (optional auth doesn't fail on invalid token)
	assert.Equal(t, http.StatusOK, w.Code)
}

// TestOptionalAuthMiddleware_ValidToken is part of the Herbst Mud implementation.
func TestOptionalAuthMiddleware_ValidToken(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/", nil)
	c.Request.Header.Set("Authorization", "Bearer "+generateTestToken(1, "test@example.com", true))
	c.Set("db_client", (*db.Client)(nil))

	OptionalAuthMiddleware(nil)(c)

	// Should pass through and set user info
	userID, exists := c.Get("user_id")
	assert.True(t, exists)
	assert.Equal(t, uint(1), userID)
}

// TestValidationError is part of the Herbst Mud implementation.
func TestValidationError(t *testing.T) {
	err := &ValidationError{Message: "test error"}
	assert.Equal(t, "test error", err.Error())
}
