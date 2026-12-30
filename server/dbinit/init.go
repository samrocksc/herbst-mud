package dbinit

import (
	"context"
	"fmt"
	"log"
	"math/rand"

	"golang.org/x/crypto/bcrypt"
	"herbst-server/db"
	"herbst-server/db/character"
	"herbst-server/db/equipment"
	"herbst-server/db/equipmenttemplate"
	"herbst-server/db/npctemplate"
	"herbst-server/db/quest"
	"herbst-server/db/race"
	"herbst-server/db/room"
	"herbst-server/db/schema"
)

// Default admin account credentials seeded on first boot by InitAdminUser when no users exist.
const (
	DefaultAdminEmail    = "admin@herbstmud.local"
	DefaultAdminPassword = "herb5t2026!"
)

// InitWorlds creates the default "Herbst MUD" world if none exists
func InitWorlds(client *db.Client) error {
	ctx := context.Background()

	// Check if any worlds already exist
	existingWorlds, err := client.World.Query().Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to count existing worlds: %w", err)
	}

	if existingWorlds > 0 {
		log.Println("Worlds already exist, skipping seed...")
		return nil
	}

	// Create default "Herbst MUD" world
	_, err = client.World.
		Create().
		SetName("herbst-mud").
		SetTitle("Herbst MUD").
		SetDescription("The default Herbst MUD world").
		SetActive(true).
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create default world: %w", err)
	}

	log.Println("Default world 'Herbst MUD' created successfully")
	return nil
}

// InitAdminUser creates a default admin user if none exists
func InitAdminUser(client *db.Client) error {
	ctx := context.Background()

	// Check if admin user already exists
	existingUsers, err := client.User.Query().Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to count existing users: %w", err)
	}

	if existingUsers > 0 {
		log.Println("Users already exist, skipping admin seed...")
		return nil
	}

	// Create default admin user with bcrypt-hashed password
	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(DefaultAdminPassword), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("failed to hash admin password: %w", err)
	}

	_, err = client.User.
		Create().
		SetEmail(DefaultAdminEmail).
		SetPassword(string(hashedPassword)).
		SetIsAdmin(true).
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create admin user: %w", err)
	}

	log.Printf("Default admin user created: %s / %s (password hashed)", DefaultAdminEmail, DefaultAdminPassword)
	return nil
}

// InitCrossWay creates the initial cross-shaped rooms
func InitCrossWay(client *db.Client) error {
	ctx := context.Background()

	// Check if cross-way rooms already exist for this world (default world)
	existingRooms, err := client.Room.Query().Where(room.WorldIDEQ("default")).Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to count existing rooms: %w", err)
	}

	// If rooms already exist, don't recreate them
	if existingRooms > 0 {
		log.Println("Cross-way rooms already initialized for default world, skipping...")
		return nil
	}

	// Create the cross-shaped rooms
	// North room
	northRoom, err := client.Room.
		Create().
		SetName("Northern Path").
		SetDescription("A path leading north from the center.").
		SetExits(map[string]int{"south": 3}).
		SetWorldID("default").
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create northern room: %w", err)
	}

	// South room
	southRoom, err := client.Room.
		Create().
		SetName("Southern Path").
		SetDescription("A path leading south from the center.").
		SetExits(map[string]int{"north": 3}).
		SetWorldID("default").
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create southern room: %w", err)
	}

	// East room
	eastRoom, err := client.Room.
		Create().
		SetName("Eastern Path").
		SetDescription("A path leading east from the center.").
		SetExits(map[string]int{"west": 3}).
		SetWorldID("default").
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create eastern room: %w", err)
	}

	// West room
	westRoom, err := client.Room.
		Create().
		SetName("Western Path").
		SetDescription("A path leading west from the center.").
		SetExits(map[string]int{"east": 3}).
		SetWorldID("default").
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create western room: %w", err)
	}

	// Center room (the hole)
	centerRoom, err := client.Room.
		Create().
		SetName("The Hole").
		SetDescription("The central hub of the cross-shaped paths. This is where everything connects.").
		SetIsStartingRoom(true).
		SetIsRootRoom(true).
		SetExits(map[string]int{
			"north": northRoom.ID,
			"south": southRoom.ID,
			"east":  eastRoom.ID,
			"west":  westRoom.ID,
		}).
		SetWorldID("default").
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create center room: %w", err)
	}

	// Update exits for the directional rooms to point to the center
	err = client.Room.UpdateOne(northRoom).
		SetExits(map[string]int{"south": centerRoom.ID}).
		Exec(ctx)
	if err != nil {
		return fmt.Errorf("failed to update northern room exits: %w", err)
	}

	err = client.Room.UpdateOne(southRoom).
		SetExits(map[string]int{"north": centerRoom.ID}).
		Exec(ctx)
	if err != nil {
		return fmt.Errorf("failed to update southern room exits: %w", err)
	}

	err = client.Room.UpdateOne(eastRoom).
		SetExits(map[string]int{"west": centerRoom.ID}).
		Exec(ctx)
	if err != nil {
		return fmt.Errorf("failed to update eastern room exits: %w", err)
	}

	err = client.Room.UpdateOne(westRoom).
		SetExits(map[string]int{"east": centerRoom.ID}).
		Exec(ctx)
	if err != nil {
		return fmt.Errorf("failed to update western room exits: %w", err)
	}

	// Update world_id on directional rooms (SetWorldID not available on UpdateOne, use Update)
	err = client.Room.Update().
		Where(room.IDIn(northRoom.ID, southRoom.ID, eastRoom.ID, westRoom.ID)).
		SetWorldID("default").
		Exec(ctx)
	if err != nil {
		return fmt.Errorf("failed to set world_id on directional rooms: %w", err)
	}

	err = client.Room.Update().
		Where(room.IDEQ(centerRoom.ID)).
		SetWorldID("default").
		Exec(ctx)
	if err != nil {
		return fmt.Errorf("failed to set world_id on center room: %w", err)
	}

	log.Println("Cross-shaped rooms initialized successfully")
	return nil
}

// InitCharacters creates initial characters including test characters and Gandalf the admin NPC
func InitCharacters(client *db.Client) error {
	ctx := context.Background()

	// Check if characters already exist
	existingChars, err := client.Character.Query().Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to count existing characters: %w", err)
	}

	if existingChars > 0 {
		log.Println("Characters already exist, skipping seed...")
		return nil
	}

	// Get all rooms to assign random rooms to test characters
	rooms, err := client.Room.Query().All(ctx)
	if err != nil {
		return fmt.Errorf("failed to get rooms: %w", err)
	}

	if len(rooms) == 0 {
		log.Println("No rooms available for character placement, skipping...")
		return nil
	}

	// Create 5 test characters in random rooms
	testCharacterNames := []string{"Aragorn", "Legolas", "Gimli", "Frodo", "Sam"}
	for _, name := range testCharacterNames {
		randomRoom := rooms[rand.Intn(len(rooms))]

		create := client.Character.
			Create().
			SetName(name).
			SetIsNPC(true).
			SetCurrentRoomId(randomRoom.ID).
			SetStartingRoomId(randomRoom.ID).
			SetIsAdmin(false)

		// Aragorn gets Druid healing skill
		if name == "Aragorn" {
			create = create.SetNpcSkillID("druid_heal")
		}

		_, err := create.Save(ctx)
		if err != nil {
			log.Printf("Warning: failed to create character %s: %v", name, err)
		}
	}

	// Find or create the "hole" room (center room with "The Hole" name)
	holeRoom, err := client.Room.Query().Where(room.NameEQ("The Hole")).Only(ctx)
	if err != nil {
		log.Printf("Warning: could not find 'The Hole' room: %v", err)
		// Use center room as fallback
		if len(rooms) > 0 {
			holeRoom = rooms[0]
		}
	}

	// Create Gandalf as admin NPC in the "hole" room
	if holeRoom != nil {
		_, err = client.Character.
			Create().
			SetName("Gandalf").
			SetIsNPC(true).
			SetCurrentRoomId(holeRoom.ID).
			SetStartingRoomId(holeRoom.ID).
			SetIsAdmin(true).
			Save(ctx)
		if err != nil {
			return fmt.Errorf("failed to create Gandalf: %w", err)
		}
		log.Println("Created Gandalf NPC in 'The Hole' room with admin privileges")

		// Create Combat Dummy - immortal training dummy (takes damage but never dies)
		_, err = client.Character.
			Create().
			SetName("Combat Dummy").
			SetIsNPC(true).
			SetIsImmortal(true).
			SetCurrentRoomId(holeRoom.ID).
			SetStartingRoomId(holeRoom.ID).
			SetIsAdmin(false).
			SetHitpoints(100).
			SetMaxHitpoints(100).
			Save(ctx)
		if err != nil {
			log.Printf("Warning: failed to create Combat Dummy: %v", err)
		} else {
			log.Println("Created immortal Combat Dummy in 'The Hole' for training")
		}
	}

	log.Println("Character seed data initialized successfully")
	return nil
}

// InitJunkyard creates the Junkyard area - a newbie-friendly zone east of the center
func InitJunkyard(client *db.Client) error {
	ctx := context.Background()

	// Check if junkyard already exists (check for "Junkyard Entrance" room in default world)
	// Try both world IDs for compatibility
	existingRooms, err := client.Room.Query().Where(
		room.NameEQ("Junkyard Entrance"),
		room.WorldIDEQ("1"),
	).Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check for junkyard rooms: %w", err)
	}

	// Fallback check for "default" world if no rooms found with "1"
	if existingRooms == 0 {
		existingRooms, err = client.Room.Query().Where(
			room.NameEQ("Junkyard Entrance"),
			room.WorldIDEQ("default"),
		).Count(ctx)
		if err != nil {
			return fmt.Errorf("failed to check for junkyard rooms: %w", err)
		}
	}
	if err != nil {
		return fmt.Errorf("failed to check for junkyard rooms: %w", err)
	}

	if existingRooms > 0 {
		log.Println("Junkyard already initialized for default world, skipping...")
		return nil
	}

	// Get The Hole room to connect the exit (center room in default world)
	// Try both world IDs for compatibility
	centerRoom, err := client.Room.Query().Where(
		room.NameEQ("The Hole"),
		room.WorldIDEQ("1"),
	).Only(ctx)
	if err != nil {
		// Fallback to "default" world
		centerRoom, err = client.Room.Query().Where(
			room.NameEQ("The Hole"),
			room.WorldIDEQ("default"),
		).Only(ctx)
		if err != nil {
			return fmt.Errorf("failed to find The Hole center room: %w", err)
		}
	}

	// Room type descriptions for randomization
	roomTypes := []struct {
		name        string
		description string
		атмосфера   string
	}{
		{
			name:        "Scrap Heap",
			description: "Piles of rusted metal and twisted machinery rise like mountains. Old wires hang from the ceiling.",
			атмосфера:   "The air smells of oil and decay. You hear the creak of metal in the wind.",
		},
		{
			name:        "Golem Nest",
			description: "A dark cavern filled with glowing red eyes. Scrap metal lines the walls like strange art.",
			атмосфера:   "Heat radiates from dormant Rust Bucket Golems. Sparks occasionally fly from their joints.",
		},
		{
			name:        "Broken Equipment Graveyard",
			description: "Rows of defunct machines stretch into the darkness. A graveyard of pre-Ooze technology.",
			атмосфера:   "Echoes bounce off the metallic surfaces. Dripping water echoes from somewhere nearby.",
		},
		{
			name:        "Hidden Cache",
			description: "A small, cramped space tucked behind collapsed shelving. Someone stored supplies here once.",
			атмосфера:   "Dust motes dance in the dim light. The walls are covered in faded warning signs.",
		},
		{
			name:        "Exit Corridor",
			description: "A passage leading back toward the entrance. Faint light filters in from the east.",
			атмосфера:   "A cool breeze carries the scent of fresh air. You're getting close to the exit.",
		},
	}

	// Create 5x5 = 25 rooms in a grid
	// Layout: rows 0-4, columns 0-4
	// Entrance is at (2, 0) - middle of west wall, connects to The Hole
	type gridRoom struct {
		id         int
		row        int
		col        int
		name       string
		desc       string
		atmosphere string
	}

	grid := make([][]*gridRoom, 5)
	for i := range grid {
		grid[i] = make([]*gridRoom, 5)
	}

	// Create all rooms in the grid
	for row := 0; row < 5; row++ {
		for col := 0; col < 5; col++ {
			roomType := roomTypes[rand.Intn(len(roomTypes))]

			// Customize based on position
			name := roomType.name
			desc := roomType.description
			atmosphere := roomType.атмосфера

			// Make the entrance room distinct
			if row == 2 && col == 0 {
				name = "Junkyard Entrance"
				desc = "The mouth of the Junkyard gapes before you. Twisted pipes and rusted metal form an archway. Old signs warning of 'DANGER' hang at odd angles. To the EAST, the Junkyard stretches on. The Hole lies to the WEST."
				atmosphere = "The smell of rust and old oil fills your nostrils. Distant clanks and groans echo from deep within."
			}

			// Make the exit corridor distinctive
			if row == 2 && col == 4 {
				name = "Junkyard Exit"
				desc = "The eastern edge of the Junkyard. Faint daylight filters down from above. A ladder leads UP to the surface sewers. WEST leads deeper into the Junkyard."
				atmosphere = "A cool breeze flows from above. You can almost breathe freely here."
			}

			room, err := client.Room.
				Create().
				SetName(name).
				SetDescription(desc).
				SetAtmosphere(room.AtmosphereWind).
				SetIsStartingRoom(false).
				SetExits(map[string]int{}).
				SetWorldID("1").
				Save(ctx)
			if err != nil {
				return fmt.Errorf("failed to create room at (%d,%d): %w", row, col, err)
			}

			grid[row][col] = &gridRoom{
				id:         room.ID,
				row:        row,
				col:        col,
				name:       name,
				desc:       desc,
				atmosphere: atmosphere,
			}
		}
	}

	// Connect rooms with exits
	directions := []struct {
		dx, dy int
		dir    string
		opp    string
	}{
		{0, -1, "north", "south"},
		{0, 1, "south", "north"},
		{-1, 0, "west", "east"},
		{1, 0, "east", "west"},
	}

	for row := 0; row < 5; row++ {
		for col := 0; col < 5; col++ {
			if grid[row][col] == nil {
				continue
			}

			exits := make(map[string]int)

			for _, d := range directions {
				newRow, newCol := row+d.dx, col+d.dy
				if newRow >= 0 && newRow < 5 && newCol >= 0 && newCol < 5 && grid[newRow][newCol] != nil {
					exits[d.dir] = grid[newRow][newCol].id
				}
			}

			// Entrance room (2,0) also connects to The Hole to the west
			if row == 2 && col == 0 {
				exits["west"] = centerRoom.ID
			}

			// Exit room (2,4) has an up exit to surface
			if row == 2 && col == 4 {
				// "up" will be handled as a special case in navigation
			}

			err = client.Room.UpdateOneID(grid[row][col].id).
				SetExits(exits).
				Exec(ctx)
			if err != nil {
				return fmt.Errorf("failed to set exits for room at (%d,%d): %w", row, col, err)
			}
		}
	}

	log.Printf("Junkyard area created: 25 rooms (5x5 grid)")
	log.Println("Junkyard initialization complete")
	return nil
}

// InitSkills seeds the master abilities table from the spike design
func InitSkills(client *db.Client) error {
	ctx := context.Background()

	// Check if abilities already exist
	existingAbilities, err := client.Ability.Query().Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to count existing abilities: %w", err)
	}

	if existingAbilities > 0 {
		log.Println("Abilities already exist, skipping seed...")
		return nil
	}

	// Abilities from SKILLS_SPIKE.md and CLASS_SYSTEM_SPIKE.md
	abilities := []struct {
		name        string
		description string
		abilityType string
	}{
		// Weapon abilities
		{"blades", "Proficiency with swords, machetes, cleavers - affects damage and accuracy with blade weapons", "weapon"},
		{"staves", "Proficiency with polearms, spears, bows - affects damage and range with pole weapons", "weapon"},
		{"knives", "Proficiency with daggers, sais, small blades - affects damage and critical hits with knives", "weapon"},
		{"martial", "Proficiency with nunchukus, shuriken, tonfas - affects damage and special moves with exotic weapons", "weapon"},
		{"brawling", "Proficiency with fists, improvised weapons - fallback combat ability", "weapon"},
		{"tech", "Proficiency with laser weapons, gadgets - affects accuracy and damage with tech weapons", "weapon"},
		// Magic abilities
		{"fire_magic", "Proficiency with fire spells", "magic"},
		{"water_magic", "Proficiency with water spells", "magic"},
		{"wind_magic", "Proficiency with wind spells", "magic"},
		// Armor abilities
		{"light_armor", "Proficiency with light armor - affects dodge bonus while wearing light armor", "armor"},
		{"cloth_armor", "Proficiency with cloth armor - minimal protection but wide availability", "armor"},
		{"heavy_armor", "Proficiency with heavy armor - affects defense while reducing mobility", "armor"},
	}

	for _, s := range abilities {
		_, err := client.Ability.Create().
			SetName(s.name).
			SetDescription(s.description).
			SetAbilityType(s.abilityType).
			Save(ctx)
		if err != nil {
			return fmt.Errorf("failed to create ability %s: %w", s.name, err)
		}
	}

	log.Printf("Seeded %d abilities", len(abilities))
	return nil
}

// InitCharacterHealth ensures all characters have valid HP values
// Heals any characters with HP <= 0 back to their max HP
func InitCharacterHealth(client *db.Client) error {
	ctx := context.Background()

	// Find all characters with HP <= 0
	characters, err := client.Character.Query().
		Where(character.HitpointsLTE(0)).
		All(ctx)
	if err != nil {
		return fmt.Errorf("failed to query characters with low HP: %w", err)
	}

	if len(characters) == 0 {
		log.Println("All characters have valid HP")
		return nil
	}

	// Heal each character to max HP (skip immortal characters and invincible 0 HP characters)
	for _, char := range characters {
		// Skip immortal characters (cannot die, special handling)
		if char.IsImmortal {
			continue
		}

		// Skip invincible characters (0 max HP means invincible - old system)
		if char.MaxHitpoints == 0 {
			continue
		}

		maxHP := char.MaxHitpoints
		if maxHP <= 0 {
			maxHP = 100 // Default max HP
		}

		_, err := client.Character.UpdateOneID(char.ID).
			SetHitpoints(maxHP).
			Save(ctx)
		if err != nil {
			log.Printf("Warning: failed to heal character %s (ID: %d): %v", char.Name, char.ID, err)
			continue
		}
		log.Printf("Healed character %s (ID: %d) to %d HP", char.Name, char.ID, maxHP)
	}

	log.Printf("Healed %d characters with invalid HP", len(characters))
	return nil
}

// InitConsumables creates consumable items like health potions
func InitConsumables(client *db.Client) error {
	ctx := context.Background()

	// Define all potions
	potions := []struct {
		name           string
		description    string
		effectType     string
		effectValue    int
		effectDuration int
	}{
		{
			name:           "tiny green potion",
			description:    "A tiny green glass vial containing a weak healing elixir. Restores 15 HP when consumed. Press R in combat to use.",
			effectType:     "heal",
			effectValue:    15,
			effectDuration: 0,
		},
		{
			name:           "small green potion",
			description:    "A small green glass vial containing a healing elixir. Restores 25 HP when consumed. Press R in combat to use.",
			effectType:     "heal",
			effectValue:    25,
			effectDuration: 0,
		},
	}

	for _, p := range potions {
		// Check if this potion already exists
		existing, err := client.Equipment.Query().
			Where(equipment.NameEQ(p.name)).
			Count(ctx)
		if err != nil {
			return fmt.Errorf("failed to check for existing potion %s: %w", p.name, err)
		}

		if existing > 0 {
			continue
		}

		// Create the potion
		_, err = client.Equipment.Create().
			SetName(p.name).
			SetDescription(p.description).
			SetItemType("potion").
			SetSlot("consumable").
			SetEffectType(p.effectType).
			SetEffectValue(p.effectValue).
			SetEffectDuration(p.effectDuration).
			SetIsVisible(true).
			Save(ctx)
		if err != nil {
			return fmt.Errorf("failed to create %s: %w", p.name, err)
		}

		log.Printf("Created %s consumable", p.name)
	}

	return nil
}

// InitJunkyardQuest creates the Junkyard Reclamation quest
// This is a multi-step quest where the player helps Bort reclaim his territory from Ferguson.
// Steps: 1) Talk to Bort (room 90), 2) Kill Ferguson, 3) Return to Bort
func InitJunkyardQuest(client *db.Client) error {
	ctx := context.Background()

	// First, ensure Bort NPC exists (quest giver)
	if err := ensureBortNPC(client); err != nil {
		return fmt.Errorf("failed to ensure Bort NPC: %w", err)
	}

	// Ensure Ferguson NPC exists (quest target)
	if err := ensureFergusonNPC(client); err != nil {
		return fmt.Errorf("failed to ensure Ferguson NPC: %w", err)
	}

	// Ensure green XP potion item exists (quest reward)
	if err := ensureGreenXPPotion(client); err != nil {
		return fmt.Errorf("failed to ensure green XP potion: %w", err)
	}

	// Create dialog nodes for Bort NPC
	if err := initJunkyardDialogNodes(client); err != nil {
		return fmt.Errorf("failed to init junkyard dialog nodes: %w", err)
	}

	// Check if quest already exists
	existingQuests, err := client.Quest.Query().
		Where(quest.NameEQ("Junkyard Reclamation")).
		Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check for existing junkyard quest: %w", err)
	}

	if existingQuests > 0 {
		log.Println("Junkyard Reclamation quest already exists, skipping...")
		return nil
	}

	// Define objectives for the multi-step quest
	objectives := []schema.QuestObjective{
		// Step 1: Talk to Bort in the junkyard entrance (room 90)
		{
			Type:     "talk",
			TargetID: "bort",
			Count:    1,
			Labels:   []string{"Speak with Bort"},
			Hint:     "Find Bort in the Junkyard Entrance to learn about his troubles.",
		},
		// Step 2: Kill Ferguson in the junkyard
		{
			Type:     "kill",
			TargetID: "ferguson",
			Count:    1,
			Labels:   []string{"Defeat Ferguson"},
			Hint:     "Ferguson is the gorilla boss who rules the junkyard. Defeat him to reclaim it.",
		},
		// Step 3: Return to Bort to complete the quest
		{
			Type:     "talk",
			TargetID: "bort",
			Count:    1,
			Labels:   []string{"Return to Bort"},
			Hint:     "Go back to Bort to tell him the good news.",
		},
	}

	// Define rewards: 800 XP + green XP potion (effect: double XP for 30 minutes)
	rewards := schema.QuestRewards{
		XP:        800,
		ItemIDs:   []string{"green_xp_potion"},
		EffectIDs: []int{},
	}

	// Create the quest
	quest, err := client.Quest.Create().
		SetName("Junkyard Reclamation").
		SetDescription("Bort has been kicked out of the junkyard by Ferguson. Help him reclaim his home!").
		SetObjectives(objectives).
		SetRewards(rewards).
		SetMainType(quest.MainTypeGeneral).
		SetRepeatMode(quest.RepeatModeNone).
		SetCooldownHours(0).
		SetIsActive(true).
		SetWorldID("1").
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create junkyard quest: %w", err)
	}

	log.Printf("Created Junkyard Reclamation quest (ID: %d)", quest.ID)
	return nil
}

// ensureBortNPC creates or updates Bort NPC (quest giver in junkyard)
func ensureBortNPC(client *db.Client) error {
	ctx := context.Background()

	// Check if Bort already exists by template ID
	count, err := client.NPCTemplate.Query().
		Where(npctemplate.IDEQ("bort")).
		Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check for Bort: %w", err)
	}
	if count > 0 {
		log.Println("Bort NPC already exists, skipping...")
		return nil
	}

	// Look up the possum mutant race by name to get its string UUID.
	race, err := client.Race.Query().
		Where(race.Name("possum_mutant")).
		Only(ctx)
	if err != nil {
		return fmt.Errorf("failed to look up possum_mutant race: %w", err)
	}

	// Create Bort NPC
	_, err = client.NPCTemplate.Create().
		SetID("bort").
		SetName("Bort").
		SetDescription("A scavenger possum mutant, kicked out of the junkyard by Ferguson").
		SetRaceID(race.ID).
		SetDisposition(npctemplate.DispositionNeutral).
		SetLevel(8).
		SetXpValue(100).
		SetGreeting("Hey there! You look like you might be able to help a fella out.").
		SetSkills(map[string]int{}).
		SetTradesWith([]string{}).
		SetRespawnRooms([]string{"90"}).
		SetRespawnCooldown(300).
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create Bort: %w", err)
	}

	log.Println("Created Bort NPC (quest giver)")
	return nil
}

// ensureFergusonNPC creates or updates Ferguson NPC (quest target in junkyard)
func ensureFergusonNPC(client *db.Client) error {
	ctx := context.Background()

	// Check if Ferguson already exists by template ID
	count, err := client.NPCTemplate.Query().
		Where(npctemplate.IDEQ("ferguson")).
		Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check for Ferguson: %w", err)
	}
	if count > 0 {
		log.Println("Ferguson NPC already exists, skipping...")
		return nil
	}

	// Look up the possum mutant race by name to get its string UUID.
	race, err := client.Race.Query().
		Where(race.Name("possum_mutant")).
		Only(ctx)
	if err != nil {
		return fmt.Errorf("failed to look up possum_mutant race: %w", err)
	}

	// Create Ferguson NPC
	_, err = client.NPCTemplate.Create().
		SetID("ferguson").
		SetName("Ferguson").
		SetDescription("A massive gorilla who rules the junkyard with an iron fist").
		SetRaceID(race.ID). // possum mutant (gorilla-like)
		SetDisposition(npctemplate.DispositionHostile).
		SetLevel(15).
		SetXpValue(400).
		SetGreeting("This is MY junkyard! Get out or get hurt!").
		SetSkills(map[string]int{}).
		SetTradesWith([]string{}).
		SetRespawnRooms([]string{"94"}).
		SetRespawnCooldown(300).
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create Ferguson: %w", err)
	}

	log.Println("Created Ferguson NPC (quest target)")
	return nil
}

// ensureGreenXPPotion creates the green XP potion item (quest reward)
func ensureGreenXPPotion(client *db.Client) error {
	ctx := context.Background()

	// Check if green XP potion already exists by slug
	count, err := client.EquipmentTemplate.Query().
		Where(equipmenttemplate.SlugEQ("green_xp_potion")).
		Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check for green XP potion: %w", err)
	}
	if count > 0 {
		log.Println("Green XP potion already exists, skipping...")
		return nil
	}

	// Create green XP potion
	_, err = client.EquipmentTemplate.Create().
		SetSlug("green_xp_potion").
		SetName("Green XP Potion").
		SetDescription("A glowing green liquid that doubles XP gain for 30 minutes").
		SetSlot("consumable").
		SetLevel(1).
		SetRarity("uncommon").
		SetItemType("consumable").
		SetEffectType("xp_multiplier").
		SetEffectValue(2).       // 2x XP multiplier
		SetEffectDuration(1800). // 30 minutes (1800 seconds)
		SetIsVisible(true).
		SetIsImmovable(false).
		SetWeight(int(0.25 * 1000)). // Convert to int (grams)
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create green XP potion: %w", err)
	}

	log.Println("Created Green XP Potion item")
	return nil
}

// initJunkyardDialogNodes creates dialog nodes for Bort NPC
func initJunkyardDialogNodes(client *db.Client) error {
	ctx := context.Background()

	// Check if Bort dialog nodes already exist
	count, err := client.DialogNode.Query().Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check for dialog nodes: %w", err)
	}

	// Only create if no dialog nodes exist (idempotent)
	if count > 0 {
		log.Println("Dialog nodes already exist, skipping...")
		return nil
	}

	// Create Bort dialog nodes
	bortNodes := []struct {
		id        string
		npcText   string
		isEntry   bool
		responses []schema.DialogResponse
	}{
		{
			id:      "bort_greeting",
			npcText: "Hey there! You look like you might be able to help a fella out. I used to have a good spot up on the trash heap, but that big mean gorilla Ferguson kicked me out. If you see him, teach him a lesson!",
			isEntry: true,
			responses: []schema.DialogResponse{
				{
					Label:        "I'll help you take back the junkyard",
					NextNodeID:   "bort_quest_offer",
					QuestOfferID: "junkyard_reclamation",
				},
				{
					Label:      "I'm not interested",
					NextNodeID: "bort_goodbye",
				},
			},
		},
		{
			id:      "bort_quest_offer",
			npcText: "Really? You'd do that for me? Great! Just find Ferguson and defeat him. Then come back here to claim your reward!",
			isEntry: false,
			responses: []schema.DialogResponse{
				{
					Label:      "I'll do it!",
					NextNodeID: "bort_goodbye",
				},
				{
					Label:      "Wait, what do I need to do?",
					NextNodeID: "bort_details",
				},
			},
		},
		{
			id:      "bort_details",
			npcText: "Here's the plan: 1) Find Ferguson in the junkyard - he's usually lurking around the back. 2) Defeat him. 3) Come back to me. Simple!",
			isEntry: false,
			responses: []schema.DialogResponse{
				{
					Label:        "I'm ready, let's do this",
					NextNodeID:   "bort_goodbye",
					QuestOfferID: "junkyard_reclamation",
				},
			},
		},
		{
			id:        "bort_goodbye",
			npcText:   "Good luck, hero! I'll be waiting here.",
			isEntry:   false,
			responses: []schema.DialogResponse{},
		},
		{
			id:      "bort_return",
			npcText: "You did it! The junkyard is mine again! Take this - it's a special potion that will double your XP gain for 30 minutes!",
			isEntry: false,
			responses: []schema.DialogResponse{
				{
					Label:      "Thank you!",
					NextNodeID: "bort_goodbye",
				},
			},
		},
	}

	for _, node := range bortNodes {
		// Create the dialog node and link it to Bort NPC
		_, err := client.DialogNode.Create().
			SetID(node.id).
			SetNpcText(node.npcText).
			SetIsEntry(node.isEntry).
			SetResponses(node.responses).
			SetNpcTemplateID("bort").
			Save(ctx)
		if err != nil {
			return fmt.Errorf("failed to create dialog node %s: %w", node.id, err)
		}
		log.Printf("Created dialog node: %s", node.id)
	}

	log.Println("Created Bort dialog nodes and linked to NPC template")
	return nil
}

// GivePotionToCharacter gives a health potion to a specific character
func GivePotionToCharacter(client *db.Client, characterID int) error {
	ctx := context.Background()

	// Check if character already has a potion
	existingPotions, err := client.Equipment.Query().
		Where(
			equipment.OwnerIdEQ(characterID),
			equipment.ItemTypeEQ("potion"),
		).
		Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check for existing potions: %w", err)
	}

	if existingPotions > 0 {
		log.Printf("Character %d already has potions, skipping...", characterID)
		return nil
	}

	// Create a potion for the character
	_, err = client.Equipment.Create().
		SetName("small green potion").
		SetDescription("A small green glass vial containing a healing elixir. Restores 25 HP when consumed. Press R in combat to use.").
		SetItemType("potion").
		SetSlot("consumable").
		SetEffectType("heal").
		SetEffectValue(25).
		SetEffectDuration(0).
		SetIsVisible(true).
		SetOwnerId(characterID).
		Save(ctx)
	if err != nil {
		return fmt.Errorf("failed to create potion for character: %w", err)
	}

	log.Printf("Created small green potion for character %d", characterID)
	return nil
}
