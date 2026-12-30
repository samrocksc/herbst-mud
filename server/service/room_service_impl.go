package service

import (
	"context"
	"fmt"

	"herbst-server/db"
	"herbst-server/db/character"
	"herbst-server/repository"
)

type roomService struct {
	roomRepo  repository.RoomRepo
	charRepo  repository.CharacterRepo
	equipRepo repository.EquipmentRepo
	npcRepo   repository.NPCTemplateRepo
	tx        repository.TransactionRunner
	zoneRepo  repository.ZoneRepository
}

// NewRoomService returns a RoomService backed by the room, character,
// equipment, and NPC-template repositories, a transaction runner, and the
// zone repository.
func NewRoomService(
	roomRepo repository.RoomRepo,
	charRepo repository.CharacterRepo,
	equipRepo repository.EquipmentRepo,
	npcRepo repository.NPCTemplateRepo,
	tx repository.TransactionRunner,
	zoneRepo repository.ZoneRepository,
) RoomService {
	return &roomService{
		roomRepo:  roomRepo,
		charRepo:  charRepo,
		equipRepo: equipRepo,
		npcRepo:   npcRepo,
		tx:        tx,
		zoneRepo:  zoneRepo,
	}
}

func (s *roomService) CreateRoom(ctx context.Context, input CreateRoomInput) (*db.Room, error) {
	if input.IsRootRoom {
		rooms, err := s.roomRepo.GetRoot(ctx)
		if err == nil && len(rooms) > 0 {
			for _, r := range rooms {
				_, _ = s.roomRepo.Update(ctx, r.ID, repository.RoomUpdates{IsRootRoom: boolPtr(false)})
			}
		}
	}
	// Enclosure placement (ADR-0008): a parent room must exist in the same
	// world and keep the nesting within 2 levels. An unspecified world
	// inherits the parent's world — enclosures are world-scoped.
	childWorld := input.WorldID
	if input.ParentRoomID != nil && *input.ParentRoomID > 0 {
		parent, err := s.roomRepo.Get(ctx, *input.ParentRoomID)
		if err != nil {
			return nil, fmt.Errorf("%w: room %d", ErrEnclosureParentNotFound, *input.ParentRoomID)
		}
		if childWorld == "" {
			childWorld = parent.WorldID
		}
		if err := s.validateEnclosurePlacement(ctx, parent, 0, childWorld); err != nil {
			return nil, err
		}
	}
	repoInput := repository.CreateRoomInput{
		Name:           input.Name,
		Description:    input.Description,
		IsStartingRoom: input.IsStartingRoom,
		IsRootRoom:     input.IsRootRoom,
		Exits:          input.Exits,
		Atmosphere:     input.Atmosphere,
		PosZ:           input.PosZ,
		WorldID:        childWorld,
		ZoneIDs:        input.ZoneIDs,
		ParentRoomID:   input.ParentRoomID,
	}
	created, err := s.roomRepo.Create(ctx, repoInput)
	if err != nil {
		return nil, err
	}
	// Sync Zone.room_ids for each zone the room was added to.
	if len(input.ZoneIDs) > 0 {
		for _, zid := range input.ZoneIDs {
			zone, err := s.zoneRepo.Get(ctx, zid)
			if err != nil {
				continue
			}
			newRoomIDs := append([]int{}, zone.RoomIds...)
			already := false
			for _, rid := range newRoomIDs {
				if rid == created.ID {
					already = true
					break
				}
			}
			if !already {
				newRoomIDs = append(newRoomIDs, created.ID)
				_, _ = s.zoneRepo.Update(ctx, zid, repository.ZoneUpdates{RoomIDs: &newRoomIDs})
			}
		}
	}
	return created, nil
}

func (s *roomService) GetRoom(ctx context.Context, id int) (*db.Room, error) {
	return s.roomRepo.Get(ctx, id)
}

func (s *roomService) ListRooms(ctx context.Context, worldID string) ([]*db.Room, error) {
	return s.roomRepo.List(ctx, worldID)
}

func (s *roomService) UpdateRoom(ctx context.Context, id int, input UpdateRoomInput) (*db.Room, error) {
	existing, err := s.roomRepo.Get(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("room not found: %w", err)
	}
	if input.Version != nil && *input.Version > 0 && *input.Version != existing.Version {
		return nil, fmt.Errorf("version conflict: expected %d, got %d", existing.Version, *input.Version)
	}
	// Enclosure validation (ADR-0008) runs before any write: a rule refusal
	// must not leave a half-edited room behind. Re-sending the current
	// enclosure entry is a no-op — idempotent editor PUTs re-validate and
	// pass unchanged.
	currentParent := 0
	if existing.ParentRoomID != nil {
		currentParent = *existing.ParentRoomID
	}
	effectiveWorld := existing.WorldID
	if input.WorldID != nil {
		effectiveWorld = *input.WorldID
	}
	if input.WorldID != nil && currentParent > 0 && *input.WorldID != existing.WorldID {
		// Moving an enclosed room to another world keeps it inside its
		// enclosure — that would break the same-world invariant; refuse it.
		if parent, err := s.roomRepo.Get(ctx, currentParent); err == nil && parent.WorldID != *input.WorldID {
			return nil, fmt.Errorf("%w: room %d is moving to world %q but its enclosure entry room %d (%s) is in world %q", ErrEnclosureCrossWorld, id, *input.WorldID, parent.ID, parent.Name, parent.WorldID)
		}
	}
	// Enclosure placement (ADR-0008): moving INTO an enclosure validates the
	// parent (same world, no cycles, within 2 levels); moving OUT (0) just
	// clears — the repo owns the clear-on-0 semantics.
	if input.ParentRoomID != nil && *input.ParentRoomID > 0 {
		parent, err := s.roomRepo.Get(ctx, *input.ParentRoomID)
		if err != nil {
			return nil, fmt.Errorf("%w: room %d", ErrEnclosureParentNotFound, *input.ParentRoomID)
		}
		if err := s.validateEnclosurePlacement(ctx, parent, existing.ID, effectiveWorld); err != nil {
			return nil, err
		}
	}
	if input.IsRootRoom != nil && *input.IsRootRoom {
		rooms, err := s.roomRepo.GetRoot(ctx)
		if err == nil && len(rooms) > 0 {
			for _, r := range rooms {
				if r.ID != id {
					_, _ = s.roomRepo.Update(ctx, r.ID, repository.RoomUpdates{IsRootRoom: boolPtr(false)})
				}
			}
		}
	}
	updates := repository.RoomUpdates{
		Name:           input.Name,
		Description:    input.Description,
		IsStartingRoom: input.IsStartingRoom,
		IsRootRoom:     input.IsRootRoom,
		Exits:          input.Exits,
		Atmosphere:     input.Atmosphere,
		PosZ:           input.PosZ,
		ZoneIDs:        input.ZoneIDs,
		ParentRoomID:   input.ParentRoomID,
	}
	updated, err := s.roomRepo.Update(ctx, id, updates)
	if err != nil {
		return nil, err
	}
	// Keep Zone.room_ids in sync with the room's zone_ids. When a room is
	// added to or removed from a zone, append/remove the room id from the
	// zone's explicit room_ids list.
	if input.ZoneIDs != nil {
		oldZoneSet := make(map[string]bool, len(existing.ZoneIds))
		for _, zid := range existing.ZoneIds {
			oldZoneSet[zid] = true
		}
		newZoneSet := make(map[string]bool, len(*input.ZoneIDs))
		for _, zid := range *input.ZoneIDs {
			newZoneSet[zid] = true
		}
		// For each zone in old or new set, sync.
		allZones := make(map[string]bool, len(oldZoneSet)+len(newZoneSet))
		for z := range oldZoneSet {
			allZones[z] = true
		}
		for z := range newZoneSet {
			allZones[z] = true
		}
		for zid := range allZones {
			zone, err := s.zoneRepo.Get(ctx, zid)
			if err != nil {
				continue
			}
			var newRoomIDs []int
			hasRoom := false
			for _, rid := range zone.RoomIds {
				if rid == id {
					hasRoom = true
					continue
				}
				newRoomIDs = append(newRoomIDs, rid)
			}
			shouldBeInZone := newZoneSet[zid]
			if shouldBeInZone && !hasRoom {
				newRoomIDs = append(newRoomIDs, id)
			} else if !shouldBeInZone && hasRoom {
				// already removed above
			}
			_, _ = s.zoneRepo.Update(ctx, zid, repository.ZoneUpdates{RoomIDs: &newRoomIDs})
		}
	}
	return updated, nil
}

// validateEnclosurePlacement enforces the ADR-0008 enclosure rules when a
// room (selfID; 0 when creating a new room) would sit inside parent: same
// world, no self/ancestor cycles, and the whole affected chain stays within
// 2 levels (outside → enclosure → interior).
func (s *roomService) validateEnclosurePlacement(ctx context.Context, parent *db.Room, selfID int, selfWorldID string) error {
	if parent.ID == selfID {
		return fmt.Errorf("%w: room %d (%s)", ErrEnclosureSelfParent, parent.ID, parent.Name)
	}
	if selfWorldID != "" && parent.WorldID != selfWorldID {
		subject := "the new room"
		if selfID != 0 {
			subject = fmt.Sprintf("room %d", selfID)
		}
		return fmt.Errorf("%w: parent room %d (%s) is in world %q, %s is in world %q", ErrEnclosureCrossWorld, parent.ID, parent.Name, parent.WorldID, subject, selfWorldID)
	}
	// Walk the parent chain upward: cycle guard plus depth count.
	depth := 0
	visited := map[int]bool{parent.ID: true}
	cur := parent
	for cur.ParentRoomID != nil && *cur.ParentRoomID > 0 {
		if *cur.ParentRoomID == selfID {
			return fmt.Errorf("%w: room %d cannot sit inside its own interior (room %d)", ErrEnclosureCycle, selfID, parent.ID)
		}
		next, err := s.roomRepo.Get(ctx, *cur.ParentRoomID)
		if err != nil {
			return fmt.Errorf("%w: parent chain broken: room %d not found", ErrEnclosureParentNotFound, *cur.ParentRoomID)
		}
		if visited[next.ID] {
			return fmt.Errorf("%w: parent chain of room %d loops back on itself", ErrEnclosureCycle, parent.ID)
		}
		visited[next.ID] = true
		cur = next
		depth++
	}
	// The room would sit one level below the parent; with its own interior
	// sub-tree (moving an enclosure deeper pushes its rooms deeper) the
	// whole chain must stay within 2 levels.
	height := 0
	if selfID != 0 {
		h, err := s.subtreeHeight(ctx, selfID)
		if err != nil {
			return err
		}
		height = h
	}
	if depth+1+height > 2 {
		subject := "the new room"
		if selfID != 0 {
			subject = fmt.Sprintf("room %d", selfID)
		}
		return fmt.Errorf("%w: %s under room %d (%s) would sit %d levels deep (outside → enclosure → interior is the deepest allowed chain)", ErrEnclosureDepthExceeded, subject, parent.ID, parent.Name, depth+1+height)
	}
	return nil
}

// subtreeHeight reports how many levels exist below the given room
// (0 when the room has no interior rooms). Bounded: placement rules keep
// stored enclosures within 2 levels.
func (s *roomService) subtreeHeight(ctx context.Context, roomID int) (int, error) {
	children, err := s.roomRepo.ListByParent(ctx, roomID)
	if err != nil {
		return 0, fmt.Errorf("failed to list interior rooms of %d: %w", roomID, err)
	}
	height := 0
	for _, ch := range children {
		h, err := s.subtreeHeight(ctx, ch.ID)
		if err != nil {
			return 0, err
		}
		if 1+h > height {
			height = 1 + h
		}
	}
	return height, nil
}

func (s *roomService) DeleteRoom(ctx context.Context, id int) error {
	// Collect the enclosure sub-tree dying with this room (ADR-0008 FK ON
	// DELETE CASCADE) so characters are relocated and foreign exits cleaned
	// for EVERY removed room, not just the enclosure room itself.
	doomedSet := map[int]bool{id: true}
	doomed := []int{id}
	frontier := []int{id}
	for len(frontier) > 0 {
		next := make([]int, 0, len(frontier))
		for _, mid := range frontier {
			kids, err := s.roomRepo.ListByParent(ctx, mid)
			if err != nil {
				return fmt.Errorf("failed to load interior rooms of %d: %w", mid, err)
			}
			for _, k := range kids {
				if !doomedSet[k.ID] {
					doomedSet[k.ID] = true
					doomed = append(doomed, k.ID)
					next = append(next, k.ID)
				}
			}
		}
		frontier = next
	}
	// Find the right "default" room for character relocation in this room's world.
	// Priority: the world's root room > any room in the same world > the original
	// (hardcoded) fallback if the world is somehow empty. Rooms dying with the
	// enclosure are never valid relocation targets.
	defaultRoomID := 5
	if room, err := s.roomRepo.Get(ctx, id); err == nil && room != nil {
		if rootRooms, err := s.roomRepo.GetRoot(ctx); err == nil && len(rootRooms) > 0 {
			// Prefer a root room in the same world
			for _, r := range rootRooms {
				if r.WorldID == room.WorldID && !doomedSet[r.ID] {
					defaultRoomID = r.ID
					break
				}
			}
			// Fall back to any root room
			if defaultRoomID == 5 {
				for _, r := range rootRooms {
					if !doomedSet[r.ID] {
						defaultRoomID = r.ID
						break
					}
				}
			}
		} else {
			// No root at all — pick any room in the same world
			if sameWorld, err := s.roomRepo.List(ctx, room.WorldID); err == nil && len(sameWorld) > 0 {
				for _, r := range sameWorld {
					if !doomedSet[r.ID] {
						defaultRoomID = r.ID
						break
					}
				}
			}
		}
	}
	err := s.tx.WithTx(ctx, func(tx *db.Tx) error {
		_, err := tx.Room.Get(ctx, id)
		if err != nil {
			return fmt.Errorf("room not found: %w", err)
		}
		// Relocate characters from the enclosure room and all its interior rooms.
		_, err = tx.Character.Update().
			Where(character.CurrentRoomIdIn(doomed...)).
			SetCurrentRoomId(defaultRoomID).
			Save(ctx)
		if err != nil {
			return fmt.Errorf("failed to relocate characters: %w", err)
		}
		rooms, err := tx.Room.Query().All(ctx)
		if err != nil {
			return fmt.Errorf("failed to load rooms for exit cleanup: %w", err)
		}
		for _, r := range rooms {
			if doomedSet[r.ID] {
				continue
			}
			exits := r.Exits
			if exits == nil {
				continue
			}
			newExits := make(map[string]int)
			changed := false
			for dir, targetID := range exits {
				if doomedSet[targetID] {
					changed = true
					continue
				}
				newExits[dir] = targetID
			}
			if changed {
				_, err := tx.Room.UpdateOneID(r.ID).
					SetExits(newExits).
					AddVersion(1).
					Save(ctx)
				if err != nil {
					continue
				}
			}
		}
		// Delete the interior rooms deepest-first, then the enclosure room
		// itself (the FK CASCADE removes them too; explicit deletes keep the
		// behavior deterministic even before the constraint exists).
		for i := len(doomed) - 1; i > 0; i-- {
			if err := tx.Room.DeleteOneID(doomed[i]).Exec(ctx); err != nil {
				return fmt.Errorf("failed to delete interior room %d: %w", doomed[i], err)
			}
		}
		return tx.Room.DeleteOneID(id).Exec(ctx)
	})
	return err
}

// CleanupOrphanExits removes exits pointing to non-existent rooms.
//
// If worldID is empty (""), it operates on all rooms across all worlds.
// This works because roomRepo.List with "" returns all rooms regardless of world.
// If a worldID is provided, only exits within that world are cleaned.
func (s *roomService) CleanupOrphanExits(ctx context.Context, worldID string) (int, error) {
	rooms, err := s.roomRepo.List(ctx, worldID)
	if err != nil {
		return 0, err
	}
	validIDs := make(map[int]bool, len(rooms))
	for _, r := range rooms {
		validIDs[r.ID] = true
	}
	cleaned := 0
	for _, r := range rooms {
		exits := r.Exits
		if exits == nil || len(exits) == 0 {
			continue
		}
		newExits := make(map[string]int)
		changed := false
		for dir, targetID := range exits {
			if !validIDs[targetID] {
				changed = true
				continue
			}
			newExits[dir] = targetID
		}
		if changed {
			_, err := s.roomRepo.Update(ctx, r.ID, repository.RoomUpdates{Exits: &newExits})
			if err != nil {
				continue
			}
			cleaned += len(exits) - len(newExits)
		}
	}
	return cleaned, nil
}

var oppositeDir = map[string]string{
	"north":     "south",
	"south":     "north",
	"east":      "west",
	"west":      "east",
	"northeast": "southwest",
	"southwest": "northeast",
	"northwest": "southeast",
	"southeast": "northwest",
	"up":        "down",
	"down":      "up",
}

// BidirectionalExitResult reports the updated source and target rooms after
// exits have been connected in opposite directions between them.
type BidirectionalExitResult struct {
	Source *db.Room `json:"source"`
	Target *db.Room `json:"target"`
}

func (s *roomService) CreateBidirectionalExit(ctx context.Context, sourceID int, direction string, targetID int) (*BidirectionalExitResult, error) {
	reverseDir, ok := oppositeDir[direction]
	if !ok {
		return nil, fmt.Errorf("invalid direction: %s", direction)
	}
	source, err := s.roomRepo.Get(ctx, sourceID)
	if err != nil {
		return nil, fmt.Errorf("source room not found: %w", err)
	}
	target, err := s.roomRepo.Get(ctx, targetID)
	if err != nil {
		return nil, fmt.Errorf("target room not found: %w", err)
	}
	sourceExits := source.Exits
	if sourceExits == nil {
		sourceExits = map[string]int{}
	}
	sourceExits[direction] = targetID
	targetExits := target.Exits
	if targetExits == nil {
		targetExits = map[string]int{}
	}
	targetExits[reverseDir] = sourceID
	source, err = s.roomRepo.Update(ctx, sourceID, repository.RoomUpdates{Exits: &sourceExits})
	if err != nil {
		return nil, err
	}
	target, err = s.roomRepo.Update(ctx, targetID, repository.RoomUpdates{Exits: &targetExits})
	if err != nil {
		return nil, err
	}
	return &BidirectionalExitResult{Source: source, Target: target}, nil
}

func (s *roomService) DeleteBidirectionalExit(ctx context.Context, sourceID int, direction string) error {
	reverseDir, ok := oppositeDir[direction]
	if !ok {
		return fmt.Errorf("invalid direction: %s", direction)
	}
	source, err := s.roomRepo.Get(ctx, sourceID)
	if err != nil {
		return fmt.Errorf("source room not found: %w", err)
	}
	sourceExits := source.Exits
	if sourceExits == nil {
		return nil
	}
	targetID, hasTarget := sourceExits[direction]
	delete(sourceExits, direction)
	_, err = s.roomRepo.Update(ctx, sourceID, repository.RoomUpdates{Exits: &sourceExits})
	if err != nil {
		return err
	}
	if hasTarget && targetID > 0 {
		target, err := s.roomRepo.Get(ctx, targetID)
		if err != nil {
			return nil
		}
		targetExits := target.Exits
		if targetExits != nil {
			delete(targetExits, reverseDir)
			_, _ = s.roomRepo.Update(ctx, targetID, repository.RoomUpdates{Exits: &targetExits})
		}
	}
	return nil
}

// cloneExits copies a room's exit map so mutations never leak into the
// cached repo object.
func cloneExits(exits map[string]int) map[string]int {
	out := make(map[string]int, len(exits)+1)
	for dir, targetID := range exits {
		out[dir] = targetID
	}
	return out
}

// ConnectRooms links an exit on an existing source room to an existing
// target room. Both slot conflicts are validated BEFORE any write, so a 409
// never leaves a half-edited topology: the source's direction slot and, in
// reciprocal mode, the target's opposite-direction slot must be free.
// A slot already pointing at the requested room is a compatible no-op (it
// completes half-links such as a dead end whose inverse exit exists on the
// other side); an occupied slot pointing anywhere else maps to 409.
func (s *roomService) ConnectRooms(ctx context.Context, input ConnectRoomsInput) (*BidirectionalExitResult, error) {
	reverseDir, ok := oppositeDir[input.Direction]
	if !ok {
		return nil, fmt.Errorf("%w: %s (use n/s/e/w/ne/se/sw/nw/u/d names)", ErrConnectInvalidDirection, input.Direction)
	}
	if input.SourceRoomID == input.TargetRoomID {
		return nil, fmt.Errorf("%w: rooms %d and %d are the same room", ErrConnectSelfRoom, input.SourceRoomID, input.TargetRoomID)
	}
	source, err := s.roomRepo.Get(ctx, input.SourceRoomID)
	if err != nil {
		return nil, fmt.Errorf("%w: room %d", ErrConnectSourceNotFound, input.SourceRoomID)
	}
	target, err := s.roomRepo.Get(ctx, input.TargetRoomID)
	if err != nil {
		return nil, fmt.Errorf("%w: room %d", ErrConnectTargetNotFound, input.TargetRoomID)
	}
	if source.WorldID != target.WorldID {
		return nil, fmt.Errorf("%w: room %d is in world %q, room %d is in world %q", ErrConnectCrossWorld, target.ID, target.WorldID, source.ID, source.WorldID)
	}
	// ADR-0008 door-room convention: an exit may only cross an enclosure
	// boundary through the enclosure's entry room.
	if err := s.checkEnclosureBoundary(ctx, source, target); err != nil {
		return nil, err
	}

	sourceExits := cloneExits(source.Exits)
	if current := sourceExits[input.Direction]; current != 0 && current != target.ID {
		return nil, fmt.Errorf("%w: room %d already exits %s to room %d", ErrConnectSlotOccupied, source.ID, input.Direction, current)
	}
	targetExits := cloneExits(target.Exits)
	reciprocalBlocked := !input.OneWay && targetExits[reverseDir] != 0 && targetExits[reverseDir] != source.ID
	if reciprocalBlocked {
		return nil, fmt.Errorf("%w: room %d already exits %s to room %d", ErrConnectSlotOccupied, target.ID, reverseDir, targetExits[reverseDir])
	}

	sourceExits[input.Direction] = target.ID
	source, err = s.roomRepo.Update(ctx, source.ID, repository.RoomUpdates{Exits: &sourceExits})
	if err != nil {
		return nil, err
	}
	if !input.OneWay {
		targetExits[reverseDir] = source.ID
		target, err = s.roomRepo.Update(ctx, target.ID, repository.RoomUpdates{Exits: &targetExits})
		if err != nil {
			return nil, err
		}
	}
	return &BidirectionalExitResult{Source: source, Target: target}, nil
}

// ListInteriorRooms returns the rooms inside an enclosure (children of the
// given parent room) in the same orthogonal shape as the standard list.
func (s *roomService) ListInteriorRooms(ctx context.Context, parentID int) ([]*db.Room, error) {
	if _, err := s.roomRepo.Get(ctx, parentID); err != nil {
		return nil, fmt.Errorf("room not found: %w", err)
	}
	return s.roomRepo.ListByParent(ctx, parentID)
}

// checkEnclosureBoundary enforces the ADR-0008 door-room convention: an
// exit may only cross an enclosure boundary through the enclosure's entry
// room — the outside-plane room that owns the interior. Interior rooms
// connect freely to their entry room and to siblings inside the same
// enclosure; crossing into the outside plane (or a different enclosure)
// is refused with the entry room named.
func (s *roomService) checkEnclosureBoundary(ctx context.Context, source, target *db.Room) error {
	if p := source.ParentRoomID; p != nil && *p > 0 {
		if !sameOrEntry(target, *p) {
			return fmt.Errorf("%w: room %d (%s) is inside enclosure room %d (%s) — exits from an interior room to the outside are only allowed from the enclosure entry room", ErrEnclosureBoundary, source.ID, source.Name, *p, s.entryName(ctx, *p))
		}
	} else if q := target.ParentRoomID; q != nil && *q > 0 {
		if !sameOrEntry(source, *q) {
			return fmt.Errorf("%w: room %d (%s) is inside enclosure room %d (%s) — connects into an enclosure must originate from the enclosure entry room", ErrEnclosureBoundary, target.ID, target.Name, *q, s.entryName(ctx, *q))
		}
	}
	return nil
}

// sameOrEntry reports whether the room is the enclosure entry room itself
// or lives inside the same enclosure (same parent_room_id).
func sameOrEntry(room *db.Room, entryID int) bool {
	if room.ID == entryID {
		return true
	}
	return room.ParentRoomID != nil && *room.ParentRoomID == entryID
}

// entryName resolves the human-readable name of an enclosure entry room
// for refusal messages (best effort).
func (s *roomService) entryName(ctx context.Context, roomID int) string {
	room, err := s.roomRepo.Get(ctx, roomID)
	if err != nil {
		return "unknown"
	}
	return room.Name
}

func boolPtr(b bool) *bool { return &b }
func intPtr(i int) *int    { return &i }
