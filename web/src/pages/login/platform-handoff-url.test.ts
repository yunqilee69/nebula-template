import { describe, expect, it } from 'vitest';
import { buildPlatformHandoffUrl } from './platform-handoff-url';

describe('buildPlatformHandoffUrl', () => {
  it('allows HTTPS destinations and encodes the one-time ticket in the fragment', () => {
    expect(buildPlatformHandoffUrl('https://control.example.com/', 'ticket/1'))
      .toBe('https://control.example.com/#platform-handoff=ticket%2F1');
  });

  it.each(['localhost', '127.0.0.1', '[::1]'])('allows HTTP only on loopback host %s', (host) => {
    expect(buildPlatformHandoffUrl(`http://${host}:3000/`, 'ticket'))
      .toContain('#platform-handoff=ticket');
  });

  it.each(['http://control.example.com', 'http://localhost.evil.example', 'ftp://localhost'])('rejects insecure or unsupported URL %s', (url) => {
    expect(buildPlatformHandoffUrl(url, 'ticket')).toBeNull();
  });

  it('rejects URLs with embedded credentials', () => {
    expect(buildPlatformHandoffUrl('https://user:secret@control.example.com', 'ticket')).toBeNull();
  });
});
