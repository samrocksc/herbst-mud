package routes

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"herbst-server/db"
	"herbst-server/events"
	"herbst-server/repository"
	"herbst-server/service"
)

// Hermetic player-comms tests (ADR-0012): every repository dependency is an
// in-memory stub, each test starts from a fresh event bus, and fake sockets
// register/unregister around a buffered channel. No database access.

type stubChatCharacterRepo struct {
	repository.CharacterRepo
	byID   map[int]*db.Character
	byName map[string]*db.Character
}

func (s *stubChatCharacterRepo) Get(_ context.Context, id int) (*db.Character, error) {
	if ch, ok := s.byID[id]; ok {
		return ch, nil
	}
	return nil, fmt.Errorf("character %d not found", id)
}

func (s *stubChatCharacterRepo) GetByNameFold(_ context.Context, name string) (*db.Character, error) {
	if ch, ok := s.byName[strings.ToLower(name)]; ok {
		return ch, nil
	}
	return nil, fmt.Errorf("character %q not found", name)
}

type stubChatIgnoreRepo struct {
	repository.IgnoreRepo
	ignored map[[2]int]bool // [ignorer][ignored]
}

func (s *stubChatIgnoreRepo) Exists(_ context.Context, charID, ignoredID int) (bool, error) {
	return s.ignored[[2]int{charID, ignoredID}], nil
}

type stubChatOfflineTellRepo struct {
	repository.OfflineTellRepo
	created []*repository.OfflineTell
	deleted []int
}

func (s *stubChatOfflineTellRepo) Create(_ context.Context, fromID int, recipientName, message string) (*repository.OfflineTell, error) {
	tell := &repository.OfflineTell{
		ID:            len(s.created) + 1,
		FromID:        fromID,
		RecipientName: recipientName,
		Message:       message,
		QueuedAt:      time.Now(),
	}
	s.created = append(s.created, tell)
	return tell, nil
}

func (s *stubChatOfflineTellRepo) ListByRecipientName(_ context.Context, name string) ([]*repository.OfflineTell, error) {
	out := make([]*repository.OfflineTell, 0)
	for _, tell := range s.created {
		if tell.RecipientName == name {
			out = append(out, tell)
		}
	}
	return out, nil
}

func (s *stubChatOfflineTellRepo) Delete(_ context.Context, id int) error {
	s.deleted = append(s.deleted, id)
	return nil
}

type stubChatMessageRepo struct {
	repository.ChatMessageRepo
	recs []repository.ChatMessageRecord
}

func (s *stubChatMessageRepo) Create(_ context.Context, rec repository.ChatMessageRecord) (*repository.ChatMessageRecord, error) {
	rec.ID = len(s.recs) + 1
	s.recs = append(s.recs, rec)
	return &rec, nil
}

// chatTestEnv resets the global event bus per test and registers the chat
// delivery subscriber against the fully stubbed container.
type chatTestEnv struct {
	container *repository.Container
	svc       service.ChatService
	chars     *stubChatCharacterRepo
	ignores   *stubChatIgnoreRepo
	tells     *stubChatOfflineTellRepo
	msgs      *stubChatMessageRepo
}

func newChatTestEnv() *chatTestEnv {
	env := &chatTestEnv{
		chars:   &stubChatCharacterRepo{byID: map[int]*db.Character{}, byName: map[string]*db.Character{}},
		ignores: &stubChatIgnoreRepo{ignored: map[[2]int]bool{}},
		tells:   &stubChatOfflineTellRepo{},
		msgs:    &stubChatMessageRepo{},
	}
	env.container = &repository.Container{
		Character:   env.chars,
		Ignore:      env.ignores,
		OfflineTell: env.tells,
		ChatMessage: env.msgs,
	}
	env.svc = newWSChatService(env.container)
	events.Init(slog.Default())
	registerChatDeliverySubscribers(events.Default(), env.container)
	return env
}

func (env *chatTestEnv) addChar(id int, name string, room int) *db.Character {
	ch := &db.Character{ID: id, Name: name, IsNPC: false, CurrentRoomId: room, CurrentWorld: "1"}
	env.chars.byID[id] = ch
	env.chars.byName[strings.ToLower(name)] = ch
	return ch
}

// chatConn builds a fake live socket, registers its chat topics, and cleans
// the package-level registry up after the test.
func chatConn(t *testing.T, charID, room int) *WSConn {
	t.Helper()
	wsc := &WSConn{
		UserID:      uint(charID) * 100,
		CharacterID: charID,
		World:       "1",
		CurrentRoom: room,
		Send:        make(chan ServerMessage, 16),
		done:        make(chan struct{}),
	}
	chatRegister(wsc)
	t.Cleanup(func() { chatUnregister(wsc) })
	return wsc
}

func chatDrain(ch chan ServerMessage, count int, wait time.Duration) []ServerMessage {
	frames := make([]ServerMessage, 0, count)
	deadline := time.After(wait)
	for len(frames) < count {
		select {
		case frame := <-ch:
			frames = append(frames, frame)
		case <-deadline:
			return frames
		}
	}
	return frames
}

func chatExpectSilence(t *testing.T, ch chan ServerMessage) {
	t.Helper()
	select {
	case frame := <-ch:
		t.Fatalf("unexpected chat frame: %+v", frame)
	case <-time.After(200 * time.Millisecond):
	}
}

func chatData(t *testing.T, frame ServerMessage) map[string]interface{} {
	t.Helper()
	data, ok := frame.Data.(map[string]interface{})
	require.True(t, ok, "chat frame data must be a map")
	return data
}

func TestRoomSayReachesSameRoomOnly(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	carol := chatConn(t, 203, 6)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)
	env.addChar(203, "Carol", 6)

	resp := handleCommand("say hi", alice, env.container, nil)
	require.Equal(t, "", resp, "chat verbs must not add an output echo line")

	frames := chatDrain(alice.Send, 1, 2*time.Second)
	require.Len(t, frames, 1)
	frame := frames[0]
	require.Equal(t, MsgChat, frame.Type)
	require.Equal(t, "Alice", frame.From)
	require.Equal(t, "say", frame.Channel)
	require.Equal(t, `Alice says, "hi"`, frame.Text)
	require.Equal(t, 5, frame.Room)
	data := chatData(t, frame)
	require.Equal(t, "chat", data["kind"])
	require.Equal(t, 101, data["from_id"])
	require.Equal(t, 5, data["room_id"])

	bobFrames := chatDrain(bob.Send, 1, 2*time.Second)
	require.Len(t, bobFrames, 1)
	require.Equal(t, `Alice says, "hi"`, bobFrames[0].Text)

	chatExpectSilence(t, carol.Send)

	require.Len(t, env.msgs.recs, 1)
	rec := env.msgs.recs[0]
	require.Equal(t, "say", rec.Channel)
	require.Equal(t, "1", rec.WorldID)
	require.Equal(t, 101, rec.FromCharacterID)
	require.NotNil(t, rec.RoomID)
	require.Equal(t, 5, *rec.RoomID)
	require.Nil(t, rec.ToCharacterID)
}

func TestChatRoomMoveStopsOldRoomDelivery(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)

	require.Equal(t, "", handleCommand("say hi", alice, env.container, nil))
	require.Len(t, chatDrain(alice.Send, 1, 2*time.Second), 1)
	require.Len(t, chatDrain(bob.Send, 1, 2*time.Second), 1)

	chatRoomMove(alice, 6)
	require.Equal(t, 6, alice.CurrentRoom)
	require.Len(t, chatRoomListeners(5), 1)

	require.Equal(t, "", handleCommand("say again", bob, env.container, nil))
	require.Len(t, chatDrain(bob.Send, 1, 2*time.Second), 1)
	chatExpectSilence(t, alice.Send)
}

func TestTellReachesTargetAndSenderOnce(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	carol := chatConn(t, 203, 6)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)
	env.addChar(203, "Carol", 6)

	require.Equal(t, "", handleCommand("tell BOB hello there", alice, env.container, nil))

	bobFrames := chatDrain(bob.Send, 1, 2*time.Second)
	require.Len(t, bobFrames, 1)
	require.Equal(t, `Alice tells you, "hello there"`, bobFrames[0].Text)
	require.Equal(t, "tell", bobFrames[0].Channel)
	require.Equal(t, 102, chatData(t, bobFrames[0])["to_id"])

	aliceFrames := chatDrain(alice.Send, 1, 2*time.Second)
	require.Len(t, aliceFrames, 1)
	require.Equal(t, `You tell Bob, "hello there"`, aliceFrames[0].Text)

	chatExpectSilence(t, carol.Send)

	require.Len(t, env.msgs.recs, 1)
	rec := env.msgs.recs[0]
	require.NotNil(t, rec.ToCharacterID)
	require.Equal(t, 102, *rec.ToCharacterID)
	require.Nil(t, rec.RoomID)
}

func TestTellByNumericID(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)

	require.Equal(t, "", handleCommand("tell 102 hey", alice, env.container, nil))
	frames := chatDrain(bob.Send, 1, 2*time.Second)
	require.Len(t, frames, 1)
	require.Equal(t, `Alice tells you, "hey"`, frames[0].Text)
	chatDrain(alice.Send, 1, 2*time.Second)
}

func TestTellUnknownTargetFriendly(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	env.addChar(101, "Alice", 5)

	resp := handleCommand("tell nobody hi", alice, env.container, nil)
	require.Contains(t, resp, "nobody")
	require.True(t, strings.HasPrefix(resp, "There is no"), "unknown target must classify as a hard failure")
	chatExpectSilence(t, alice.Send)
	require.Empty(t, env.msgs.recs)
	require.Empty(t, env.tells.created)
}

func TestTellOfflineTargetQueued(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)

	require.Equal(t, "", handleCommand("tell bob hi offline", alice, env.container, nil))

	aliceFrames := chatDrain(alice.Send, 1, 2*time.Second)
	require.Len(t, aliceFrames, 1)
	require.Contains(t, aliceFrames[0].Text, `You tell Bob`)
	require.Contains(t, aliceFrames[0].Text, "(offline — queued)")

	require.Len(t, env.tells.created, 1)
	tell := env.tells.created[0]
	require.Equal(t, 101, tell.FromID)
	require.Equal(t, "Bob", tell.RecipientName)
	require.Equal(t, "hi offline", tell.Message)

	require.Len(t, env.msgs.recs, 1)
}

func TestTellIgnoredSuppressesDeliveryOnly(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)
	env.ignores.ignored[[2]int{102, 101}] = true // Bob ignores Alice

	require.Equal(t, "", handleCommand("tell bob psst", alice, env.container, nil))

	// The sender keeps exactly one echo even though the target suppressed
	// the delivery (ADR-0012 contract).
	aliceFrames := chatDrain(alice.Send, 1, 2*time.Second)
	require.Len(t, aliceFrames, 1)
	require.NotContains(t, aliceFrames[0].Text, "offline")

	chatExpectSilence(t, bob.Send)
	require.Len(t, env.msgs.recs, 1)
}

func TestWhisperFrames(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)

	require.Equal(t, "", handleCommand("whisper bob shh", alice, env.container, nil))
	bobFrames := chatDrain(bob.Send, 1, 2*time.Second)
	require.Equal(t, `Alice whispers to you, "shh"`, bobFrames[0].Text)
	require.Equal(t, "whisper", bobFrames[0].Channel)
	aliceFrames := chatDrain(alice.Send, 1, 2*time.Second)
	require.Equal(t, `You whisper to Bob, "shh"`, aliceFrames[0].Text)
}

func TestEmoteThirdPerson(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)

	require.Equal(t, "", handleCommand("emote waves", alice, env.container, nil))
	require.Equal(t, "Alice waves", chatDrain(bob.Send, 1, 2*time.Second)[0].Text)
	require.Equal(t, "Alice waves", chatDrain(alice.Send, 1, 2*time.Second)[0].Text)
}

func TestSelfTellSingleFrame(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	env.addChar(101, "Alice", 5)

	require.Equal(t, "", handleCommand("tell alice yo", alice, env.container, nil))
	require.Len(t, chatDrain(alice.Send, 1, 2*time.Second), 1)
	chatExpectSilence(t, alice.Send)
}

func TestChatUnregisterRemovesListener(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	bob := chatConn(t, 102, 5)
	env.addChar(101, "Alice", 5)
	env.addChar(102, "Bob", 5)

	chatUnregister(alice)
	require.Len(t, chatRoomListeners(5), 1)
	_, ok := chatDMListener(101)
	require.False(t, ok)

	require.Equal(t, "", handleCommand("say hi", bob, env.container, nil))
	require.Len(t, chatDrain(bob.Send, 1, 2*time.Second), 1)
	chatExpectSilence(t, alice.Send)
}

func TestQueuedTellsDeliveredOnConnect(t *testing.T) {
	env := newChatTestEnv()
	env.addChar(101, "Alice", 5)
	bob := chatConn(t, 102, 5)
	env.addChar(102, "Bob", 5)
	if _, err := env.tells.Create(context.Background(), 101, "Bob", "hi later"); err != nil {
		t.Fatalf("seeding offline tell: %v", err)
	}

	deliverQueuedTellsOnConnect(context.Background(), bob, env.svc)

	bobFrames := chatDrain(bob.Send, 1, 2*time.Second)
	require.Len(t, bobFrames, 1)
	require.Equal(t, `Alice tells you, "hi later"`, bobFrames[0].Text)
	require.Equal(t, "tell", bobFrames[0].Channel)
	require.Equal(t, []int{1}, env.tells.deleted)
}

func TestChatUsageErrors(t *testing.T) {
	env := newChatTestEnv()
	alice := chatConn(t, 101, 5)
	env.addChar(101, "Alice", 5)

	require.Equal(t, "Usage: say <message>", handleCommand("say", alice, env.container, nil))
	require.Equal(t, "Usage: emote <message>", handleCommand("emote", alice, env.container, nil))
	require.Equal(t, "Usage: tell <name|id> <message>", handleCommand("tell bob", alice, env.container, nil))
	require.Equal(t, "Usage: whisper <name|id> <message>", handleCommand("whisper", alice, env.container, nil))
	chatExpectSilence(t, alice.Send)
	require.Empty(t, env.msgs.recs)
}
