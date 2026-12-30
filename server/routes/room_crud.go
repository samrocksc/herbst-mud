package routes

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"herbst-server/db"
	"herbst-server/db/room"
	"herbst-server/dblog"
	"herbst-server/service"
	"log/slog"
)

// validateExits checks if all exits point to existing rooms.
func validateExits(ctx context.Context, client *db.Client, exits map[string]int, worldID string) []string {
	var errors []string
	query := client.Room.Query()
	if worldID != "" {
		query = query.Where(room.WorldID(worldID))
	}
	rooms, err := query.All(ctx)
	if err != nil {
		dblog.Error("failed to list rooms for exit validation", err, slog.String("service", "rooms"))
		errors = append(errors, "failed to validate exits: could not list rooms")
		return errors
	}
	roomIDs := make(map[int]bool)
	for _, r := range rooms {
		roomIDs[r.ID] = true
	}
	for dir, targetID := range exits {
		if targetID == 0 {
			continue
		}
		if !roomIDs[targetID] {
			errors = append(errors, fmt.Sprintf("exit '%s' points to non-existent room %d", dir, targetID))
		}
	}
	return errors
}

// createRoom creates a new room.
func createRoom(svc *service.Container, client *db.Client) gin.HandlerFunc {
	return func(c *gin.Context) {
		var input struct {
			Name           string         `json:"name" binding:"required"`
			Description    string         `json:"description" binding:"required"`
			IsStartingRoom bool           `json:"isStartingRoom"`
			IsRootRoom     bool           `json:"isRootRoom"`
			Exits          map[string]int `json:"exits"`
			Atmosphere     string         `json:"atmosphere"`
			PosZ           int            `json:"posZ"`
			ZoneIDs        []string       `json:"zoneIds"`
			ParentRoomID   *int           `json:"parent_room_id"`
		}
		if err := c.ShouldBindJSON(&input); err != nil {
			slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", "invalid json"), slog.String("client_ip", c.ClientIP()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		// Enclosure rules (ADR-0008) are enforced in RoomService so the same
		// guard rails apply to every caller; the route only maps the refusal
		// sentinels to 400.
		if len(input.Exits) > 0 {
			if errors := validateExits(c.Request.Context(), client, input.Exits, c.Query("world_id")); len(errors) > 0 {
				slog.Warn("invalid exits", slog.String("service", "rooms"), slog.Any("errors", errors), slog.String("client_ip", c.ClientIP()))
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid exits: " + strings.Join(errors, "; ")})
				return
			}
		}
		room, err := svc.Room.CreateRoom(c.Request.Context(), service.CreateRoomInput{
			Name:           input.Name,
			Description:    input.Description,
			IsStartingRoom: input.IsStartingRoom,
			IsRootRoom:     input.IsRootRoom,
			Exits:          input.Exits,
			Atmosphere:     input.Atmosphere,
			PosZ:           input.PosZ,
			WorldID: func() string {
				w := c.Query("world_id")
				if w == "" || w == "default" {
					return "1"
				}
				return w
			}(),
			ZoneIDs:      input.ZoneIDs,
			ParentRoomID: input.ParentRoomID,
		})
		if err != nil {
			if errors.Is(err, service.ErrEnclosureParentNotFound) ||
				errors.Is(err, service.ErrEnclosureCrossWorld) ||
				errors.Is(err, service.ErrEnclosureDepthExceeded) ||
				errors.Is(err, service.ErrEnclosureSelfParent) ||
				errors.Is(err, service.ErrEnclosureCycle) {
				// ADR-0008 enclosure refusals: 400 with a message naming the rule.
				slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", err.Error()), slog.String("client_ip", c.ClientIP()))
				c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
				return
			}
			dblog.Error("create room failed", err, slog.String("service", "rooms"))
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		// ADR-0008: creating a room inside an enclosure is a parent set — audit it.
		if input.ParentRoomID != nil && *input.ParentRoomID > 0 {
			auditRoomEnclosure(c, client, room, "set", 0)
		}
		slog.Info("room created", slog.Int("room_id", room.ID), slog.String("user_email", c.GetString("email")), slog.String("service", "rooms"))
		c.JSON(http.StatusCreated, room)
	}
}

// listRooms returns all rooms, optionally filtered by name and world_id.
func listRooms(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		// Get world_id from query params for world-scoped listing
		worldID := c.Query("world_id")
		rooms, err := svc.Room.ListRooms(c.Request.Context(), worldID)
		if err != nil {
			dblog.Error("list rooms failed", err, slog.String("service", "rooms"))
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		if search := c.Query("search"); search != "" {
			s := strings.ToLower(search)
			filtered := make([]*db.Room, 0, len(rooms))
			for _, r := range rooms {
				if strings.Contains(strings.ToLower(r.Name), s) {
					filtered = append(filtered, r)
				}
			}
			rooms = filtered
		}
		if zoneID := c.Query("zone_id"); zoneID != "" {
			filtered := make([]*db.Room, 0, len(rooms))
			for _, r := range rooms {
				if slices.Contains(r.ZoneIds, zoneID) {
					filtered = append(filtered, r)
				}
			}
			rooms = filtered
		}
		c.JSON(http.StatusOK, rooms)
	}
}

// getRoom returns a single room by ID.
func getRoom(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil {
			slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", "invalid room id"), slog.String("client_ip", c.ClientIP()))
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
			return
		}
		room, err := svc.Room.GetRoom(c.Request.Context(), id)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "room not found"})
			return
		}
		c.JSON(http.StatusOK, room)
	}
}

// updateRoom updates an existing room with optimistic locking.
func updateRoom(svc *service.Container, client *db.Client) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil {
			slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", "invalid room id"), slog.String("client_ip", c.ClientIP()))
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
			return
		}
		var input struct {
			Name           *string         `json:"name"`
			Description    *string         `json:"description"`
			IsStartingRoom *bool           `json:"isStartingRoom"`
			IsRootRoom     *bool           `json:"isRootRoom"`
			Exits          *map[string]int `json:"exits"`
			Atmosphere     *string         `json:"atmosphere"`
			PosZ           *int            `json:"posZ"`
			Version        *int            `json:"version"`
			ZoneIDs        *[]string       `json:"zoneIds"`
			ParentRoomID   *int            `json:"parent_room_id"`
		}
		if err := c.ShouldBindJSON(&input); err != nil {
			slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", "invalid json"), slog.String("client_ip", c.ClientIP()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		// Reject blank/whitespace-only names for any REST/UI caller (BUG-001/002).
		if input.Name != nil && strings.TrimSpace(*input.Name) == "" {
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "name is required"})
			return
		}
		// Validate exits point to existing rooms (if exits are being updated)
		if input.Exits != nil {
			if errors := validateExits(c.Request.Context(), client, *input.Exits, c.Query("world_id")); len(errors) > 0 {
				slog.Warn("invalid exits", slog.String("service", "rooms"), slog.Any("errors", errors), slog.String("client_ip", c.ClientIP()))
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid exits: " + strings.Join(errors, "; ")})
				return
			}
		}
		// Capture the pre-update enclosure parent for the room.enclosure audit
		// (ADR-0008) when this update touches parent_room_id.
		var before *db.Room
		if input.ParentRoomID != nil {
			if b, err := svc.Room.GetRoom(c.Request.Context(), id); err == nil {
				before = b
			}
		}
		room, err := svc.Room.UpdateRoom(c.Request.Context(), id, service.UpdateRoomInput{
			Name:           input.Name,
			Description:    input.Description,
			IsStartingRoom: input.IsStartingRoom,
			IsRootRoom:     input.IsRootRoom,
			Exits:          input.Exits,
			Atmosphere:     input.Atmosphere,
			PosZ:           input.PosZ,
			Version:        input.Version,
			ZoneIDs:        input.ZoneIDs,
			ParentRoomID:   input.ParentRoomID,
		})
		if err != nil {
			if err.Error() == "version conflict" || (err.Error() != "" && len(err.Error()) > 16 && err.Error()[:16] == "version conflict") {
				c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
				return
			}
			slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", err.Error()), slog.String("client_ip", c.ClientIP()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if before != nil {
			oldP, newP := roomParentID(before), roomParentID(room)
			if newP != oldP {
				switch {
				case oldP == 0:
					auditRoomEnclosure(c, client, room, "set", oldP)
				case newP == 0:
					auditRoomEnclosure(c, client, room, "unset", oldP)
				default:
					auditRoomEnclosure(c, client, room, "moved", oldP)
				}
			}
		}
		slog.Info("room updated", slog.Int("room_id", id), slog.String("user_email", c.GetString("email")), slog.String("service", "rooms"))
		c.JSON(http.StatusOK, room)
	}
}

// getRoomInterior returns children rooms for enclosure (ADR-0008).
func getRoomInterior(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
			return
		}
		// Verify parent exists
		if _, err := svc.Room.GetRoom(c.Request.Context(), id); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "room not found"})
			return
		}
		rooms, err := svc.Room.ListInteriorRooms(c.Request.Context(), id)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, rooms)
	}
}
func deleteRoom(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil {
			slog.Warn("bad request", slog.String("service", "rooms"), slog.String("reason", "invalid room id"), slog.String("client_ip", c.ClientIP()))
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
			return
		}
		if err := svc.Room.DeleteRoom(c.Request.Context(), id); err != nil {
			dblog.Error("delete room failed", err, slog.String("service", "rooms"), slog.Int("room_id", id))
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		slog.Info("room deleted", slog.Int("room_id", id), slog.String("user_email", c.GetString("email")), slog.String("service", "rooms"))
		c.Status(http.StatusNoContent)
	}
}

// roomParentID dereferences a room's enclosure parent id (0 when the room
// lives on the outside plane).
func roomParentID(r *db.Room) int {
	if r.ParentRoomID != nil {
		return *r.ParentRoomID
	}
	return 0
}

// roomLabel renders "Name (#id)" for audit messages (best effort).
func roomLabel(client *db.Client, ctx context.Context, roomID int) string {
	if roomID <= 0 {
		return ""
	}
	r, err := client.Room.Get(ctx, roomID)
	if err != nil {
		return fmt.Sprintf("#%d", roomID)
	}
	return fmt.Sprintf("%s (#%d)", r.Name, r.ID)
}

// auditRoomEnclosure writes the room.enclosure audit row (ADR-0008) for a
// parent set/unset/moved or a create-with-parent, mirroring the auditRoomLink
// row shape so the admin log viewer picks it up through /api/event-logs.
func auditRoomEnclosure(c *gin.Context, client *db.Client, room *db.Room, operation string, oldParentID int) {
	parentID := roomParentID(room)
	email := c.GetString("email")
	parentName := roomLabel(client, c.Request.Context(), parentID)
	oldParentName := roomLabel(client, c.Request.Context(), oldParentID)
	var message string
	switch operation {
	case "set":
		message = fmt.Sprintf("admin %s set enclosure parent of room %d (%s) → room %d (%s)", email, room.ID, room.Name, parentID, parentName)
	case "unset":
		message = fmt.Sprintf("admin %s removed room %d (%s) from enclosure room %d (%s)", email, room.ID, room.Name, oldParentID, oldParentName)
	default: // moved
		message = fmt.Sprintf("admin %s moved room %d (%s) from enclosure room %d (%s) to room %d (%s)", email, room.ID, room.Name, oldParentID, oldParentName, parentID, parentName)
	}
	details := map[string]any{
		"message":                 message,
		"admin_email":             email,
		"room_id":                 room.ID,
		"room_name":               room.Name,
		"operation":               operation,
		"parent_room_id":          parentID,
		"parent_room_name":        parentName,
		"previous_parent_room_id": oldParentID,
	}
	detailsJSON, err := json.Marshal(details)
	if err != nil {
		detailsJSON = []byte(fmt.Sprintf(`{"message":%q}`, message))
	}
	if _, err := client.SystemLog.Create().
		SetAction("room.enclosure").
		SetCharacterID(0).
		SetDetails(string(detailsJSON)).
		SetTimestamp(time.Now()).
		Save(c.Request.Context()); err != nil {
		dblog.Error("failed to write room.enclosure audit log", err, slog.String("service", "rooms"))
	}
}
