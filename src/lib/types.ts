export type Settings = {
  timezone: string; day_start: string; day_end: string;
  daily_limit_minutes: number; horizon_days: number; demo_mode: boolean;
  checkin_open_minutes: number; checkin_grace_minutes: number; no_show_release: boolean;
};
export type Profile = { id: string; handle: string; display_name: string; role: 'student' | 'admin' };
export type ResourceKind = 'study_room' | 'lab' | 'music_room' | 'studio' | 'equipment';
export type Resource = {
  id: string; slug: string; name: string; building: string; floor: number; kind: ResourceKind;
  capacity: number; amenities: string[]; open_time: string; close_time: string;
  slot_minutes: number; max_booking_minutes: number; is_active: boolean; requires_checkin: boolean;
};
export type AvailKind = 'booked' | 'mine' | 'squad' | 'held';
export type AvailRow = {
  resource_id: string; start_ts: string; end_ts: string; kind: AvailKind; booking_id: string | null; title: string | null;
};
export type Booking = {
  id: string; resource_id: string; user_id: string; squad_id: string | null; during: string;
  title: string | null; status: 'confirmed' | 'cancelled'; source: 'direct' | 'drop' | 'squad'; created_at: string;
  checked_in_at: string | null; cancel_reason: string | null;
};
export type Squad = { id: string; name: string; invite_code: string; owner_id: string; created_at: string };
export type SquadMember = { squad_id: string; user_id: string; profiles: { handle: string; display_name: string } | null };
export type BusyBlock = { id: string; user_id: string; weekday: number; start_min: number; end_min: number; label: string };
export type Drop = {
  id: string; resource_id: string; title: string; opens_at: string; closes_at: string;
  status: 'scheduled' | 'resolved'; seed_commit: string; revealed_seed: string | null; resolved_at: string | null;
};
export type DropSlot = { id: string; drop_id: string; during: string; winner_id: string | null };
export type DropEntry = { drop_id: string; user_id: string; result: 'pending' | 'won' | 'lost'; slot_id: string | null };
export type DropResults = {
  seed_commit: string; seed: string;
  entrants: { user_id: string; handle: string; rank_hash: string; result: 'won' | 'lost'; is_me: boolean; slot_start: string | null; slot_end: string | null }[];
};
export type Window = { day: string; win_start: string; win_end: string };

export const KIND_LABEL: Record<ResourceKind, string> = {
  study_room: 'Study rooms', lab: 'Labs', music_room: 'Music rooms', studio: 'Studios', equipment: 'Equipment',
};

export type AdminStats = {
  days: number;
  totals: { bookings: number; confirmed: number; no_shows: number; checked_in: number; active_users: number; via_drops: number; via_squads: number };
  users: number; squads: number; drops: { total: number; resolved: number; entries: number };
  daily: { day: string; bookings: number; minutes: number }[];
  hourly: { hour: number; n: number }[];
  by_resource: { id: string; name: string; building: string; kind: ResourceKind; is_active: boolean; capacity: number; bookings: number; minutes: number; no_shows: number }[];
};
