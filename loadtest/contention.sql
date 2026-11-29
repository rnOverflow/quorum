-- pgbench script: each transaction = one student trying to book the SAME hot slot
\set n random(1, 1000)
select set_config('request.jwt.claim.sub', (select id::text from load_users where n = :n), false);
select book_resource((select resource_id from load_target), (select s from load_target), (select e from load_target), 'rush');
