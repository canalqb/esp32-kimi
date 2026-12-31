-- 0040_meta_social_fb_ig.sql
-- Integracao Meta Graph API para Facebook (Paginas) e Instagram Business:
-- publicacao de posts, monitoramento de comentarios por postagem e resposta automatica/manual via IA.

create table if not exists esp32.social_meta_config (
  id                     uuid primary key default gen_random_uuid(),
  device_id              uuid not null references esp32.devices(id) on delete cascade,
  owner_email            text not null,
  enabled                boolean not null default false,
  reuse_whatsapp_token   boolean not null default true,
  access_token_enc       text not null default '',
  access_token_iv        text not null default '',
  access_token_hint      text not null default '',
  app_secret_enc         text not null default '',
  app_secret_iv          text not null default '',
  app_secret_hint        text not null default '',
  verify_token           text not null default '',
  graph_version          text not null default 'v21.0',
  fb_page_id             text not null default '',
  fb_page_name           text not null default '',
  fb_page_token_enc      text not null default '',
  fb_page_token_iv       text not null default '',
  ig_account_id          text not null default '',
  ig_username            text not null default '',
  auto_reply_comments    boolean not null default true,
  monitor_interval_min   int not null default 10,
  reply_prompt           text not null default 'Responda comentarios de forma cordial, objetiva, util e em portugues do Brasil, representando o canal sem inventar informacoes.',
  last_polled_at         timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (device_id, owner_email)
);

create table if not exists esp32.social_meta_posts (
  id              uuid primary key default gen_random_uuid(),
  device_id       uuid not null references esp32.devices(id) on delete cascade,
  owner_email     text not null,
  platform        text not null check (platform in ('facebook', 'instagram')),
  remote_post_id  text not null,
  caption         text not null default '',
  media_url       text not null default '',
  permalink       text not null default '',
  status          text not null default 'published',
  published_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  unique (device_id, owner_email, platform, remote_post_id)
);

create table if not exists esp32.social_meta_comments (
  id                uuid primary key default gen_random_uuid(),
  device_id         uuid not null references esp32.devices(id) on delete cascade,
  owner_email       text not null,
  platform          text not null check (platform in ('facebook', 'instagram')),
  remote_post_id    text not null,
  post_caption      text not null default '',
  remote_comment_id text not null,
  author_id         text not null default '',
  author_name       text not null default '',
  comment_text      text not null default '',
  reply_text        text not null default '',
  reply_comment_id  text not null default '',
  status            text not null default 'pending',
  error             text not null default '',
  commented_at      timestamptz not null default now(),
  replied_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (device_id, owner_email, platform, remote_comment_id)
);

create index if not exists idx_social_meta_posts_owner
  on esp32.social_meta_posts(device_id, owner_email, published_at desc);

create index if not exists idx_social_meta_comments_owner
  on esp32.social_meta_comments(device_id, owner_email, status, commented_at desc);

alter table esp32.social_meta_config enable row level security;
alter table esp32.social_meta_posts enable row level security;
alter table esp32.social_meta_comments enable row level security;

grant usage on schema esp32 to service_role;
grant all on table esp32.social_meta_config to service_role;
grant all on table esp32.social_meta_posts to service_role;
grant all on table esp32.social_meta_comments to service_role;

notify pgrst, 'reload schema';
