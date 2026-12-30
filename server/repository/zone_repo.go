package repository

import (
	"context"

	"herbst-server/db"
	"herbst-server/db/zone"
)

// ZoneRepoImpl is an empty struct with no methods; zone persistence is handled by implementations of the ZoneRepository interface.
type ZoneRepoImpl struct{}

// NewZoneRepoImpl returns a new empty ZoneRepoImpl value.
func NewZoneRepoImpl() *ZoneRepoImpl {
	return &ZoneRepoImpl{}
}

// ZoneRepository defines CRUD operations for zones, including lookups by name and listings by world or parent zone.
type ZoneRepository interface {
	Create(ctx context.Context, input CreateZoneInput) (*db.Zone, error)
	Get(ctx context.Context, id string) (*db.Zone, error)
	GetByName(ctx context.Context, name, worldID string) (*db.Zone, error)
	ListByWorld(ctx context.Context, worldID string) ([]*db.Zone, error)
	Update(ctx context.Context, id string, updates ZoneUpdates) (*db.Zone, error)
	Delete(ctx context.Context, id string) error
	GetByParent(ctx context.Context, parentZoneID string) ([]*db.Zone, error)
}

type entZoneRepo struct {
	client *db.Client
}

// NewEntZoneRepo returns an ent-backed implementation of the ZoneRepository interface.
func NewEntZoneRepo(client *db.Client) ZoneRepository {
	return &entZoneRepo{client: client}
}

func (r *entZoneRepo) Create(ctx context.Context, input CreateZoneInput) (*db.Zone, error) {
	id := input.ID
	if id == "" {
		panic("Zone.ID is required")
	}
	builder := r.client.Zone.Create().
		SetID(id).
		SetName(input.Name).
		SetWorldID(input.WorldID).
		SetMinLevel(input.MinLevel).
		SetColor(input.Color)
	if input.Description != "" {
		builder = builder.SetDescription(input.Description)
	}
	if input.ParentZoneID != "" {
		builder = builder.SetParentZoneID(input.ParentZoneID)
	}
	if len(input.RoomIDs) > 0 {
		builder = builder.SetRoomIds(input.RoomIDs)
	}
	if input.CombatPolicy != "" {
		builder = builder.SetCombatPolicy(input.CombatPolicy)
	}
	if input.RequiredFaction != nil && *input.RequiredFaction > 0 {
		builder = builder.SetRequiredFaction(*input.RequiredFaction)
	}
	return builder.Save(ctx)
}

func (r *entZoneRepo) Get(ctx context.Context, id string) (*db.Zone, error) {
	return r.client.Zone.Get(ctx, id)
}

func (r *entZoneRepo) GetByName(ctx context.Context, name, worldID string) (*db.Zone, error) {
	return r.client.Zone.Query().
		Where(zone.NameEQ(name), zone.WorldIDEQ(worldID)).
		Only(ctx)
}

func (r *entZoneRepo) ListByWorld(ctx context.Context, worldID string) ([]*db.Zone, error) {
	return r.client.Zone.Query().
		Where(zone.WorldIDEQ(worldID)).
		All(ctx)
}

func (r *entZoneRepo) Update(ctx context.Context, id string, updates ZoneUpdates) (*db.Zone, error) {
	builder := r.client.Zone.UpdateOneID(id)
	if updates.Name != nil {
		builder = builder.SetName(*updates.Name)
	}
	if updates.Description != nil {
		builder = builder.SetDescription(*updates.Description)
	}
	if updates.MinLevel != nil {
		builder = builder.SetMinLevel(*updates.MinLevel)
	}
	if updates.ParentZoneID != nil {
		builder = builder.SetParentZoneID(*updates.ParentZoneID)
	}
	if updates.Color != nil {
		builder = builder.SetColor(*updates.Color)
	}
	if updates.RoomIDs != nil {
		builder = builder.SetRoomIds(*updates.RoomIDs)
	}
	if updates.CombatPolicy != nil {
		builder = builder.SetCombatPolicy(*updates.CombatPolicy)
	}
	if updates.RequiredFaction != nil {
		if *updates.RequiredFaction <= 0 {
			builder = builder.ClearRequiredFaction()
		} else {
			builder = builder.SetRequiredFaction(*updates.RequiredFaction)
		}
	}
	return builder.Save(ctx)
}

func (r *entZoneRepo) Delete(ctx context.Context, id string) error {
	// Detach all rooms that reference this zone.
	// ent's `field.Strings` does not generate a Contains predicate, so
	// we load all rooms in the world's zone and filter in Go. This is
	// not a hot path — Delete is called rarely and world-scoped.
	allRooms, err := r.client.Room.Query().All(ctx)
	if err != nil {
		return err
	}
	var rooms []*db.Room
	for _, rm := range allRooms {
		for _, zid := range rm.ZoneIds {
			if zid == id {
				rooms = append(rooms, rm)
				break
			}
		}
	}
	_ = err // re-uses err below
	for _, rm := range rooms {
		// Remove this zone from zone_ids slice.
		var newIDs []string
		for _, zid := range rm.ZoneIds {
			if zid != id {
				newIDs = append(newIDs, zid)
			}
		}
		if len(newIDs) == 0 {
			_, err = r.client.Room.UpdateOneID(rm.ID).ClearZoneIds().Save(ctx)
		} else {
			_, err = r.client.Room.UpdateOneID(rm.ID).SetZoneIds(newIDs).Save(ctx)
		}
		if err != nil {
			return err
		}
	}
	// Clear parent_zone_id on child zones.
	children, err := r.client.Zone.Query().Where(zone.ParentZoneIDEQ(id)).All(ctx)
	if err != nil {
		return err
	}
	for _, z := range children {
		_, err = r.client.Zone.UpdateOneID(z.ID).ClearParentZoneID().Save(ctx)
		if err != nil {
			return err
		}
	}
	return r.client.Zone.DeleteOneID(id).Exec(ctx)
}

func (r *entZoneRepo) GetByParent(ctx context.Context, parentZoneID string) ([]*db.Zone, error) {
	return r.client.Zone.Query().
		Where(zone.ParentZoneIDEQ(parentZoneID)).
		All(ctx)
}

// CreateZoneInput carries the values used to create a new zone; empty or nil optional fields are left unset.
type CreateZoneInput struct {
	ID           string
	WorldID      string
	Name         string
	Description  string
	MinLevel     int
	ParentZoneID string
	Color        string
	RoomIDs      []int
	// CombatPolicy (ADR-0007): free | no_combat | practice. Empty keeps the
	// schema default ("free").
	CombatPolicy string
	// RequiredFaction is the faction id required to enter (nil = no gate).
	RequiredFaction *int
}

// ZoneUpdates holds optional partial updates for a zone; nil fields are left unchanged.
type ZoneUpdates struct {
	Name         *string
	Description  *string
	MinLevel     *int
	ParentZoneID *string
	Color        *string
	RoomIDs      *[]int
	// CombatPolicy (ADR-0007): nil leaves the value unchanged.
	CombatPolicy *string
	// RequiredFaction: nil leaves the value unchanged; 0 clears the gate.
	RequiredFaction *int
}
