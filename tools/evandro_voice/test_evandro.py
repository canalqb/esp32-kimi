import unittest
from pathlib import Path

from evandro_tts import ESTADOS, EVANDRO_PROMPT, PERFIL, ler_roteiro


class TestEvandroVoice(unittest.TestCase):
    def test_sete_estados_presentes(self):
        esperados = {"casual", "vantagem", "triste", "segredo", "negocio", "indignado", "absurdo"}
        self.assertEqual(set(ESTADOS.keys()), esperados)

    def test_perfil_acustico_medido(self):
        self.assertAlmostEqual(PERFIL["f0"], 176.0)
        self.assertAlmostEqual(PERFIL["faixa_st"], 12.4)
        self.assertEqual(PERFIL["formantes"], (421, 1430, 2456))
        self.assertAlmostEqual(PERFIL["lufs"], -17.7)

    def test_ler_roteiro_exemplo(self):
        roteiro = Path(__file__).parent / "roteiro.txt"
        linhas = list(ler_roteiro(roteiro))
        self.assertEqual(len(linhas), 7)
        self.assertEqual(linhas[0][0], "casual")
        self.assertEqual(linhas[4][0], "risada")
        self.assertEqual(linhas[-1][0], "absurdo")

    def test_limites_seguranca_no_prompt(self):
        self.assertIn("Nunca peça ao usuário dinheiro, Pix", EVANDRO_PROMPT)
        self.assertIn("saia do personagem", EVANDRO_PROMPT)
        self.assertIn("FICTÍCIO", EVANDRO_PROMPT)


if __name__ == "__main__":
    unittest.main()
