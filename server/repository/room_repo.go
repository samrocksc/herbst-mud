package repository

import (
	"context"
	"errors"
	"fmt"

	"herbst-server/db"
	"herbst-server/db/room"
)

type entRoomRepo struct {
	client *db.Client
}

// NewEntRoomRepo returns an ent-backed implementation of the RoomRepo interface.
func NewEntRoomRepo(client *db.Client) RoomRepo {
	return &entRoomRepo{client: client}
}

// ErrEnclosureRule is returned when a parent_room_id write would violate
// ADR-0008: shared world and the 2-level depth limit. Route handlers map it
// to a 400 refusal that names the violated rule.
var ErrEnclosureRule = errors.New("room enclosure rule violated")

// worldOr maps the empty world default onto world "1" so parent/child world
// checks never spuriously differ between "" and "1".
func worldOr(worldID string) string {
	if worldID == "" {
		return "1"
	}
	return worldID
}

// validateEnclosureParent is the mechanical backstop for ADR-0008: the
// parent must exist and share the room's world. The service layer's
// placement validator owns the 2-level depth-limit and cycle refusals.
func (r *entRoomRepo) validateEnclosureParent(ctx context.Context, roomWorld string, parentID int) error {
	parent, err := r.client.Room.Get(ctx, parentID)
	if err != nil {
		return fmt.Errorf("%w: parent room %d not found", ErrEnclosureRule, parentID)
	}
	if roomWorld != worldOr(parent.WorldID) {
		return fmt.Errorf("%w: enclosure rooms must share a world: parent room %d (%s) is in world %q, room is in world %q",
			ErrEnclosureRule, parent.ID, parent.Name, parent.WorldID, roomWorld)
	}
	return nil
}

func (r *entRoomRepo) Get(ctx context.Context, id int) (*db.Room, error) {
	return r.client.Room.Get(ctx, id)
}

func (r *entRoomRepo) List(ctx context.Context, worldID string) ([]*db.Room, error) {
	query := r.client.Room.Query()
	if worldID != "" {
		query = query.Where(room.WorldID(worldID))
	}
	return query.All(ctx)
}

func (r *entRoomRepo) GetRoot(ctx context.Context) ([]*db.Room, error) {
	return r.client.Room.Query().
		Where(room.IsRootRoom(true)).
		All(ctx)
}

func (r *entRoomRepo) Create(ctx context.Context, input CreateRoomInput) (*db.Room, error) {
	builder := r.client.Room.Create().
		SetName(input.Name).
		SetDescription(input.Description).
		SetIsStartingRoom(input.IsStartingRoom).
		SetIsRootRoom(input.IsRootRoom).
		SetExits(input.Exits).
		SetPosX(input.PosX).
		SetPosY(input.PosY).
		SetPosZ(input.PosZ).
		SetWorldID(input.WorldID)
	if input.Atmosphere != "" {
		builder = builder.SetAtmosphere(room.Atmosphere(input.Atmosphere))
	}
	if len(input.ZoneIDs) > 0 {
		builder = builder.SetZoneIds(input.ZoneIDs)
	}
	if input.ParentRoomID != nil && *input.ParentRoomID > 0 {
		if err := r.validateEnclosureParent(ctx, input.WorldID, *input.ParentRoomID); err != nil {
			return nil, err
		}
		builder = builder.SetParentRoomID(*input.ParentRoomID)
	}
	return builder.Save(ctx)
}

func (r *entRoomRepo) Update(ctx context.Context, id int, updates RoomUpdates) (*db.Room, error) {
	builder := r.client.Room.UpdateOneID(id)
	if updates.Name != nil {
		builder = builder.SetName(*updates.Name)
	}
	if updates.Description != nil {
		builder = builder.SetDescription(*updates.Description)
	}
	if updates.IsStartingRoom != nil {
		builder = builder.SetIsStartingRoom(*updates.IsStartingRoom)
	}
	if updates.IsRootRoom != nil {
		builder = builder.SetIsRootRoom(*updates.IsRootRoom)
	}
	if updates.Exits != nil {
		builder = builder.SetExits(*updates.Exits)
	}
	if updates.Atmosphere != nil {
		builder = builder.SetAtmosphere(room.Atmosphere(*updates.Atmosphere))
	}
	if updates.PosX != nil {
		builder = builder.SetPosX(*updates.PosX)
	}
	if updates.PosY != nil {
		builder = builder.SetPosY(*updates.PosY)
	}
	if updates.PosZ != nil {
		builder = builder.SetPosZ(*updates.PosZ)
	}
	if updates.WorldID != nil {
		builder = builder.SetWorldID(*updates.WorldID)
	}
	if updates.ZoneIDs != nil {
		builder = builder.SetZoneIds(*updates.ZoneIDs)
	}
	if updates.ParentRoomID != nil {
		if *updates.ParentRoomID <= 0 {
			builder = builder.ClearParentRoomID()
		} else {
			// Mechanical backstop for the shared-world invariant; the
			// service layer's placement validator owns the depth/cycle
			// refusals (ADR-0008).
			room, err := r.client.Room.Get(ctx, id)
			if err != nil {
				return nil, err
			}
			if err := r.validateEnclosureParent(ctx, room.WorldID, *updates.ParentRoomID); err != nil {
				return nil, err
			}
			builder = builder.SetParentRoomID(*updates.ParentRoomID)
		}
	}
	return builder.Save(ctx)
}

func (r *entRoomRepo) Delete(ctx context.Context, id int) error {
	return r.client.Room.DeleteOneID(id).Exec(ctx)
}

func (r *entRoomRepo) ListByParent(ctx context.Context, parentID int) ([]*db.Room, error) {
	rooms, err := r.client.Room.Query().
		Where(room.ParentRoomIDEQ(parentID)).
		All(ctx)
	if err != nil {
		return nil, err
	}
	return rooms, nil
}

func (r *entRoomRepo) CountByWorld(ctx context.Context, worldID string) (int, error) {
	return r.client.Room.Query().Where(room.WorldIDEQ(worldID)).Count(ctx)
}
