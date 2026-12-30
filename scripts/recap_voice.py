"""Offline, line-oriented audio adapter. Never import code from model bundles."""
import base64
import io
import json
from pathlib import Path
import sys
import wave


def renderer(folder):
    # A complete Piper export includes the adjacent .onnx.json metadata file.
    for model in sorted(folder.glob("*.onnx")):
        if Path(str(model) + ".json").is_file():
            from piper import PiperVoice
            voice = PiperVoice.load(str(model))

            def render(text, language):
                output = io.BytesIO()
                with wave.open(output, "wb") as audio:
                    voice.synthesize_wav(text, audio)
                return output.getvalue()
            return render

    # Only load local, non-pickle weights with a built-in Transformers architecture.
    if not (folder / "config.json").is_file() or not any(folder.glob("*.safetensors")):
        raise ValueError("Unsupported voice bundle")
    import numpy as np
    from transformers import pipeline
    tts = pipeline("text-to-speech", model=str(folder), device=-1,
                   trust_remote_code=False, model_kwargs={"use_safetensors": True})

    def render(text, language):
        prediction = tts(text)
        samples = np.asarray(prediction["audio"]).squeeze()
        if samples.ndim != 1 or not samples.size or samples.size > 4_000_000:
            raise ValueError("Invalid audio shape")
        output = io.BytesIO()
        with wave.open(output, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(int(prediction["sampling_rate"]))
            audio.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        return output.getvalue()
    return render


if __name__ == "__main__":
    render = renderer(Path(sys.argv[1]))
    for line in sys.stdin:
        cue = json.loads(line)
        print(base64.b64encode(render(cue["text"], cue["language"])).decode("ascii"), flush=True)
