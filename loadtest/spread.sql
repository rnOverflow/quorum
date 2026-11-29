-- pgbench script: 1000 students each pick a random room × slot among 30 rooms × 8 slots (realistic skew)
\set n random(1, 1000)
\set room random_zipfian(1, 30, 1.2)
\set slot random_zipfian(0, 7, 1.1)
select set_config('request.jwt.claim.sub', (select id::text from load_users where n = :n), false);
select book_resource((select id from resources order by slug offset :room - 1 limit 1),
       (select s from load_target) + :slot * interval '1 hour', (select s from load_target) + (:slot + 1) * interval '1 hour', 'spread');
