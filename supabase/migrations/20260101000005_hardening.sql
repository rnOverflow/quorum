set search_path = public, extensions;
-- Quorum · hardening from the Supabase security advisor (applied to the hosted project as `quorum_hardening`)

-- 1. A trigger function must never be callable through the API.
revoke execute on function public.bookings_broadcast() from public, anon, authenticated;

-- 2. Pin the search_path of the helpers that had none (lint 0011 function_search_path_mutable).
alter function public._err(text, text)  set search_path = public, extensions;
alter function public.campus_tz()       set search_path = public, extensions;
alter function public.server_time()     set search_path = public, extensions;

-- 3. Availability is only used after sign-in; don't expose occupancy to signed-out callers.
revoke execute on function public.get_availability(timestamptz, timestamptz) from public, anon;
grant  execute on function public.get_availability(timestamptz, timestamptz) to authenticated;
