"""
Synthèse vocale par lots avec Piper (appelé par scripts/generate-audio.ts).

Entrée : un fichier JSON Lines, une ligne par clip : {"wav": "chemin.wav", "text": "..."}
Sortie : un WAV 16 bits mono par ligne. Affiche la progression sur stdout.

Usage : python piper_batch.py <modele.onnx> <clips.jsonl>
"""

import json
import sys
import wave

from piper import PiperVoice, SynthesisConfig


def main() -> None:
    model, jobs = sys.argv[1], sys.argv[2]
    voice = PiperVoice.load(model)
    config = SynthesisConfig(length_scale=1.0)
    with open(jobs, encoding="utf-8") as f:
        lines = [json.loads(line) for line in f if line.strip()]
    for i, job in enumerate(lines, 1):
        with wave.open(job["wav"], "wb") as wav:
            voice.synthesize_wav(job["text"], wav, syn_config=config)
        if i % 100 == 0 or i == len(lines):
            print(f"{i}/{len(lines)}", flush=True)


if __name__ == "__main__":
    main()
