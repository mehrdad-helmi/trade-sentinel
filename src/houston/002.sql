-- Aggregate metrics only. Staging never writes to the production event stream.
CREATE TABLE service_readings (
  service text NOT NULL CHECK (service IN ('staging','houston','postgres','db-chita','db-chita_staging','db-houston')),
  sampled timestamptz NOT NULL,
  metrics jsonb NOT NULL,
  PRIMARY KEY (service,sampled)
);
CREATE INDEX service_readings_age ON service_readings(sampled);
CREATE TABLE service_daily (
  service text NOT NULL,
  day date NOT NULL,
  totals jsonb NOT NULL,
  PRIMARY KEY (service,day)
);
