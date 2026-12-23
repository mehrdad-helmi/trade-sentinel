CREATE TABLE administrator(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 username text NOT NULL, password_hash text NOT NULL, seed text NOT NULL, last_step bigint NOT NULL
);
CREATE TABLE sessions (digest text PRIMARY KEY, expires timestamptz NOT NULL);
CREATE TABLE recovery_codes(digest text PRIMARY KEY);
CREATE TABLE enrollment(digest text PRIMARY KEY,seed text NOT NULL,expires timestamptz NOT NULL);
CREATE TABLE received(id uuid PRIMARY KEY, recorded timestamptz DEFAULT now());
CREATE INDEX received_age ON received(recorded);
CREATE TABLE readings(sampled timestamptz PRIMARY KEY, metrics jsonb NOT NULL);
CREATE TABLE latest(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), sampled timestamptz NOT NULL, payload jsonb NOT NULL,replaying boolean NOT NULL);
CREATE TABLE market_history(
 symbol text NOT NULL, sampled timestamptz NOT NULL, status jsonb NOT NULL, PRIMARY KEY(symbol,sampled)
);
CREATE INDEX market_history_age ON market_history(sampled);
CREATE TABLE accounts(
 uid int PRIMARY KEY, username text NOT NULL, registered timestamptz, linked boolean NOT NULL, active timestamptz, updated timestamptz NOT NULL
);
CREATE INDEX accounts_activity ON accounts(active DESC);
CREATE INDEX accounts_signup ON accounts(registered);
CREATE TABLE activity(uid int NOT NULL, day date NOT NULL, PRIMARY KEY(day,uid));
CREATE TABLE sends(id uuid PRIMARY KEY,uid int NOT NULL, sent timestamptz NOT NULL,result text NOT NULL);
CREATE INDEX sends_at ON sends(sent DESC);
CREATE INDEX sends_account ON sends(uid,sent DESC);
CREATE TABLE incidents(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 condition text NOT NULL, opened timestamptz NOT NULL, ended timestamptz,
 UNIQUE(condition,opened)
);
CREATE INDEX incidents_time ON incidents(opened DESC);
CREATE TABLE notices(
 incident bigint REFERENCES incidents ON DELETE CASCADE,
 recovery boolean NOT NULL, attempts integer DEFAULT 0, due timestamptz DEFAULT now(), sent timestamptz,
 PRIMARY KEY(incident,recovery)
);
CREATE TABLE daily(day date PRIMARY KEY, totals jsonb NOT NULL);
