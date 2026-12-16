// Configuracao do backend (Supabase Edge Functions).
// A chave anon e uma chave publica de cliente (protegida por RLS: nao acessa tabelas).
// O token de sessao do dispositivo e obtido em tempo de execucao via device-auth e fica na NVS.
#pragma once

#define SB_FUNCTIONS_URL "https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1"
#define SB_ANON_KEY "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im91d2FhZWlxZW1pZ3VxZG13bmliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAyNDI3MjgsImV4cCI6MjA5NTgxODcyOH0.ra62l7wj3Cv9mMF5Py45xAoxzLCMORCMR24z8zWhqwo"
#define SB_SYNC_INTERVAL_H 12
