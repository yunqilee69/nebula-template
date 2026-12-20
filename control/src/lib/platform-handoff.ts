let capturedTicket: string | null = null;
let capturedTicketAvailable = false;
let ticketClaimed = false;
const platformHandoffTicketPattern = /^[0-9a-f]{64}$/;

export function capturePlatformHandoffFromLocation(): void {
  if (typeof window === 'undefined' || !window.location.hash.startsWith('#platform-handoff=')) return;

  const fragment = window.location.hash;
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${window.location.search}`,
  );

  ticketClaimed = false;

  try {
    const decodedTicket = decodeURIComponent(fragment.slice('#platform-handoff='.length));
    capturedTicket = platformHandoffTicketPattern.test(decodedTicket) ? decodedTicket : null;
  } catch {
    capturedTicket = null;
  }
  capturedTicketAvailable = Boolean(capturedTicket);
}

export function getCapturedPlatformHandoffTicket(): string | null {
  capturePlatformHandoffFromLocation();
  if (
    typeof window === 'undefined'
    || ticketClaimed
    || !capturedTicketAvailable
  ) return null;
  return capturedTicket;
}

export function claimPlatformHandoffTicket(ticket: string): boolean {
  if (!ticket || !capturedTicketAvailable || ticketClaimed || ticket !== capturedTicket) return false;
  ticketClaimed = true;
  capturedTicketAvailable = false;
  capturedTicket = null;
  return true;
}
