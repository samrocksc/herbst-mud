// ADR-0012: type:"chat" frames carry channel, from, tone and pre-formatted
// server text. Formatting lives here (channel prefix + per-channel colour)
// so the socket hook only decides reachability and never re-formats.

export type ChatFrame = {
  readonly type?: string;
  readonly text?: string;
  readonly channel?: string;
  readonly from?: string;
  readonly tone?: string;
};

export type ChatLine = {
  readonly kind: "chat";
  readonly text: string;
  readonly channel: string;
  readonly tone?: string;
};

export function chatLine(frame: ChatFrame): ChatLine {
  const channel = frame.channel ?? "say";
  return {
    kind: "chat",
    channel,
    text: `[${channel}] ${frame.text ?? ""}`,
    tone: frame.tone,
  };
}

export function chatLineClass(channel: string): string {
  switch (channel) {
    case "yell":
    case "shout":
      return "text-warning font-bold";
    case "tell":
    case "whisper":
      return "text-info";
    case "emote":
      return "text-accent";
    default:
      return "";
  }
}
