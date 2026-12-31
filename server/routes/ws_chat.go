package routes

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"sync"
	"time"

	"herbst-server/db"
	"herbst-server/dblog"
	"herbst-server/events"
	"herbst-server/repository"
	"herbst-server/service"
)

// Topic-keyed listener registry for player comms (ADR-0012). Connect
// registers a character under its DM topic and current-room topic; teardown
// removes both in the same cleanup pass that drops the connections entry.
// Movement between rooms re-registers the room topic so room-scoped messages
// never cross rooms.
var (
	chatMu        sync.RWMutex
	chatRoomLinks = map[int]map[int]*WSConn{} // roomID → characterID → conn
	chatDMLinks   = map[int]*WSConn{}         // characterID → conn
)

// chatRegister subscribes a connection to its DM topic and current-room
// topic. A zero CharacterID (never a player) is ignored.
func chatRegister(wsc *WSConn) {
	if wsc.CharacterID == 0 {
		return
	}
	chatMu.Lock()
	defer chatMu.Unlock()
	chatDMLinks[wsc.CharacterID] = wsc
	if wsc.CurrentRoom != 0 {
		room, ok := chatRoomLinks[wsc.CurrentRoom]
		if !ok {
			room = map[int]*WSConn{}
			chatRoomLinks[wsc.CurrentRoom] = room
		}
		room[wsc.CharacterID] = wsc
	}
}

// chatUnregister removes every chat topic subscription held by the
// connection; safe to call when nothing was registered.
func chatUnregister(wsc *WSConn) {
	if wsc.CharacterID == 0 {
		return
	}
	chatMu.Lock()
	defer chatMu.Unlock()
	if existing, ok := chatDMLinks[wsc.CharacterID]; ok && existing == wsc {
		delete(chatDMLinks, wsc.CharacterID)
	}
	for roomID, room := range chatRoomLinks {
		if existing, ok := room[wsc.CharacterID]; ok && existing == wsc {
			delete(room, wsc.CharacterID)
			if len(room) == 0 {
				delete(chatRoomLinks, roomID)
			}
		}
	}
}

// chatRoomMove moves a connection's room-topic registration and rewrites the
// connection's CurrentRoom snapshot so later teardown cleanup stays
// consistent.
func chatRoomMove(wsc *WSConn, toRoom int) {
	if wsc.CharacterID == 0 {
		return
	}
	chatMu.Lock()
	defer chatMu.Unlock()
	for roomID, room := range chatRoomLinks {
		if existing, ok := room[wsc.CharacterID]; ok && existing == wsc {
			delete(room, wsc.CharacterID)
			if len(room) == 0 {
				delete(chatRoomLinks, roomID)
			}
		}
	}
	wsc.CurrentRoom = toRoom
	if toRoom != 0 {
		room, ok := chatRoomLinks[toRoom]
		if !ok {
			room = map[int]*WSConn{}
			chatRoomLinks[toRoom] = room
		}
		room[wsc.CharacterID] = wsc
	}
}

// chatRoomListeners returns the live connections subscribed to a room topic.
func chatRoomListeners(roomID int) []*WSConn {
	chatMu.RLock()
	defer chatMu.RUnlock()
	room := chatRoomLinks[roomID]
	out := make([]*WSConn, 0, len(room))
	for _, wsc := range room {
		out = append(out, wsc)
	}
	return out
}

// chatDMListener returns the live connection for a character's DM topic.
func chatDMListener(characterID int) (*WSConn, bool) {
	chatMu.RLock()
	defer chatMu.RUnlock()
	wsc, ok := chatDMLinks[characterID]
	return wsc, ok
}

// ─── Delivery subscriber ─────────────────────────────────────────────────────
//
// One subscriber per chat event type resolves the payload into recipients and
// pushes a single type:"chat" frame per live connection (ADR-0012). Ignoring
// the sender suppresses delivery to that recipient only; the sender keeps
// exactly one echo. chat.shout persists without a delivery topic in slice 1.

func registerChatDeliverySubscribers(bus *events.Bus, repos *repository.Container) {
	for _, t := range []events.EventType{
		events.EventChatSay, events.EventChatYell, events.EventChatShout,
		events.EventChatEmote, events.EventChatTell, events.EventChatWhisper,
	} {
		bus.Subscribe(t, chatDeliverySubscriber(repos))
	}
}

func chatDeliverySubscriber(repos *repository.Container) events.Subscriber {
	return func(ev events.Event) error {
		fromID := payloadInt(ev.Payload, "from_character_id")
		fromName := payloadString(ev.Payload, "from_name")
		channel := payloadString(ev.Payload, "channel")
		message := payloadString(ev.Payload, "message")
		switch {
		case payloadID(ev.Payload, "room_id"):
			return deliverRoomChatEvent(repos, fromID, fromName, channel, message, payloadInt(ev.Payload, "room_id"))
		case payloadExists(ev.Payload, "to_character_ids"):
			return deliverDMChatEvent(repos, ev.Payload, fromID, fromName, channel, message)
		default:
			return nil
		}
	}
}

// deliverRoomChatEvent fans a room-scoped message out to the room topic.
func deliverRoomChatEvent(repos *repository.Container, fromID int, fromName, channel, message string, roomID int) error {
	frame := chatFrame(chatParams{
		text: roomChatLine(channel, fromName, message),
		channel: channel, fromID: fromID, fromName: fromName,
		roomID: &roomID,
	})
	seenSender := false
	for _, wsc := range chatRoomListeners(roomID) {
		if wsc.CharacterID == fromID {
			seenSender = true
			wsc.send(frame)
			continue
		}
		ignored, err := repos.Ignore.Exists(context.Background(), wsc.CharacterID, fromID)
		if err != nil {
			dblog.Error("chat: ignore lookup failed", err, slog.Int("room_id", roomID))
			continue
		}
		if ignored {
			continue
		}
		wsc.send(frame)
	}
	// The sender is only missing from the room topic when the send
	// originated off-WebSocket (HTTP surface); fall back to the DM topic
	// so the sender still sees the room line exactly once.
	if !seenSender {
		if wsc, ok := chatDMListener(fromID); ok {
			wsc.send(frame)
		}
	}
	return nil
}

// deliverDMChatEvent delivers DM frames per target, queues offline
// characters in the tell queue, and gives the sender exactly one echo (even
// when every target ignores or went offline).
func deliverDMChatEvent(repos *repository.Container, payload map[string]interface{}, fromID int, fromName, channel, message string) error {
	toIDs := payloadInts(payload, "to_character_ids")
	if len(toIDs) == 0 {
		return nil
	}
	echoed := false
	queuedOffline := false
	firstToName := ""
	for _, toID := range toIDs {
		if toID == fromID {
			if !echoed {
				echoed = true
				if wsc, ok := chatDMListener(fromID); ok {
					wsc.send(chatFrame(chatParams{
						text:    dmSelfLine(channel, message),
						channel: channel, fromID: fromID, fromName: fromName, toID: &toID,
					}))
				}
			}
			continue
		}
		toChar, err := repos.Character.Get(context.Background(), toID)
		if err != nil {
			dblog.Error("chat: DM target missing", err,
				slog.Int("from_id", fromID), slog.Int("to_id", toID))
			continue
		}
		if firstToName == "" {
			firstToName = toChar.Name
		}
		ignored, err := repos.Ignore.Exists(context.Background(), toID, fromID)
		if err != nil {
			dblog.Error("chat: ignore lookup failed", err,
				slog.Int("from_id", fromID), slog.Int("to_id", toID))
			continue
		}
		if ignored {
			continue
		}
		if wsc, ok := chatDMListener(toID); ok {
			wsc.send(chatFrame(chatParams{
				text:    dmToLine(channel, fromName, message),
				channel: channel, fromID: fromID, fromName: fromName, toID: &toID,
			}))
			continue
		}
		queuedOffline = true
		if _, err := repos.OfflineTell.Create(context.Background(), fromID, toChar.Name, message); err != nil {
			dblog.Error("chat: queueing offline tell failed", err,
				slog.Int("from_id", fromID), slog.Int("to_id", toID))
		}
	}
	// Sender echo: exactly one, independent of suppression outcomes. It is
	// skipped only for self-tells (already delivered above) or when the
	// sender has no live connection (HTTP send from an offline character).
	if !echoed && firstToName != "" {
		if wsc, ok := chatDMListener(fromID); ok {
			text := dmEchoLine(channel, firstToName, message)
			if queuedOffline {
				text += " (offline — queued)"
			}
			wsc.send(chatFrame(chatParams{
				text: text, channel: channel, fromID: fromID, fromName: fromName,
			}))
		}
	}
	return nil
}

// dmToLine formats the recipient-facing DM text.
func dmToLine(channel, fromName, message string) string {
	if channel == "whisper" {
		return fmt.Sprintf(`%s whispers to you, "%s"`, fromName, message)
	}
	return fmt.Sprintf(`%s tells you, "%s"`, fromName, message)
}

// dmEchoLine formats the sender-facing DM echo.
func dmEchoLine(channel, toName, message string) string {
	if channel == "whisper" {
		return fmt.Sprintf(`You whisper to %s, "%s"`, toName, message)
	}
	return fmt.Sprintf(`You tell %s, "%s"`, toName, message)
}

// dmSelfLine formats the self-directed DM text.
func dmSelfLine(channel, message string) string {
	if channel == "whisper" {
		return fmt.Sprintf(`You whisper to yourself, "%s"`, message)
	}
	return fmt.Sprintf(`You tell yourself, "%s"`, message)
}

// roomChatLine formats the room-facing text per channel kind.
func roomChatLine(channel, fromName, message string) string {
	switch channel {
	case "say":
		return fmt.Sprintf(`%s says, "%s"`, fromName, message)
	case "yell":
		return fmt.Sprintf(`%s yells, "%s"`, fromName, message)
	case "shout":
		return fmt.Sprintf(`%s shouts, "%s"`, fromName, message)
	case "emote":
		return fmt.Sprintf("%s %s", fromName, message)
	default:
		return fmt.Sprintf("%s [%s]: %s", fromName, channel, message)
	}
}

func chatTone(channel string) string {
	if channel == "yell" || channel == "shout" {
		return "urgent"
	}
	return ""
}

// chatParams is the input to chatFrame; nil pointers omit the field.
type chatParams struct {
	text     string
	channel  string
	fromID   int
	fromName string
	roomID   *int
	toID     *int
}

// chatFrame builds a single type:"chat" server frame per the ADR-0012
// contract: top-level channel/from/room plus data carrying identifiers.
func chatFrame(p chatParams) ServerMessage {
	data := map[string]interface{}{
		"kind":      "chat",
		"channel":   p.channel,
		"from_id":   p.fromID,
		"from_name": p.fromName,
	}
	if p.roomID != nil {
		data["room_id"] = *p.roomID
	}
	if p.toID != nil {
		data["to_id"] = *p.toID
	}
	tone := chatTone(p.channel)
	if tone != "" {
		data["tone"] = tone
	}
	msg := ServerMessage{
		Type:      MsgChat,
		Kind:      "chat",
		Tone:      tone,
		Text:      p.text,
		Channel:   p.channel,
		From:      p.fromName,
		Data:      data,
		Timestamp: time.Now().UnixMilli(),
	}
	if p.roomID != nil {
		msg.Room = *p.roomID
	}
	return msg
}

func payloadInt(payload map[string]interface{}, key string) int {
	switch v := payload[key].(type) {
	case int:
		return v
	case int64:
		return int(v)
	case float64:
		return int(v)
	}
	return 0
}

// payloadInts reads an id slice regardless of whether it arrived by the
// JSON bridge ([]interface{} of numbers) or the in-process bus ([]int).
func payloadInts(payload map[string]interface{}, key string) []int {
	switch raw := payload[key].(type) {
	case []int:
		return raw
	case []interface{}:
		out := make([]int, 0, len(raw))
		for _, v := range raw {
			if f, ok := v.(float64); ok {
				out = append(out, int(f))
			} else if i, ok := v.(int); ok {
				out = append(out, i)
			}
		}
		return out
	}
	return nil
}

func payloadString(payload map[string]interface{}, key string) string {
	if v, ok := payload[key].(string); ok {
		return v
	}
	return ""
}

func payloadExists(payload map[string]interface{}, key string) bool {
	_, ok := payload[key]
	return ok
}

func payloadID(payload map[string]interface{}, key string) bool {
	switch payload[key].(type) {
	case int, int64, float64:
		return true
	}
	return false
}

// ─── WS chat verbs ───────────────────────────────────────────────────────────

// newWSChatService builds the chat service used by the WS command surface.
func newWSChatService(repos *repository.Container) service.ChatService {
	return service.NewChatService(
		repos.Character, repos.ChannelSubscription, repos.OfflineTell,
		repos.Ignore, repos.ChatMessage,
	)
}

// tryChatVerb handles say/yell/emote (room-scoped) and tell/whisper (DM).
// On success it returns "" — the echoed formatted chat frame from the
// delivery subscriber is the single source, so chat verbs add no output
// line (ADR-0012).
func tryChatVerb(verb, rest string, wsc *WSConn, repos *repository.Container) string {
	rest = strings.TrimSpace(rest)
	switch verb {
	case "say", "yell", "emote":
		if rest == "" {
			return fmt.Sprintf("Usage: %s <message>", verb)
		}
	case "tell", "whisper":
		parts := strings.SplitN(rest, " ", 2)
		if len(parts) < 2 || strings.TrimSpace(parts[1]) == "" {
			return fmt.Sprintf("Usage: %s <name|id> <message>", verb)
		}
	}
	svc := newWSChatService(repos)
	ctx := context.Background()
	char, err := repos.Character.Get(ctx, wsc.CharacterID)
	if err != nil {
		dblog.Error("chat: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
		return "Cannot find your character."
	}
	switch verb {
	case "say":
		return runChatSend(func() (*service.MessageResult, error) {
			return svc.SendSay(ctx, char.ID, 0, rest)
		})
	case "yell":
		return runChatSend(func() (*service.MessageResult, error) {
			return svc.SendYell(ctx, char.ID, 0, rest)
		})
	case "emote":
		return runChatSend(func() (*service.MessageResult, error) {
			return svc.SendEmote(ctx, char.ID, rest)
		})
	case "tell", "whisper":
		parts := strings.SplitN(rest, " ", 2)
		target, err := resolveTellTarget(ctx, repos, parts[0])
		if err != nil {
			return fmt.Sprintf("There is no one named %q to message.", parts[0])
		}
		return runChatSend(func() (*service.MessageResult, error) {
			if verb == "whisper" {
				return svc.SendWhisper(ctx, char.ID, target.ID, strings.TrimSpace(parts[1]))
			}
			return svc.SendTell(ctx, char.ID, target.ID, strings.TrimSpace(parts[1]))
		})
	}
	return fmt.Sprintf("Unknown chat verb: %s", verb)
}

func runChatSend(send func() (*service.MessageResult, error)) string {
	if _, err := send(); err != nil {
		dblog.Error("chat: send failed", err, slog.String("service", "ws"))
		return "Failed to send your message. Try again."
	}
	return ""
}

// resolveTellTarget resolves a tell/whisper target by numeric character id
// first, then case-insensitive name.
func resolveTellTarget(ctx context.Context, repos *repository.Container, token string) (*db.Character, error) {
	if id, err := strconv.Atoi(token); err == nil {
		if ch, gerr := repos.Character.Get(ctx, id); gerr == nil {
			return ch, nil
		}
	}
	ch, err := repos.Character.GetByNameFold(ctx, token)
	if err != nil {
		return nil, err
	}
	return ch, nil
}

// deliverQueuedTellsOnConnect flushes the offline tell queue for the
// connecting character as tell frames and clears the queue (ADR-0012).
func deliverQueuedTellsOnConnect(ctx context.Context, wsc *WSConn, svc service.ChatService) {
	tells, err := svc.DeliverQueuedTells(ctx, wsc.CharacterID)
	if err != nil {
		dblog.Error("chat: queued tell delivery failed", err, slog.Int("character_id", wsc.CharacterID))
		return
	}
	for _, t := range tells {
		wsc.send(chatFrame(chatParams{
			text: fmt.Sprintf(`%s tells you, "%s"`, t.FromName, t.Message),
			channel: "tell", fromID: t.FromID, fromName: t.FromName, toID: &wsc.CharacterID,
		}))
	}
}
