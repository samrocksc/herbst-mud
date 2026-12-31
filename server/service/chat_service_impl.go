package service

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"herbst-server/db"
	"herbst-server/dblog"
	"herbst-server/events"
	"herbst-server/repository"
)

// chatService implements ChatService using repository interfaces.
type chatService struct {
	charRepo   repository.CharacterRepo
	subRepo    repository.ChannelSubscriptionRepo
	tellRepo   repository.OfflineTellRepo
	ignoreRepo repository.IgnoreRepo
	msgs       repository.ChatMessageRepo
}

// NewChatService creates a new ChatService.
func NewChatService(
	charRepo repository.CharacterRepo,
	subRepo repository.ChannelSubscriptionRepo,
	tellRepo repository.OfflineTellRepo,
	ignoreRepo repository.IgnoreRepo,
	msgs repository.ChatMessageRepo,
) ChatService {
	return &chatService{
		charRepo:   charRepo,
		subRepo:    subRepo,
		tellRepo:   tellRepo,
		ignoreRepo: ignoreRepo,
		msgs:       msgs,
	}
}

// DefaultChannels returns the list of available chat channels.
func DefaultChannels() []string {
	return []string{"ooc", "guild", "group", "trade", "help", "race", "clan"}
}

// chatEventFor maps a chat verb to its event-bus type (ADR-0012).
func chatEventFor(verb string) (events.EventType, bool) {
	switch verb {
	case "say":
		return events.EventChatSay, true
	case "yell":
		return events.EventChatYell, true
	case "shout":
		return events.EventChatShout, true
	case "emote":
		return events.EventChatEmote, true
	case "tell":
		return events.EventChatTell, true
	case "whisper":
		return events.EventChatWhisper, true
	default:
		return "", false
	}
}

// recordAndPublish persists an accepted chat message BEFORE the delivery
// fan-out, then publishes the verb's event (ADR-0012). roomID is nil for
// verbs that carry no room, toID nil for verbs that carry no single target.
// A failed row write aborts the send so nothing fans out unpersisted.
func (s *chatService) recordAndPublish(ctx context.Context, char *db.Character, result *MessageResult, roomID, toID *int) error {
	rec := repository.ChatMessageRecord{
		WorldID:         char.CurrentWorld,
		RoomID:          roomID,
		FromCharacterID: result.FromCharacterID,
		FromName:        result.FromCharacterName,
		Channel:         result.Channel,
		Message:         result.Message,
		ToCharacterID:   toID,
	}
	if _, err := s.msgs.Create(ctx, rec); err != nil {
		dblog.Error("chat: failed to persist message", err,
			slog.Int("character_id", char.ID),
			slog.String("channel", result.Channel))
		return fmt.Errorf("persisting chat message: %w", err)
	}
	evtType, ok := chatEventFor(result.Type)
	if !ok {
		return nil
	}
	payload := map[string]interface{}{
		"from_character_id": result.FromCharacterID,
		"from_name":         result.FromCharacterName,
		"channel":           result.Channel,
		"message":           result.Message,
	}
	if roomID != nil {
		payload["room_id"] = *roomID
	}
	if toID != nil {
		payload["to_character_ids"] = []int{*toID}
	}
	events.Publish(events.Event{Type: evtType, Payload: payload, Timestamp: time.Now().UnixMilli()})
	return nil
}

func (s *chatService) SendSay(ctx context.Context, charID, roomID int, message string) (*MessageResult, error) {
	char, err := s.charRepo.Get(ctx, charID)
	if err != nil {
		return nil, fmt.Errorf("character not found: %w", err)
	}
	if roomID == 0 {
		roomID = char.CurrentRoomId
	}
	result := &MessageResult{
		FromCharacterID:   charID,
		FromCharacterName: char.Name,
		ToCharacterIDs:    []int{},
		Channel:           "say",
		Message:           message,
		Type:              "say",
		RoomID:            &roomID,
	}
	if err := s.recordAndPublish(ctx, char, result, &roomID, nil); err != nil {
		return nil, err
	}
	return result, nil
}

func (s *chatService) SendYell(ctx context.Context, charID, roomID int, message string) (*MessageResult, error) {
	char, err := s.charRepo.Get(ctx, charID)
	if err != nil {
		return nil, fmt.Errorf("character not found: %w", err)
	}
	if roomID == 0 {
		roomID = char.CurrentRoomId
	}
	result := &MessageResult{
		FromCharacterID:   charID,
		FromCharacterName: char.Name,
		ToCharacterIDs:    []int{},
		Channel:           "yell",
		Message:           message,
		Type:              "yell",
		RoomID:            &roomID,
	}
	if err := s.recordAndPublish(ctx, char, result, &roomID, nil); err != nil {
		return nil, err
	}
	return result, nil
}

func (s *chatService) SendShout(ctx context.Context, charID int, message string) (*MessageResult, error) {
	char, err := s.charRepo.Get(ctx, charID)
	if err != nil {
		return nil, fmt.Errorf("character not found: %w", err)
	}
	result := &MessageResult{
		FromCharacterID:   charID,
		FromCharacterName: char.Name,
		ToCharacterIDs:    []int{},
		Channel:           "shout",
		Message:           message,
		Type:              "shout",
	}
	if err := s.recordAndPublish(ctx, char, result, nil, nil); err != nil {
		return nil, err
	}
	return result, nil
}

// SendTell persists and publishes a DM. ADR-0012 moves ignore filtering to
// delivery time: the sender still gets their own echo even when the target
// ignores them, so no error is returned for ignores here.
func (s *chatService) SendTell(ctx context.Context, fromID, toID int, message string) (*MessageResult, error) {
	fromChar, err := s.charRepo.Get(ctx, fromID)
	if err != nil {
		return nil, fmt.Errorf("sender not found: %w", err)
	}
	if _, err = s.charRepo.Get(ctx, toID); err != nil {
		return nil, fmt.Errorf("recipient not found: %w", err)
	}
	result := &MessageResult{
		FromCharacterID:   fromID,
		FromCharacterName: fromChar.Name,
		ToCharacterIDs:    []int{toID},
		Channel:           "tell",
		Message:           message,
		Type:              "tell",
	}
	if err := s.recordAndPublish(ctx, fromChar, result, nil, &toID); err != nil {
		return nil, err
	}
	return result, nil
}

func (s *chatService) SendWhisper(ctx context.Context, fromID, toID int, message string) (*MessageResult, error) {
	fromChar, err := s.charRepo.Get(ctx, fromID)
	if err != nil {
		return nil, fmt.Errorf("sender not found: %w", err)
	}
	if _, err = s.charRepo.Get(ctx, toID); err != nil {
		return nil, fmt.Errorf("recipient not found: %w", err)
	}
	result := &MessageResult{
		FromCharacterID:   fromID,
		FromCharacterName: fromChar.Name,
		ToCharacterIDs:    []int{toID},
		Channel:           "whisper",
		Message:           message,
		Type:              "whisper",
	}
	if err := s.recordAndPublish(ctx, fromChar, result, nil, &toID); err != nil {
		return nil, err
	}
	return result, nil
}

func (s *chatService) SendEmote(ctx context.Context, charID int, action string) (*MessageResult, error) {
	char, err := s.charRepo.Get(ctx, charID)
	if err != nil {
		return nil, fmt.Errorf("character not found: %w", err)
	}
	roomID := char.CurrentRoomId
	result := &MessageResult{
		FromCharacterID:   charID,
		FromCharacterName: char.Name,
		ToCharacterIDs:    []int{},
		Channel:           "emote",
		Message:           action,
		Type:              "emote",
		RoomID:            &roomID,
	}
	if err := s.recordAndPublish(ctx, char, result, &roomID, nil); err != nil {
		return nil, err
	}
	return result, nil
}

func (s *chatService) SendChannel(ctx context.Context, channel, message string, charID int) (*MessageResult, error) {
	channel = strings.ToLower(channel)
	validChannels := DefaultChannels()
	isValid := false
	for _, c := range validChannels {
		if c == channel {
			isValid = true
			break
		}
	}
	if !isValid {
		return nil, fmt.Errorf("invalid channel: %s", channel)
	}
	char, err := s.charRepo.Get(ctx, charID)
	if err != nil {
		return nil, fmt.Errorf("character not found: %w", err)
	}
	sub, err := s.subRepo.GetByCharacterAndChannel(ctx, charID, channel)
	if err != nil {
		// subscription doesn't exist, create it
		_, err = s.subRepo.Create(ctx, charID, channel, "white")
		if err != nil {
			return nil, fmt.Errorf("creating subscription: %w", err)
		}
	} else if !sub.Enabled {
		return nil, fmt.Errorf("channel %s is disabled", channel)
	}
	return &MessageResult{
		FromCharacterID:   charID,
		FromCharacterName: char.Name,
		ToCharacterIDs:    []int{},
		Channel:           channel,
		Message:           message,
		Type:              "channel",
	}, nil
}

func (s *chatService) GetChannels(charID int) ([]ChannelState, error) {
	subs, err := s.subRepo.ListByCharacter(context.Background(), charID)
	if err != nil {
		return nil, err
	}
	states := make([]ChannelState, 0, len(subs))
	for _, sub := range subs {
		states = append(states, ChannelState{
			Name:    sub.Channel,
			Enabled: sub.Enabled,
			Color:   sub.Color,
		})
	}
	// fill in defaults for channels not subscribed
	defaults := DefaultChannels()
	for _, ch := range defaults {
		found := false
		for _, sub := range subs {
			if sub.Channel == ch {
				found = true
				break
			}
		}
		if !found {
			states = append(states, ChannelState{
				Name:    ch,
				Enabled: true,
				Color:   "white",
			})
		}
	}
	return states, nil
}

func (s *chatService) SetChannelEnabled(ctx context.Context, charID int, channel string, enabled bool) error {
	sub, err := s.subRepo.GetByCharacterAndChannel(ctx, charID, channel)
	if err != nil {
		// create subscription
		color := "white"
		_, err = s.subRepo.Create(ctx, charID, channel, color)
		return err
	}
	return s.subRepo.UpdateEnabled(ctx, sub.ID, enabled)
}

func (s *chatService) SetChannelColor(ctx context.Context, charID int, channel string, color string) error {
	sub, err := s.subRepo.GetByCharacterAndChannel(ctx, charID, channel)
	if err != nil {
		// create subscription
		_, err = s.subRepo.Create(ctx, charID, channel, color)
		return err
	}
	return s.subRepo.UpdateColor(ctx, sub.ID, color)
}

func (s *chatService) IgnorePlayer(ctx context.Context, charID, ignoredID int) error {
	if charID == ignoredID {
		return fmt.Errorf("cannot ignore yourself")
	}
	exists, err := s.ignoreRepo.Exists(ctx, charID, ignoredID)
	if err != nil {
		return err
	}
	if exists {
		return fmt.Errorf("player already ignored")
	}
	_, err = s.ignoreRepo.Create(ctx, charID, ignoredID)
	return err
}

func (s *chatService) UnignorePlayer(ctx context.Context, charID, ignoredID int) error {
	return s.ignoreRepo.DeleteByCharacterAndIgnored(ctx, charID, ignoredID)
}

func (s *chatService) GetIgnoredPlayers(ctx context.Context, charID int) ([]int, error) {
	entries, err := s.ignoreRepo.ListByCharacter(ctx, charID)
	if err != nil {
		return nil, err
	}
	ids := make([]int, len(entries))
	for i, e := range entries {
		ids[i] = e.IgnoredID
	}
	return ids, nil
}

func (s *chatService) QueueOfflineTell(ctx context.Context, fromID int, recipientName string, message string) error {
	fromChar, err := s.charRepo.Get(ctx, fromID)
	if err != nil {
		return fmt.Errorf("sender not found: %w", err)
	}
	// check if recipient exists and is online
	toChar, err := s.charRepo.GetByName(ctx, recipientName)
	if err == nil && toChar != nil {
		// character exists - check if online via lastSeenAt
		// for now, we'll queue regardless; the client can check
		_ = toChar
	}
	_, err = s.tellRepo.Create(ctx, fromID, recipientName, message)
	if err != nil {
		return fmt.Errorf("queueing tell: %w", err)
	}
	_ = fromChar // used for validation
	return nil
}

func (s *chatService) DeliverQueuedTells(ctx context.Context, charID int) ([]QueuedTell, error) {
	char, err := s.charRepo.Get(ctx, charID)
	if err != nil {
		return nil, fmt.Errorf("character not found: %w", err)
	}
	tells, err := s.tellRepo.ListByRecipientName(ctx, char.Name)
	if err != nil {
		return nil, fmt.Errorf("fetching queued tells: %w", err)
	}
	result := make([]QueuedTell, 0, len(tells))
	for _, t := range tells {
		fromChar, _ := s.charRepo.Get(ctx, t.FromID)
		fromName := "unknown"
		if fromChar != nil {
			fromName = fromChar.Name
		}
		result = append(result, QueuedTell{
			ID:            t.ID,
			FromID:        t.FromID,
			FromName:      fromName,
			RecipientName: t.RecipientName,
			Message:       t.Message,
			QueuedAt:      t.QueuedAt.Format(time.RFC3339),
		})
	}
	// delete delivered tells
	for _, t := range tells {
		_ = s.tellRepo.Delete(ctx, t.ID)
	}
	return result, nil
}
