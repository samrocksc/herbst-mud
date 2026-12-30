package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
)

// CraftingInput is a value object describing one recipe ingredient: an equipment template slug with its quantity, and whether it is consumed during crafting.
type CraftingInput struct {
	EquipmentTemplateSlug string `json:"equipment_template_slug"`
	Quantity              int    `json:"quantity"`
	Consumed              bool   `json:"consumed"`
}

// CraftingOutput is a value object describing one recipe product: an equipment template slug and the quantity it yields.
type CraftingOutput struct {
	EquipmentTemplateSlug string `json:"equipment_template_slug"`
	Quantity              int    `json:"quantity"`
}

// CraftingRecipe holds the schema definition for the CraftingRecipe entity.
type CraftingRecipe struct {
	ent.Schema
}

// Fields of the CraftingRecipe entity.
func (CraftingRecipe) Fields() []ent.Field {
	return []ent.Field{
		field.String("name").Unique(),
		field.String("display_name"),
		field.Text("description").Optional(),
		field.String("required_station_tag"),
		field.String("required_class").Optional(),
		field.Int("required_skill_level").Default(0),
		field.String("required_skill").Optional(),
		field.JSON("inputs", []CraftingInput{}),
		field.JSON("outputs", []CraftingOutput{}),
		field.Int("craft_time_secs").Default(3),
		field.String("world_id").Default("1"),
	}
}

// Edges of the CraftingRecipe entity.
func (CraftingRecipe) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("triggers", Trigger.Type),
	}
}
