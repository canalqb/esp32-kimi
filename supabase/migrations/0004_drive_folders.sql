alter table esp32.drive_connections
  add column if not exists root_folder_id text,
  add column if not exists config_folder_id text;
notify pgrst, 'reload schema';
