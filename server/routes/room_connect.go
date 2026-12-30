package routes

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"herbst-server/db"
	"herbst-server/dblog"
	"herbst-server/service"
)

// connectExitsRequestBody is the structured payload for POST /api/exits/connect.
type connectExitsRequestBody struct {
	SourceRoomID int    `json:"sourceRoomId" binding:"required"`
	Direction    string `json:"direction" binding:"required"`
	TargetRoomID int    `json:"targetRoomId" binding:"required"`
	OneWay       bool   `json:"oneWay"`
}

// connectExits links an exit between two EXISTING rooms
// (POST /api/exits/connect; admin-authenticated via RegisterRoomRoutes).
// Body: {sourceRoomId, direction, targetRoomId, oneWay?}. Conflict guards are
// enforced in the service (occupied slots → 409 naming the current target,
// bad target/cross-world → 400, missing rooms → 404) before any write, so a
// 409 never leaves a half-edited topology. Every successful link is recorded
// in system_logs (the existing audit-log pipeline behind /api/event-logs)
// as "admin <user> linked room X dir <dir> → room Y".
func connectExits(svc *service.Container, client *db.Client) gin.HandlerFunc {
	return func(c *gin.Context) {
		var body connectExitsRequestBody
		if err := c.ShouldBindJSON(&body); err != nil {
			slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", "invalid connect body"), slog.String("client_ip", c.ClientIP()))
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid body: " + err.Error()})
			return
		}
		result, err := svc.Room.ConnectRooms(c.Request.Context(), service.ConnectRoomsInput{
			SourceRoomID: body.SourceRoomID,
			Direction:    body.Direction,
			TargetRoomID: body.TargetRoomID,
			OneWay:       body.OneWay,
		})
		if err != nil {
			switch {
			case errors.Is(err, service.ErrConnectSourceNotFound),
				errors.Is(err, service.ErrConnectTargetNotFound):
				c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
			case errors.Is(err, service.ErrConnectSlotOccupied),
				errors.Is(err, service.ErrEnclosureBoundary):
				// Slot conflicts and ADR-0008 enclosure-boundary refusals are
				// both 409; the error text names the rule.
				c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
			case errors.Is(err, service.ErrConnectInvalidDirection),
				errors.Is(err, service.ErrConnectSelfRoom),
				errors.Is(err, service.ErrConnectCrossWorld):
				c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			default:
				dblog.Error("connect exits failed", err, slog.String("service", "rooms"))
				c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			}
			return
		}
		auditRoomLink(c, client, body, result)
		slog.Info("exits connected", slog.String("service", "rooms"),
			slog.Int("source", body.SourceRoomID), slog.String("direction", body.Direction),
			slog.Int("target", body.TargetRoomID), slog.Bool("one_way", body.OneWay),
			slog.String("user_email", c.GetString("email")))
		c.JSON(http.StatusOK, gin.H{"source": result.Source, "target": result.Target})
	}
}

// auditRoomLink writes the connect action to system_logs, mirroring the
// EventLogSubscriber row shape (action + character_id + details + timestamp)
// so the admin log viewer picks the entry up through /api/event-logs.
func auditRoomLink(c *gin.Context, client *db.Client, body connectExitsRequestBody, result *service.BidirectionalExitResult) {
	details := map[string]any{
		"message":          auditRoomLinkMessage(c.GetString("email"), body, result),
		"admin_email":      c.GetString("email"),
		"source_room_id":   result.Source.ID,
		"source_room_name": result.Source.Name,
		"direction":        body.Direction,
		"target_room_id":   result.Target.ID,
		"target_room_name": result.Target.Name,
		"one_way":          body.OneWay,
	}
	detailsJSON, err := json.Marshal(details)
	if err != nil {
		detailsJSON = []byte(fmt.Sprintf(`{"message":%q}`, details["message"]))
	}
	if _, err := client.SystemLog.Create().
		SetAction("room.linked").
		SetCharacterID(0).
		SetDetails(string(detailsJSON)).
		SetTimestamp(time.Now()).
		Save(c.Request.Context()); err != nil {
		dblog.Error("failed to write connect-exits audit log", err, slog.String("service", "rooms"))
	}
}

// auditRoomLinkMessage renders the human-readable audit line.
func auditRoomLinkMessage(adminEmail string, body connectExitsRequestBody, result *service.BidirectionalExitResult) string {
	mode := ""
	if body.OneWay {
		mode = " (one-way)"
	}
	return fmt.Sprintf("admin %s linked room %d (%s) dir %s → room %d (%s)%s",
		adminEmail, result.Source.ID, result.Source.Name, body.Direction,
		result.Target.ID, result.Target.Name, mode)
}
