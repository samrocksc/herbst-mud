import { describe, it, expect } from 'vitest';
import { chatLine, chatLineClass } from './chatLines';

describe('chatLine', () => {
  it('prefixes the channel on formatted server text', () => {
    expect(chatLine({ type: 'chat', text: 'Alice says, "hi"', channel: 'say' })).toEqual({
      kind: 'chat',
      channel: 'say',
      text: '[say] Alice says, "hi"',
    });
  });

  it('passes the server tone through', () => {
    expect(chatLine({ type: 'chat', text: 'Bob yells, "HEY"', channel: 'yell', tone: 'urgent' }).tone).toBe('urgent');
  });

  it('defaults a missing channel to say', () => {
    expect(chatLine({ type: 'chat', text: 'Alice waves' }).channel).toBe('say');
  });

  it('prefixes DM frames', () => {
    expect(chatLine({ type: 'chat', text: 'Alice tells you, "hi"', channel: 'tell' }).text).toBe('[tell] Alice tells you, "hi"');
  });
});

describe('chatLineClass', () => {
  it('marks yell and shout urgent', () => {
    expect(chatLineClass('yell')).toContain('text-warning');
    expect(chatLineClass('shout')).toBe(chatLineClass('yell'));
  });

  it('colors DM channels distinctly from room channels', () => {
    expect(chatLineClass('tell')).toBe(chatLineClass('whisper'));
    expect(chatLineClass('tell')).not.toBe(chatLineClass('say'));
  });

  it('colors emotes as accent', () => {
    expect(chatLineClass('emote')).toContain('text-accent');
  });

  it('leaves say with the default styling', () => {
    expect(chatLineClass('say')).toBe('');
  });
});
