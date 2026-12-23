ALTER TABLE service_readings DROP CONSTRAINT service_readings_service_check;
ALTER TABLE service_readings ADD CONSTRAINT service_readings_service_check
  CHECK (service IN ('host','staging','houston','postgres','db-chita','db-chita_staging','db-houston'));
