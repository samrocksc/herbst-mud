package routes

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"
	"herbst-server/db"
	"herbst-server/dblog"
	"herbst-server/repository"
	"herbst-server/service"
)

// applyDamage handles POST /characters/:id/damage.
func applyDamage(svc *service.Container, repos *repository.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := getIDParam(c)
		if !ok {
			return
		}
		var req struct {
			Damage     int `json:"damage" binding:"required"`
			AttackerID int `json:"attacker_id"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			slog.Warn("bad request: invalid damage request", slog.String("service", "characters"), slog.Int("character_id", id), slog.String("error", err.Error()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		// A character may never be their own attacker: reject before any
		// service call so no damage or defeat side effects can fire.
		if req.AttackerID > 0 && req.AttackerID == id {
			slog.Warn("bad request: self attack blocked", slog.String("service", "characters"), slog.Int("character_id", id))
			c.JSON(http.StatusBadRequest, gin.H{"error": service.ErrSelfAttack.Error()})
			return
		}
		var result *service.CombatResult
		var applyErr error
		if req.AttackerID > 0 {
			result, applyErr = svc.Combat.ApplyDamage(c.Request.Context(), req.AttackerID, id, req.Damage)
		} else {
			result, applyErr = svc.Combat.ApplyDamage(c.Request.Context(), 0, id, req.Damage)
		}
		if applyErr != nil {
			// ADR-0007 §2: zone-policy refusals are conflicts, not missing rows,
			// and their message names the zone for the client to render.
			var zoneErr *service.CombatNotAllowedError
			if errors.As(applyErr, &zoneErr) {
				c.JSON(http.StatusConflict, gin.H{"error": applyErr.Error()})
				return
			}
			c.JSON(http.StatusNotFound, gin.H{"error": applyErr.Error()})
			return
		}
		resp := gin.H{
			"id":           result.ID,
			"hp":           result.HP,
			"maxHp":        result.MaxHP,
			"defeated":     result.Defeated,
			"gold_dropped": result.GoldDropped,
		}
		if result.Immortal {
			resp["immortal"] = true
			resp["message"] = result.Message
		}
		// TASK-008: push the killer's fresh state (gold is credited
		// synchronously; XP is awarded asynchronously by the defeat event
		// subscriber, which pushes its own player_state via the XP hook).
		if result.Defeated && req.AttackerID > 0 {
			SendPlayerStateToCharacter(repos, req.AttackerID)
		}
		slog.Info("damage applied", slog.String("service", "characters"), slog.Int("character_id", id), slog.Int("damage", req.Damage), slog.Int("attacker_id", req.AttackerID))
		c.JSON(http.StatusOK, resp)
	}
}

// healCharacter handles POST /characters/:id/heal.
func healCharacter(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := getIDParam(c)
		if !ok {
			return
		}
		var req struct {
			Amount int `json:"amount" binding:"required"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			slog.Warn("bad request: invalid heal request", slog.String("service", "characters"), slog.Int("character_id", id), slog.String("error", err.Error()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		result, err := svc.Combat.HealCharacter(c.Request.Context(), id, req.Amount)
		if err != nil {
			status := http.StatusInternalServerError
			if err.Error() == "character not found" {
				status = http.StatusNotFound
			}
			dblog.Error("failed to heal character", err, slog.String("service", "characters"), slog.Int("character_id", id))
			c.JSON(status, gin.H{"error": err.Error()})
			return
		}
		slog.Info("character healed", slog.String("service", "characters"), slog.Int("character_id", id), slog.Int("amount", req.Amount))
		c.JSON(http.StatusOK, gin.H{"id": result.ID, "hp": result.HP, "maxHp": result.MaxHP})
	}
}

// adjustStamina handles POST /characters/:id/stamina.
func adjustStamina(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := getIDParam(c)
		if !ok {
			return
		}
		var req struct {
			Amount int `json:"amount" binding:"required"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			slog.Warn("bad request: invalid stamina request", slog.String("service", "characters"), slog.Int("character_id", id), slog.String("error", err.Error()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		result, err := svc.Combat.AdjustStamina(c.Request.Context(), id, req.Amount)
		if err != nil {
			status := http.StatusInternalServerError
			if err.Error() == "character not found" {
				status = http.StatusNotFound
			}
			dblog.Error("failed to adjust stamina", err, slog.String("service", "characters"), slog.Int("character_id", id))
			c.JSON(status, gin.H{"error": err.Error()})
			return
		}
		slog.Info("stamina adjusted", slog.String("service", "characters"), slog.Int("character_id", id), slog.Int("amount", req.Amount))
		c.JSON(http.StatusOK, gin.H{"id": result.ID, "stamina": result.Current, "maxStamina": result.Max})
	}
}

// adjustMana handles POST /characters/:id/mana.
func adjustMana(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := getIDParam(c)
		if !ok {
			return
		}
		var req struct {
			Amount int `json:"amount" binding:"required"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			slog.Warn("bad request: invalid mana request", slog.String("service", "characters"), slog.Int("character_id", id), slog.String("error", err.Error()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		result, err := svc.Combat.AdjustMana(c.Request.Context(), id, req.Amount)
		if err != nil {
			status := http.StatusInternalServerError
			if err.Error() == "character not found" {
				status = http.StatusNotFound
			}
			dblog.Error("failed to adjust mana", err, slog.String("service", "characters"), slog.Int("character_id", id))
			c.JSON(status, gin.H{"error": err.Error()})
			return
		}
		slog.Info("mana adjusted", slog.String("service", "characters"), slog.Int("character_id", id), slog.Int("amount", req.Amount))
		c.JSON(http.StatusOK, gin.H{"id": result.ID, "mana": result.Current, "maxMana": result.Max})
	}
}

// getCombatStatus handles GET /characters/:id/combat-status.
func getCombatStatus(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := getIDParam(c)
		if !ok {
			return
		}
		result, err := svc.Combat.GetCombatStatus(c.Request.Context(), id)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Character not found"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"id": result.ID, "hp": result.HP, "maxHp": result.MaxHP, "isNPC": result.IsNPC, "level": result.Level})
	}
}

// healNPCsInRoom handles POST /rooms/:id/npcs/heal.
func healNPCsInRoom(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		roomID, err := parseIntParam(c, "id")
		if err != nil {
			slog.Warn("bad request: invalid room ID", slog.String("service", "characters"), slog.String("room_id", c.Param("id")))
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid room ID"})
			return
		}
		var req struct {
			Amount int `json:"amount" binding:"required"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			slog.Warn("bad request: invalid heal NPCs request", slog.String("service", "characters"), slog.Int("room_id", roomID), slog.String("error", err.Error()))
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		healed, err := svc.Combat.HealNPCsInRoom(c.Request.Context(), roomID, req.Amount)
		if err != nil {
			dblog.Error("failed to heal NPCs in room", err, slog.String("service", "characters"), slog.Int("room_id", roomID))
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		slog.Info("NPCs healed in room", slog.String("service", "characters"), slog.Int("room_id", roomID), slog.Int("amount", req.Amount), slog.Int("healed_count", healed))
		c.JSON(http.StatusOK, gin.H{"healed": healed, "amount": req.Amount})
	}
}

// passiveHealNPCsInRoom handles POST /rooms/:id/npcs/passive-heal.
func passiveHealNPCsInRoom(svc *service.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		roomID, err := parseIntParam(c, "id")
		if err != nil {
			slog.Warn("bad request: invalid room ID", slog.String("service", "characters"), slog.String("room_id", c.Param("id")))
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid room ID"})
			return
		}
		result, err := svc.Combat.PassiveHealNPCsInRoom(c.Request.Context(), roomID)
		if err != nil {
			dblog.Error("failed to passive heal NPCs in room", err, slog.String("service", "characters"), slog.Int("room_id", roomID))
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		slog.Info("NPCs passive healed in room", slog.String("service", "characters"), slog.Int("room_id", roomID), slog.Int("healed_count", result.Healed))
		c.JSON(http.StatusOK, gin.H{"healed": result.Healed, "room": roomID})
	}
}

// NPC routes using repos directly.
func getNPCsByRoom(repos *repository.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		roomID, err := parseIntParam(c, "id")
		if err != nil {
			slog.Warn("bad request: invalid room ID", slog.String("service", "characters"), slog.String("room_id", c.Param("id")))
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid room ID"})
			return
		}
		npcs, err := repos.Character.ListNPCsByRoom(c.Request.Context(), roomID)
		if err != nil {
			dblog.Error("failed to list NPCs by room", err, slog.String("service", "characters"), slog.Int("room_id", roomID))
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		result := make([]gin.H, len(npcs))
		for i, npc := range npcs {
			xpValue := npc.Level * 10
			if npc.NpcTemplateID != "" {
				tmpl, err := repos.NPCTemplate.Get(c.Request.Context(), npc.NpcTemplateID)
				if err == nil && tmpl.XpValue > 0 {
					xpValue = tmpl.XpValue
				}
			}
			result[i] = gin.H{
				"id":            npc.ID,
				"name":          npc.Name,
				"isNPC":         npc.IsNPC,
				"currentRoomId": npc.CurrentRoomId,
				"race":          npc.Race,
				"class":         npc.Class,
				"level":         npc.Level,
				"hitpoints":     npc.Hitpoints,
				"max_hitpoints": npc.MaxHitpoints,
				"xpValue":       xpValue,
			}
		}
		c.JSON(http.StatusOK, gin.H{"roomId": roomID, "npcs": result, "count": len(result)})
	}
}

func listAllNPCs(repos *repository.Container) gin.HandlerFunc {
	return func(c *gin.Context) {
		// Filter by world_id if provided
		worldID := c.Query("world_id")
		var npcs []*db.Character
		var err error
		if worldID != "" {
			npcs, err = repos.Character.ListAllByWorld(c.Request.Context(), worldID)
		} else {
			npcs, err = repos.Character.ListAllNPCs(c.Request.Context())
		}
		if err != nil {
			dblog.Error("failed to list all NPCs", err, slog.String("service", "characters"))
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		result := make([]gin.H, len(npcs))
		for i, npc := range npcs {
			result[i] = gin.H{
				"id":            npc.ID,
				"name":          npc.Name,
				"isNPC":         npc.IsNPC,
				"currentRoomId": npc.CurrentRoomId,
				"race":          npc.Race,
				"class":         npc.Class,
				"level":         npc.Level,
				"hitpoints":     npc.Hitpoints,
				"max_hitpoints": npc.MaxHitpoints,
				"stamina":       npc.Stamina,
				"max_stamina":   npc.MaxStamina,
				"mana":          npc.Mana,
				"max_mana":      npc.MaxMana,
				"constitution":  npc.Constitution,
				"strength":      npc.Strength,
				"dexterity":     npc.Dexterity,
				"intelligence":  npc.Intelligence,
				"wisdom":        npc.Wisdom,
				"charisma":      npc.Charisma,
			}
		}
		c.JSON(http.StatusOK, gin.H{"npcs": result, "count": len(result)})
	}
}
