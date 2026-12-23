-- Times on installs and reports are rounded to the hour, and no table holds
-- an IP address, a full page address or anything that names a person.

create table installs (
  id          bigint generated always as identity primary key,
  token_hash  text not null unique,
  created_at  timestamptz not null,
  upheld      integer not null default 0,
  feed_upheld integer not null default 0,
  rejected    integer not null default 0
);

create table sites (
  key           text primary key,
  hash          text not null,
  domain        text not null,
  status        text not null default 'none' check (status in ('none', 'review', 'caution', 'danger')),
  hold          text,
  category      text,
  reports       integer not null default 0,
  safe_votes    integer not null default 0,
  danger_weight real not null default 0,
  safe_weight   real not null default 0,
  decision      text check (decision in ('listed', 'cleared')),
  decided_at    timestamptz,
  updated_at    timestamptz not null default now()
);
create index sites_hash_prefix on sites (left(hash, 4));
create index sites_status on sites (status) where status <> 'none';

create table reports (
  id            bigint generated always as identity primary key,
  install_id    bigint not null references installs (id) on delete cascade,
  site_key      text not null references sites (key) on delete cascade,
  kind          text not null check (kind in ('danger', 'safe')),
  category      text,
  note          text,
  -- A keyed hash of the reporter's network and this site, so it can't link one
  -- person's reports across sites. Erased after 30 days; the group number stays.
  network_tag   text,
  network_group integer not null,
  outcome       text check (outcome in ('upheld', 'rejected')),
  -- True once the public threat list has been compared with this report.
  feed_checked  boolean not null default false,
  reported_at   timestamptz not null,
  unique (install_id, site_key),
  check ((kind = 'danger') = (category is not null))
);
create index reports_site on reports (site_key);

create table disputes (
  id           bigint generated always as identity primary key,
  -- The person keeps the reference; only its hash is stored.
  ref_hash     text not null unique,
  site_key     text not null references sites (key) on delete cascade,
  message      text not null,
  dns_token    text not null,
  verified_at  timestamptz,
  state        text not null default 'open' check (state in ('open', 'accepted', 'declined')),
  reply        text,
  created_at   timestamptz not null default now()
);
create index disputes_open on disputes (site_key) where state = 'open';

-- Every moderator decision, shown on the site's public page.
create table decisions (
  id         bigint generated always as identity primary key,
  site_key   text not null references sites (key) on delete cascade,
  action     text not null check (action in ('listed', 'cleared')),
  reason     text not null,
  decided_at timestamptz not null default now()
);
create index decisions_site on decisions (site_key);

create table used_challenges (
  id         text primary key,
  expires_at timestamptz not null
);
