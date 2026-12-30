package routes

import (
	"context"

	"herbst-server/service"
)

// enclosureDepth counts the nesting depth of a chain of parent rooms (0=top).
func enclosureDepth(ctx context.Context, svc *service.Container, roomID int) int {
	seen := map[int]bool{}
	depth := 0
	cur := roomID
	for cur != 0 {
		if seen[cur] {
			return depth
		}
		seen[cur] = true
		r, err := svc.Room.GetRoom(ctx, cur)
		if err != nil || r == nil || r.ParentRoomID == nil {
			break
		}
		cur = *r.ParentRoomID
		depth++
		if depth > 5 {
			break
		}
	}
	return depth
}
