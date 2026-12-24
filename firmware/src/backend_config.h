// Configuracao do backend (Supabase Edge Functions).
// Nenhuma chave do Supabase fica no firmware: a autenticacao usa o token de sessao
// do dispositivo, obtido em tempo de execucao via device-auth e guardado na NVS.
#pragma once

#define SB_FUNCTIONS_URL "https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1"
#define SB_SYNC_INTERVAL_H 12
