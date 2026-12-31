package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/field"
	"time"
)

// ChatMessage holds one persisted chat message row (ADR-0012). Rows are
// written before the delivery fan-out; room-scoped verbs set room_id, DM
// verbs set to_character_id, and world_id denormalizes the sender's world
// string.
type ChatMessage struct {
	ent.Schema
}

// Fields of the ChatMessage entity.
func (ChatMessage) Fields() []ent.Field {
	return []ent.Field{
		field.String("world_id").
			Comment("World the message was sent in (sender's CurrentWorld)"),
		field.Int("room_id").
			Comment("Room for room-scoped verbs; nil for DM/global verbs").
			Optional().
			Nillable(),
		field.Int("from_character_id").
			Comment("ID of the sending character"),
		field.String("from_name").
			Comment("Name of the sending character (denormalized)"),
		field.String("channel").
			Comment("say | yell | shout | emote | tell | whisper | channel"),
		field.String("message").
			Comment("Message body"),
		field.Int("to_character_id").
			Comment("Recipient for DM verbs; nil for room verbs").
			Optional().
			Nillable(),
		field.Time("created_at").
			Default(time.Now).
			Comment("Write time, set before fan-out"),
	}
}
