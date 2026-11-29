-- Quorum · seed data (idempotent)
insert into public.resources(slug,name,building,floor,kind,capacity,amenities,slot_minutes,max_booking_minutes,open_time,close_time) values
  ('lib-01','Quiet Pod 1','Central Library',2,'study_room',2,'{"whiteboard","power"}',30,120,'08:00','22:00'),
  ('lib-02','Quiet Pod 2','Central Library',2,'study_room',2,'{"power","display"}',30,120,'08:00','22:00'),
  ('lib-03','Quiet Pod 3','Central Library',2,'study_room',4,'{"whiteboard","power"}',30,120,'08:00','22:00'),
  ('lib-04','Quiet Pod 4','Central Library',2,'study_room',4,'{"power","display"}',30,120,'08:00','22:00'),
  ('lib-05','Quiet Pod 5','Central Library',3,'study_room',6,'{"whiteboard","power"}',30,120,'08:00','22:00'),
  ('lib-06','Quiet Pod 6','Central Library',3,'study_room',6,'{"power","display"}',30,120,'08:00','22:00'),
  ('lib-07','Quiet Pod 7','Central Library',3,'study_room',8,'{"whiteboard","power"}',30,120,'08:00','22:00'),
  ('lib-08','Quiet Pod 8','Central Library',3,'study_room',10,'{"power","display"}',30,120,'08:00','22:00'),
  ('eng-01','Design Room E1','Engineering Block',1,'study_room',4,'{"whiteboard","display","power"}',30,120,'08:00','22:00'),
  ('eng-02','Design Room E2','Engineering Block',1,'study_room',6,'{"whiteboard","display","power"}',30,120,'08:00','22:00'),
  ('eng-03','Design Room E3','Engineering Block',1,'study_room',6,'{"whiteboard","display","power"}',30,120,'08:00','22:00'),
  ('eng-04','Design Room E4','Engineering Block',2,'study_room',8,'{"whiteboard","display","power"}',30,120,'08:00','22:00'),
  ('eng-05','Design Room E5','Engineering Block',2,'study_room',10,'{"whiteboard","display","power"}',30,120,'08:00','22:00'),
  ('eng-06','Design Room E6','Engineering Block',2,'study_room',12,'{"whiteboard","display","power"}',30,120,'08:00','22:00'),
  ('lab-01','Compute Lab 1','Engineering Block',0,'lab',12,'{"gpu workstations","power"}',30,180,'08:00','20:00'),
  ('lab-02','Compute Lab 2','Engineering Block',0,'lab',12,'{"gpu workstations","power"}',30,180,'08:00','20:00'),
  ('lab-03','Compute Lab 3','Engineering Block',0,'lab',20,'{"gpu workstations","power"}',30,180,'08:00','20:00'),
  ('lab-04','Compute Lab 4','Engineering Block',0,'lab',20,'{"gpu workstations","power"}',30,180,'08:00','20:00'),
  ('mus-01','Practice Room 1','Arts Centre',1,'music_room',1,'{"piano","soundproof"}',60,120,'08:00','22:00'),
  ('mus-02','Practice Room 2','Arts Centre',1,'music_room',3,'{"piano","soundproof"}',60,120,'08:00','22:00'),
  ('mus-03','Practice Room 3','Arts Centre',1,'music_room',4,'{"soundproof","drum kit"}',60,120,'08:00','22:00'),
  ('mus-04','Practice Room 4','Arts Centre',1,'music_room',6,'{"soundproof","drum kit"}',60,120,'08:00','22:00'),
  ('stu-01','Podcast Studio 1','Media House',1,'studio',3,'{"mics","acoustic panels"}',30,120,'08:00','22:00'),
  ('stu-02','Podcast Studio 2','Media House',1,'studio',4,'{"mics","acoustic panels"}',30,120,'08:00','22:00'),
  ('stu-03','Podcast Studio 3','Media House',1,'studio',6,'{"mics","acoustic panels"}',30,120,'08:00','22:00'),
  ('eq-01','3D Printer Bay','Maker Space',0,'equipment',1,'{"walk-up"}',60,240,'08:00','20:00'),
  ('eq-02','VR Headset Kit','Maker Space',0,'equipment',1,'{"walk-up"}',60,240,'08:00','20:00'),
  ('eq-03','Laser Cutter','Maker Space',0,'equipment',1,'{"training required"}',60,240,'08:00','20:00'),
  ('sci-01','Group Study Hall 1','Science Complex',1,'study_room',14,'{"whiteboard","display","power"}',30,120,'08:00','22:00'),
  ('sci-02','Group Study Hall 2','Science Complex',1,'study_room',16,'{"whiteboard","display","power"}',30,120,'08:00','22:00')
on conflict (slug) do nothing;

-- Walk-up equipment (printers, headsets…) is exempt from check-in / no-show release.
update public.resources set requires_checkin = false where kind = 'equipment';
