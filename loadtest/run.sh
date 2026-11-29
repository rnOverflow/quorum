#!/usr/bin/env bash
# Concurrency proof against a real Postgres. Usage: loadtest/run.sh [clients=200] [txns_per_client=5]
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST=${PGHOST:-/tmp} PGPORT=${PGPORT:-54329} PGUSER=${PGUSER:-postgres}
C=${1:-200}; T=${2:-5}; DB=quorum
q() { psql -q -At -d $DB -v ON_ERROR_STOP=1 "$@"; }

q -c "drop table if exists load_users, load_target cascade;
      delete from bookings where title in ('rush','spread'); delete from rate_limits;
      delete from auth.users where email like 'load%@uni.edu';
      insert into auth.users(id,email) select gen_random_uuid(), 'load'||g||'@uni.edu' from generate_series(1,1000) g;
      create table load_users as select row_number() over (order by email)::int n, p.id from profiles p join auth.users u on u.id=p.id where u.email like 'load%@uni.edu';
      create index on load_users(n);
      create table load_target as select (select id from resources where slug='sci-01') resource_id,
        (((now() at time zone 'Asia/Kolkata')::date + 2 + time '09:00') at time zone 'Asia/Kolkata') s,
        (((now() at time zone 'Asia/Kolkata')::date + 2 + time '10:00') at time zone 'Asia/Kolkata') e;"

echo "── 1) HOT SLOT: $((C*T)) attempts from up to 1000 distinct users on ONE slot, $C parallel connections"
pgbench -n -h $PGHOST -p $PGPORT -U $PGUSER -c $C -j 8 -t $T -f loadtest/contention.sql $DB | grep -E "number of transactions actually|latency average|tps ="
echo "confirmed bookings on that slot (must be 1): $(q -c "select count(*) from bookings b, load_target t where b.resource_id=t.resource_id and b.during && tstzrange(t.s,t.e) and b.status='confirmed'")"

echo; echo "── 2) SPREAD: Zipf-skewed demand over 30 rooms × 8 slots (day +3)"
q -c "update load_target set s = s + interval '1 day', e = e + interval '1 day'; delete from rate_limits; update app_settings set daily_limit_minutes = 480;"
pgbench -n -h $PGHOST -p $PGPORT -U $PGUSER -c $C -j 8 -t $T -f loadtest/spread.sql $DB | grep -E "number of transactions actually|latency average|tps ="
q -c "update app_settings set daily_limit_minutes = 240;"
echo "overlapping confirmed pairs in whole table (must be 0): $(q -c "select count(*) from bookings a join bookings b on a.resource_id=b.resource_id and a.id<b.id and a.status='confirmed' and b.status='confirmed' and a.during && b.during")"
echo "bookings created: $(q -c "select count(*) from bookings where title='spread' and status='confirmed'")"

echo; echo "── 3) LOAD LAB primitive: $((C*T)) attempts on 20 slots"
q -c "select lab_cleanup(); delete from lab_bookings;"
pgbench -n -h $PGHOST -p $PGPORT -U $PGUSER -c $C -j 8 -t $T -f loadtest/lab.sql $DB | grep -E "number of transactions actually|latency average|tps ="
echo "lab summary: $(q -c "select lab_summary('11111111-1111-1111-1111-111111111111')")"
