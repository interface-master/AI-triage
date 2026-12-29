-- Two schemas keep the test honest:
--   records     what a real restaurant would write down. The clerk can read it.
--   answer_key  what we broke. The clerk has no access at all.

CREATE SCHEMA IF NOT EXISTS records;
CREATE SCHEMA IF NOT EXISTS answer_key;

CREATE TABLE IF NOT EXISTS records.evenings (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opened_at  timestamp NOT NULL
);

CREATE TABLE IF NOT EXISTS records.seatings (
  evening_id integer NOT NULL REFERENCES records.evenings ON DELETE CASCADE,
  table_no   integer NOT NULL,
  party_size integer NOT NULL,
  at         timestamp NOT NULL
);

CREATE TABLE IF NOT EXISTS records.orders (
  evening_id  integer NOT NULL REFERENCES records.evenings ON DELETE CASCADE,
  order_id    integer NOT NULL,
  dish_id     integer NOT NULL,
  table_no    integer NOT NULL,
  seat        integer NOT NULL,
  dish        text NOT NULL,
  course      text NOT NULL,
  waiter_note text,
  entered_at  timestamp NOT NULL,
  terminal    text NOT NULL,
  pager       text NOT NULL,
  PRIMARY KEY (evening_id, dish_id)
);

CREATE TABLE IF NOT EXISTS records.station_tickets (
  evening_id   integer NOT NULL,
  component_id integer NOT NULL,
  dish_id      integer NOT NULL,
  order_id     integer NOT NULL,
  station      text NOT NULL,
  item         text NOT NULL,
  note         text,
  due_at       timestamp NOT NULL,
  burner       text,
  supplier     text,
  lot          text,
  tub          text,
  prep_batch   text,
  washer       text,
  shelf        text,
  rack         text,
  PRIMARY KEY (evening_id, component_id),
  FOREIGN KEY (evening_id, dish_id) REFERENCES records.orders ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS records.plate_events (
  evening_id   integer NOT NULL REFERENCES records.evenings ON DELETE CASCADE,
  role         text NOT NULL,
  event        text NOT NULL,
  at           timestamp NOT NULL,
  table_no     integer NOT NULL,
  order_id     integer,
  course       text,
  component_id integer
);

CREATE TABLE IF NOT EXISTS records.supplies (
  evening_id integer NOT NULL REFERENCES records.evenings ON DELETE CASCADE,
  role       text NOT NULL,
  kind       text NOT NULL,
  label      text NOT NULL,
  item       text NOT NULL,
  at         timestamp NOT NULL
);

CREATE TABLE IF NOT EXISTS records.equipment_readings (
  evening_id integer NOT NULL REFERENCES records.evenings ON DELETE CASCADE,
  equipment  text NOT NULL,
  celsius    numeric(5, 1) NOT NULL,
  at         timestamp NOT NULL
);

CREATE TABLE IF NOT EXISTS records.complaints (
  evening_id   integer NOT NULL REFERENCES records.evenings ON DELETE CASCADE,
  complaint_id integer NOT NULL,
  table_no     integer NOT NULL,
  seat         integer NOT NULL,
  order_id     integer NOT NULL,
  text         text NOT NULL,
  at           timestamp NOT NULL,
  PRIMARY KEY (evening_id, complaint_id)
);

CREATE INDEX IF NOT EXISTS seatings_evening ON records.seatings (evening_id, at);
CREATE INDEX IF NOT EXISTS orders_by_order ON records.orders (evening_id, order_id);
CREATE INDEX IF NOT EXISTS station_tickets_by_order ON records.station_tickets (evening_id, order_id);
CREATE INDEX IF NOT EXISTS plate_events_by_order ON records.plate_events (evening_id, order_id);
CREATE INDEX IF NOT EXISTS supplies_evening ON records.supplies (evening_id);
CREATE INDEX IF NOT EXISTS equipment_readings_evening ON records.equipment_readings (evening_id, at);

CREATE TABLE IF NOT EXISTS answer_key.evenings (
  evening_id integer PRIMARY KEY REFERENCES records.evenings ON DELETE CASCADE,
  seed       bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS answer_key.failures (
  evening_id integer NOT NULL REFERENCES records.evenings ON DELETE CASCADE,
  cause      text NOT NULL,
  role       text NOT NULL,
  starts_at  timestamp NOT NULL,
  ends_at    timestamp NOT NULL
);

CREATE TABLE IF NOT EXISTS answer_key.complaint_causes (
  evening_id   integer NOT NULL,
  complaint_id integer NOT NULL,
  cause        text,
  role         text,
  PRIMARY KEY (evening_id, complaint_id),
  FOREIGN KEY (evening_id, complaint_id) REFERENCES records.complaints ON DELETE CASCADE
);

-- The clerk's code runs as this role: read the records, nothing else.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'clerk') THEN
    CREATE ROLE clerk NOLOGIN;
  END IF;
END
$$;

REVOKE ALL ON SCHEMA answer_key FROM PUBLIC;
GRANT USAGE ON SCHEMA records TO clerk;
GRANT SELECT ON ALL TABLES IN SCHEMA records TO clerk;
