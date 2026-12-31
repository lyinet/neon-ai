"""Offline, line-oriented audio adapter. Never import code from model bundles."""
import base64
from contextlib import redirect_stdout
import importlib
import inspect
import io
import json
from pathlib import Path
import re
import sys
import wave


class MissingRuntime(Exception):
    """Only a fixed package identifier crosses the process boundary."""


def wave_bytes(prediction, rate=None):
    if isinstance(prediction, (bytes, bytearray)):
        with wave.open(io.BytesIO(prediction), "rb") as wav:
            if not wav.getnframes() or wav.getnchannels() not in (1, 2):
                raise ValueError
        return bytes(prediction)
    if isinstance(prediction, dict):
        rate = prediction.get("sampling_rate", prediction.get("sample_rate", rate))
        prediction = prediction.get("audio", prediction.get("waveform"))
    elif isinstance(prediction, tuple):
        first, second = prediction[0], prediction[1] if len(prediction) > 1 else None
        if isinstance(second, dict):
            prediction = first
            rate = second.get("sampling_rate", second.get("sample_rate", rate)) or rate
        else:
            prediction, rate = first, second
    elif hasattr(prediction, "audio"):
        rate = getattr(prediction, "sample_rate", rate)
        prediction = prediction.audio
    if hasattr(prediction, "detach"):
        prediction = prediction.detach().cpu().numpy()
    import numpy as np
    samples = np.asarray(prediction).squeeze()
    if samples.ndim != 1 or not 0 < samples.size <= 4_000_000 or not 8000 <= int(rate) <= 192000:
        raise ValueError("Invalid audio")
    if getattr(samples, "dtype", None) == "int16":
        pcm = samples.astype("<i2").tobytes()
    else:
        pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes()
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(int(rate))
        audio.writeframes(pcm)
    return output.getvalue()


def pokka_renderer(folder):
    # Only use an installed package with an explicit local loader. Never call
    # a default constructor that could select or fetch a different model.
    for package in ("pokka_tts", "pokka"):
        try:
            module = importlib.import_module(package)
            break
        except ModuleNotFoundError as exc:
            if exc.name != package:
                raise MissingRuntime("pokka") from None
    else:
        raise MissingRuntime("pokka")
    factory = next((getattr(module, name) for name in ("PokkaTTS", "Pokka", "TTS", "load_model")
                    if callable(getattr(module, name, None))), None)
    if not factory:
        raise ValueError
    loader = getattr(factory, "from_pretrained", factory)
    params = inspect.signature(loader).parameters
    options = {k: v for k, v in (("local_files_only", True), ("trust_remote_code", False),
                                  ("device", "cpu")) if k in params}
    if "backend" in params and "backend" not in options:
        options["backend"] = "cpu"
    if loader is not factory or factory is getattr(module, "load_model", None):
        voice = loader(str(folder), **options)
    else:
        key = next((k for k in ("model_dir", "model_path", "local_dir", "path", "path_or_repo") if k in params), None)
        if not key:
            raise ValueError
        source = folder
        if key in ("model_path", "path_or_repo") and not (folder / "config.json").exists():
            weights = [p for p in folder.iterdir() if p.suffix in {".onnx", ".gguf", ".safetensors"}]
            if len(weights) == 1:
                source = weights[0]
        voice = loader(**{key: str(source)}, **options)
    speak = next((getattr(voice, name) for name in ("synthesize", "generate", "tts")
                  if callable(getattr(voice, name, None))), voice)
    params = inspect.signature(speak).parameters
    rate = getattr(voice, "sample_rate", getattr(voice, "sampling_rate", getattr(voice, "SAMPLE_RATE", None)))
    # The bundled Mini runtime uses Pokka's language codes (zh covers zh-CN/zh-TW).
    aliases = {"zh-CN": "zh", "zh-TW": "zh"}

    def render(text, language):
        kwargs = {}
        if "language" in params:
            kwargs["language"] = language
        elif "lang" in params:
            kwargs["lang"] = aliases.get(language, language)
        result = speak(text, **kwargs)
        return wave_bytes(result, rate)
    return render


def renderer(folder):
    for model in sorted(folder.rglob("*.onnx")):
        if Path(str(model) + ".json").is_file():
            try:
                from piper import PiperVoice
            except ImportError:
                raise MissingRuntime("piper") from None
            voice = PiperVoice.load(str(model))

            def render(text, language):
                output = io.BytesIO()
                with wave.open(output, "wb") as audio:
                    voice.synthesize_wav(text, audio)
                return output.getvalue()
            return render

    bundle = next((f.parent for f in sorted(folder.rglob("config.json"))
                   if any(f.parent.glob("*.safetensors"))), None)
    marker = folder / ".installed"
    native = marker.is_file() and json.loads(marker.read_text("utf8")).get("repo") == "bgub/pokka"
    if native:
        # Published repositories keep Mini weights in "mini/" or "pokka-mini-q8/".
        mini = next((f for f in sorted(folder.iterdir()) if f.is_dir() and
                     (f.name.lower().replace("-", "").replace("_", "").replace(".", "") in ("mini", "pokkamini")
                      or re.fullmatch(r"pokka[-_.]?mini[-_.]?(?:q8|int8|web)", f.name, re.I))), folder)
        try:
            return pokka_renderer(mini)
        except (ImportError, MissingRuntime):
            if not bundle:
                raise MissingRuntime("pokka") from None
        except (TypeError, ValueError):
            if not bundle:
                raise

    if bundle is None:
        raise ValueError("Unsupported voice bundle")
    try:
        from transformers import pipeline
        tts = pipeline("text-to-speech", model=str(bundle), device=-1,
                       trust_remote_code=False, model_kwargs={"use_safetensors": True})
    except ImportError:
        raise MissingRuntime("pokka" if native else "transformers") from None
    except (ValueError, RuntimeError):
        if native:
            raise MissingRuntime("pokka") from None
        raise
    return lambda text, language: wave_bytes(tts(text))


def offline(event, args):
    # A local voice package must not use a network fallback for a missing file.
    if event in {"socket.connect", "socket.getaddrinfo", "socket.sendto"}:
        raise PermissionError("Offline narration")


def main():
    sys.addaudithook(offline)
    protocol = sys.stdout
    try:
        with redirect_stdout(sys.stderr):
            render = renderer(Path(sys.argv[1]))
            for line in sys.stdin:
                cue = json.loads(line)
                audio = render(cue["text"], cue["language"])
                if len(audio) > 8 * 1024 * 1024:
                    raise ValueError
                print(base64.b64encode(audio).decode("ascii"), file=protocol, flush=True)
    except MissingRuntime as exc:
        print("!runtime:" + str(exc), file=protocol, flush=True)
    except Exception:
        print("!runtime:format", file=protocol, flush=True)


if __name__ == "__main__":
    main()
