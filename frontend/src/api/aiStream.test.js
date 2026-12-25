import { describe, it, expect } from 'vitest';
import { createSseParser } from './aiStream';

function collect() {
  const events = [];
  const parser = createSseParser((name, data) => events.push([name, data]));
  return { events, parser };
}

describe('createSseParser', () => {
  it('parses named events with JSON payloads and ignores heartbeats', () => {
    const { events, parser } = collect();
    parser.push(': ping\n\n');
    parser.push('event: meta\ndata: {"conversationId":"c1"}\n\n');
    parser.push('event: token\ndata: {"delta":"Hello"}\n\n');
    parser.flush();
    expect(events).toEqual([
      ['meta', { conversationId: 'c1' }],
      ['token', { delta: 'Hello' }],
    ]);
  });

  it('handles chunks split mid-line and CRLF line endings', () => {
    const { events, parser } = collect();
    const full = 'event: token\r\ndata: {"delta":"Hi"}\r\n\r\nevent: done\r\ndata: {"ok":true}\r\n\r\n';
    for (let i = 0; i < full.length; i += 5) parser.push(full.slice(i, i + 5));
    parser.flush();
    expect(events).toEqual([
      ['token', { delta: 'Hi' }],
      ['done', { ok: true }],
    ]);
  });

  it('joins multi-line data and keeps non-JSON payloads as strings', () => {
    const { events, parser } = collect();
    parser.push('event: note\ndata: line one\ndata: line two\n\n');
    parser.flush();
    expect(events).toEqual([['note', 'line one\nline two']]);
  });

  it('resets the event name after dispatch', () => {
    const { events, parser } = collect();
    parser.push('event: status\ndata: {"label":"Working"}\n\n');
    parser.push('data: {"plain":true}\n\n');
    parser.flush();
    expect(events).toEqual([
      ['status', { label: 'Working' }],
      ['message', { plain: true }],
    ]);
  });
});
