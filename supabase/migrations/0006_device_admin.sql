-- Primeiro usuario Google que se conectar ao dispositivo torna-se o administrador.
alter table esp32.devices
  add column if not exists admin_email text;

-- Define o administrador atual com base na conexao mais antiga ja registrada (se ainda estiver vazio)
update esp32.devices d
set admin_email = sub.account_email
from (
  select distinct on (device_id) device_id, account_email
  from esp32.drive_connections
  where account_email is not null and account_email <> ''
  order by device_id, updated_at asc
) sub
where d.id = sub.device_id
  and (d.admin_email is null or d.admin_email = '');

notify pgrst, 'reload schema';
