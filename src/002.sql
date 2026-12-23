-- Only delivery state lives here. Houston owns diagnostics and retention.
ALTER TABLE users ADD COLUMN registered_at timestamptz;
ALTER TABLE users ALTER COLUMN registered_at SET DEFAULT now();
CREATE TABLE diagnostic_queue (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  recorded timestamptz NOT NULL DEFAULT clock_timestamp(),
  payload jsonb NOT NULL
);
CREATE TABLE diagnostic_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT true,
  state jsonb NOT NULL
);
CREATE TABLE user_presence (
  uid integer PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  last_active timestamptz NOT NULL
);

CREATE FUNCTION publish_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM diagnostic_state WHERE enabled OR TG_OP='DELETE') THEN RETURN NULL; END IF;
 IF TG_OP='DELETE' THEN
  INSERT INTO diagnostic_queue(payload) VALUES(jsonb_build_object('type','removed','uid',OLD.id));
 ELSE
  INSERT INTO diagnostic_queue(payload)
   SELECT jsonb_build_object('type','account','uid',NEW.id,'username',coalesce(NEW.username,''),
   'linked',NEW.chat IS NOT NULL,'registered',floor(extract(epoch FROM NEW.registered_at)*1000),
   'active',floor(extract(epoch FROM (SELECT last_active FROM user_presence WHERE uid=NEW.id))*1000));
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER publish_account AFTER INSERT OR UPDATE OF username,chat OR DELETE ON users
 FOR EACH ROW EXECUTE FUNCTION publish_account();
