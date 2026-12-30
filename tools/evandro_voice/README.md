# Evandro — Malandro das mil histórias (TTS local + perfil vocal)

Módulo local complementar à personalidade vocal **`evandro`** cadastrada na **Inteligência Vocal** (`Configurações → Inteligência Vocal`).

## Requisitos (execução local)
- Python 3.10+
- `ffmpeg` disponível no `PATH`
- Dependências Python:
  ```powershell
  pip install edge-tts praat-parselmouth numpy
  ```

## Uso
```powershell
python tools/evandro_voice/evandro_tts.py tools/evandro_voice/roteiro.txt -o evandro.wav
# Ou apenas ajustar um áudio já gravado:
python tools/evandro_voice/evandro_tts.py --base gravacao.wav -o saida.wav
```

## Testes unitários
```powershell
python -m unittest discover -s tools/evandro_voice -p "test_*.py" -v
```

## Observações
- O `edge-tts` é um pacote não oficial que acessa o serviço de voz da Microsoft e requer internet. Para uso comercial/monetizado, utilize um provedor TTS com licença clara e identifique o áudio publicado como voz gerada por IA.
- Clonagem de voz só deve ser feita com a própria voz ou autorização escrita do titular.
