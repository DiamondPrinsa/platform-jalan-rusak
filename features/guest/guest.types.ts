export interface GuestIdentity {
  id: string;
  createdAt: Date;
  lastSeenAt: Date;
}

export interface GuestSessionRecord {
  id: string;
  guestId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface ResolvedGuestSession {
  guest: GuestIdentity;
  session: GuestSessionRecord;
  isNew: boolean;
}

export interface GuestServiceResolution extends ResolvedGuestSession {
  rawTokenToSet?: string;
}
