package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
)

// NPCTemplate holds the schema definition for the NPC Template entity.
type NPCTemplate struct {
	ent.Schema
}

// Fields of the NPCTemplate.
func (NPCTemplate) Fields() []ent.Field {
	return []ent.Field{
		field.String("id").
			Unique(),
		field.String("slug").
			Unique().
			Optional().
			Comment("Globally unique slug derived from name, e.g., goblin_scout"),
		field.String("name"),
		field.Text("description"),
		field.Int("race_id").
			Optional().
			Comment("FK to Race.id — NPC's race"),
		field.Enum("disposition").
			Values("hostile", "friendly", "neutral", "shopkeeper").
			Default("neutral"),
		field.Int("level").
			Default(1),
		field.JSON("skills", map[string]int{}),
		field.Strings("trades_with"),
		field.Text("greeting"),
		field.Int("gold_min").Optional().Default(0),
		field.Int("gold_max").Optional().Default(0),
	}
}

// Edges of the NPCTemplate entity.
func (NPCTemplate) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("hooks", EffectHook.Type),
		edge.To("dialog_nodes", DialogNode.Type),
	}
}
