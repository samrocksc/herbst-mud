package routes

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"herbst-server/dblog"
	"herbst-server/middleware"
	"herbst-server/service"
)

// RegisterEquipmentEquipRoutes registers the protected equip/unequip action
// routes (TASK-004 / ADR-0005). Both live under the /api group with
// AuthMiddleware: the item must belong to the character addressed by the
// character_id query param, and that character must belong to the
// authenticated user.
func RegisterEquipmentEquipRoutes(router *gin.Engine, services *service.Container) {
	players := router.Group("/api")
	players.Use(middleware.AuthMiddleware(nil))
	{
		players.PUT("/equipment/:id/equip", equipRoute(services.Equip))
		players.PUT("/equipment/:id/unequip", unequipRoute(services.Equip))
	}
}

// equipCharacterID resolves the acting character for equip/unequip requests.
// The player-endpoint convention is the character_id query param (same as the
// buy endpoint); the JSON body field is accepted as a fallback so existing
// callers that post {character_id} keep working.
func equipCharacterID(c *gin.Context, body *struct {
	CharacterID int `json:"character_id"`
}) (int, error) {
	if charID, err := strconv.Atoi(c.Query("character_id")); err == nil {
		return charID, nil
	}
	if c.Request.ContentLength > 0 {
		if err := c.ShouldBindJSON(body); err != nil {
			return 0, err
		}
		return body.CharacterID, nil
	}
	return 0, errors.New("character_id required")
}

// equipRoute handles PUT /api/equipment/:id/equip.
func equipRoute(svc service.EquipmentEquipService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid equipment ID"})
			return
		}

		userID, ok := equipUserID(c)
		if !ok {
			return
		}

		var body struct {
			CharacterID int `json:"character_id"`
		}
		characterID, err := equipCharacterID(c, &body)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "character_id query param required"})
			return
		}

		result, err := svc.Equip(c.Request.Context(), service.EquipInput{
			ItemID:      id,
			CharacterID: characterID,
			UserID:      userID,
		})
		if err != nil {
			equipErrorResponse(c, err, id, characterID)
			return
		}

		slog.Info("item equipped",
			slog.String("service", "equipment"),
			slog.Int("item_id", id),
			slog.String("slot", result.Slot),
			slog.Int("character_id", characterID))
		c.JSON(http.StatusOK, gin.H{
			"success":         true,
			"message":         result.Message,
			"item_id":         result.ItemID,
			"slot":            result.Slot,
			"auto_unequipped": result.AutoUnequipped,
			"messages":        result.Messages,
		})
	}
}

// unequipRoute handles PUT /api/equipment/:id/unequip.
func unequipRoute(svc service.EquipmentEquipService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid equipment ID"})
			return
		}

		userID, ok := equipUserID(c)
		if !ok {
			return
		}

		var body struct {
			CharacterID int `json:"character_id"`
		}
		characterID, err := equipCharacterID(c, &body)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "character_id query param required"})
			return
		}

		result, err := svc.Unequip(c.Request.Context(), service.EquipInput{
			ItemID:      id,
			CharacterID: characterID,
			UserID:      userID,
		})
		if err != nil {
			equipErrorResponse(c, err, id, characterID)
			return
		}

		slog.Info("item unequipped",
			slog.String("service", "equipment"),
			slog.Int("item_id", id),
			slog.String("slot", result.Slot),
			slog.Int("character_id", characterID))
		c.JSON(http.StatusOK, gin.H{
			"success": true,
			"message": result.Message,
			"item_id": result.ItemID,
			"slot":    result.Slot,
		})
	}
}

// equipUserID extracts the authenticated user from AuthMiddleware, denying 401.
func equipUserID(c *gin.Context) (int, bool) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		// AuthMiddleware already answers 401; this is a defensive guard.
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Not authenticated"})
		return 0, false
	}
	return int(userIDVal.(uint)), true
}

// equipErrorResponse maps equipment-equip service sentinels to structured
// HTTP statuses: 400 validation, 401 auth, 403 item ownership, 404 character
// identity (so foreign characters cannot be probed) and missing items,
// 409 two-handed conflicts.
func equipErrorResponse(c *gin.Context, err error, itemID, characterID int) {
	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, service.ErrEquipInvalidSlot), errors.Is(err, service.ErrEquipNotEquipped):
		status = http.StatusBadRequest
	case errors.Is(err, service.ErrEquipNotOwner):
		status = http.StatusForbidden
	case errors.Is(err, service.ErrEquipItemNotFound), errors.Is(err, service.ErrEquipCharNotFound),
		errors.Is(err, service.ErrEquipCharNotOwner):
		status = http.StatusNotFound
	case errors.Is(err, service.ErrEquipTwoHandedConflict):
		status = http.StatusConflict
	default:
		dblog.Error("equip action failed", err,
			slog.Int("item_id", itemID),
			slog.Int("character_id", characterID))
	}
	c.JSON(status, gin.H{
		"error":   err.Error(),
		"success": false,
	})
}
