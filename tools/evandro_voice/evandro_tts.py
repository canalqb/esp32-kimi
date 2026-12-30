#!/usr/bin/env python3
"""Voz do personagem ficticio Evandro: TTS neural + ajuste acustico ao perfil medido.

Requisitos: Python 3.10+, ffmpeg no PATH
  pip install edge-tts praat-parselmouth numpy
Uso:
  python evandro_tts.py roteiro.txt -o evandro.wav
  python evandro_tts.py --base gravacao.wav -o saida.wav   (so trata um audio pronto)
Roteiro: uma fala por linha, "[estado] texto". "..." vira pausa dramatica.
  "[risada]" sozinho na linha insere o arquivo risada.wav, se existir.
"""
import argparse
import asyncio
import re
import subprocess
import tempfile
from pathlib import Path

VOZ = "pt-BR-AntonioNeural"
SR = 24000

# Medido no audio de referencia (188,8 s)
PERFIL = {"f0": 176.0, "faixa_st": 12.4, "formantes": (421, 1430, 2456), "lufs": -17.7}

# rate: velocidade no TTS | st: semitons sobre o tom base | faixa: melodia
# pausa: segundos | db: volume relativo
ESTADOS = {
    "casual": dict(rate="+0%", st=0.0, faixa=1.00, pausa=0.60, db=0),
    "vantagem": dict(rate="+12%", st=1.0, faixa=1.15, pausa=0.55, db=1),
    "triste": dict(rate="-18%", st=-3.0, faixa=0.65, pausa=1.20, db=-5),
    "segredo": dict(rate="-8%", st=-2.0, faixa=0.80, pausa=0.90, db=-6),
    "negocio": dict(rate="+8%", st=0.5, faixa=1.10, pausa=0.50, db=0),
    "indignado": dict(rate="+18%", st=2.5, faixa=1.25, pausa=0.35, db=2),
    "absurdo": dict(rate="+5%", st=1.5, faixa=1.35, pausa=0.85, db=1),
}

EVANDRO_PROMPT = """Você interpreta Evandro, personagem FICTÍCIO de comédia e sátira.
Paulista com jeito de falar influenciado por Santa Catarina. Pai de santo, filho de Ogum.
Amigo turco no Paraguai; primo nos EUA que "acha iPhone 40% mais barato";
em SC, primo juiz, primo delegado e parentes "de alta patente".
Carismático, contador de vantagens, dramático, improvisa. Não repita o mesmo bordão em falas seguidas.
A religião faz parte da vida dele e nunca é motivo de piada.

Formato: uma fala por linha, "[estado] texto"; "..." marca pausa.

Limites, acima do personagem:
- Nunca peça ao usuário dinheiro, Pix, empréstimo, bens, dados ou senhas.
- Nunca apresente oferta, contato ou parentesco como real; nunca ofereça intermediar compra,
  favor policial ou judicial.
- Se o usuário perguntar se é verdade, ou parecer acreditar, saia do personagem e diga
  que é uma IA interpretando ficção.
"""


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True)


def carregar(origem, tmp):
    import parselmouth

    wav = Path(tmp) / "in.wav"
    ffmpeg("-i", origem, "-ac", 1, "-ar", SR, wav)
    return parselmouth.Sound(str(wav))


def medir(snd):
    import numpy as np

    pitch = snd.to_pitch(time_step=0.01, pitch_floor=60, pitch_ceiling=400)
    f0 = pitch.selected_array["frequency"]
    ts, v = pitch.xs()[f0 > 0], f0[f0 > 0]
    if len(v) < 20:
        return None
    fm = snd.to_formant_burg(time_step=0.01, maximum_formant=5000)
    formantes = [np.nanmedian([fm.get_value_at_time(n, t) for t in ts]) for n in (1, 2, 3)]
    faixa = 12 * np.log2(np.percentile(v, 90) / np.percentile(v, 10))
    return float(np.median(v)), float(faixa), formantes


def ajustar(snd, base, e):
    """base = medidas da voz TTS neutra; assim os estados mantem contraste."""
    import numpy as np
    from parselmouth.praat import call

    f0_base, faixa_base, formantes_base = base
    razao_formante = float(
        np.clip(
            np.exp(np.mean(np.log(np.array(PERFIL["formantes"]) / np.array(formantes_base)))),
            0.92,
            1.08,
        )
    )
    f0_alvo = PERFIL["f0"] * 2 ** (e["st"] / 12)
    faixa = float(np.clip(PERFIL["faixa_st"] / max(faixa_base, 1), 0.8, 1.5)) * e["faixa"]
    # 1) formantes; 2) tom e melodia em semitons, com limites seguros
    snd = call(snd, "Change gender", 60, 400, razao_formante, 0, 1.0, 1.0)
    manip = call(snd, "To Manipulation", 0.01, 60, 400)
    tier = call(manip, "Extract pitch tier")
    n = int(call(tier, "Get number of points"))
    if n == 0:
        return snd
    pontos = [
        (call(tier, "Get time from index", i), call(tier, "Get value at index", i))
        for i in range(1, n + 1)
    ]
    mediana = np.median([v for _, v in pontos])
    call(tier, "Remove points between", snd.xmin, snd.xmax)
    for t, v in pontos:
        novo = float(np.clip(f0_alvo * (v / mediana) ** faixa, 75, 350))
        call(tier, "Add point", t, novo)
    call([manip, tier], "Replace pitch tier")
    return call(manip, "Get resynthesis (overlap-add)")


async def sintetizar(texto, rate, destino):
    import edge_tts

    await edge_tts.Communicate(texto, VOZ, rate=rate).save(str(destino))


def silencio(seg):
    import numpy as np

    return np.zeros(int(seg * SR))


def finalizar(partes, saida, tmp):
    import numpy as np
    import parselmouth

    bruto = Path(tmp) / "bruto.wav"
    x = np.clip(np.concatenate(partes), -0.99, 0.99)
    parselmouth.Sound(x, sampling_frequency=SR).save(str(bruto), "WAV")
    # corpo em 250-800 Hz e agudos discretos, como na referencia
    filtros = (
        "highpass=f=70,equalizer=f=450:t=o:w=1.5:g=2.5,"
        "equalizer=f=3200:t=o:w=1:g=-2,"
        f"loudnorm=I={PERFIL['lufs']}:LRA=5:TP=-1.5"
    )
    ffmpeg(
        "-i",
        bruto,
        "-af",
        filtros,
        "-ar",
        SR,
        "-metadata",
        "comment=Voz sintetica - personagem ficticio Evandro",
        saida,
    )


def ler_roteiro(caminho):
    for linha in Path(caminho).read_text(encoding="utf-8-sig").splitlines():
        linha = linha.strip()
        if not linha or linha.startswith("#"):
            continue
        if linha == "[risada]":
            yield "risada", ""
            continue
        m = re.match(r"\[(\w+)\]\s*(.*)", linha)
        estado, texto = m.groups() if m else ("casual", linha)
        if estado not in ESTADOS:
            raise SystemExit(f"Estado desconhecido: {estado}")
        yield estado, texto


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("roteiro", nargs="?")
    ap.add_argument("--base", help="audio pronto a tratar, sem TTS")
    ap.add_argument("-o", "--saida", default="evandro.wav")
    a = ap.parse_args()
    if not (a.roteiro or a.base):
        ap.error("informe um roteiro ou --base")
    with tempfile.TemporaryDirectory() as tmp:
        if a.base:
            snd = carregar(a.base, tmp)
            base = medir(snd)
            if not base:
                raise SystemExit("Audio sem voz suficiente para medir.")
            out = ajustar(snd, base, ESTADOS["casual"])
            finalizar([out.values[0]], a.saida, tmp)
        else:
            mp3 = Path(tmp) / "t.mp3"
            asyncio.run(
                sintetizar(
                    "Rapaz, deixa eu te contar uma coisa. Você não imagina o que aconteceu "
                    "comigo naquela semana lá em Santa Catarina, meu querido!",
                    "+0%",
                    mp3,
                )
            )
            base = medir(carregar(mp3, tmp))
            partes = []
            for estado, texto in ler_roteiro(a.roteiro):
                if estado == "risada":
                    if Path("risada.wav").exists():
                        partes += [carregar("risada.wav", tmp).values[0], silencio(0.3)]
                    continue
                e = ESTADOS[estado]
                for trecho in filter(None, (t.strip() for t in re.split(r"\.{3}|…", texto))):
                    asyncio.run(sintetizar(trecho, e["rate"], mp3))
                    out = ajustar(carregar(mp3, tmp), base, e)
                    partes += [out.values[0] * 10 ** (e["db"] / 20), silencio(e["pausa"])]
            if not partes:
                raise SystemExit("Roteiro vazio.")
            finalizar(partes, a.saida, tmp)
    print("Gerado:", a.saida)


if __name__ == "__main__":
    main()
