"""Exercise the offline adapter with synthetic weights and in-memory PCM only."""
import io
from pathlib import Path
import runpy
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
import wave

adapter = runpy.run_path("scripts/recap_voice.py")
renderer = adapter["renderer"]


class OfflineAdapterTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(dir=".")
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)

    def test_unsupported_bundle(self):
        (self.folder / "placeholder.onnx").touch()
        with self.assertRaises(ValueError):
            renderer(self.folder)

    def test_pokka_native_offline(self):
        (self.folder / ".installed").write_text('{"repo":"bgub/pokka"}')
        mini = self.folder / "mini"
        mini.mkdir()
        (mini / "virtual.onnx").touch()
        calls = []

        def synthesize(text, language):
            calls.append((text, language))
            output = io.BytesIO()
            with wave.open(output, "wb") as wav:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(24000)
                wav.writeframes(bytes(480))
            return output.getvalue()

        class Model:
            @classmethod
            def from_pretrained(cls, path, local_files_only=False, trust_remote_code=True):
                calls.append((path, local_files_only, trust_remote_code))
                return types.SimpleNamespace(synthesize=synthesize)

        with patch.dict(sys.modules, pokka_tts=types.SimpleNamespace(PokkaTTS=Model)):
            speak = renderer(self.folder)
            audio = speak("Virtual caption", "en")
            speak("虛擬旁白", "zh-TW")
        self.assertEqual(calls, [(str(mini), True, False), ("Virtual caption", "en"), ("虛擬旁白", "zh-TW")])
        with wave.open(io.BytesIO(audio), "rb") as wav:
            self.assertEqual((wav.getnframes(), wav.getframerate()), (240, 24000))

    def test_pokka_q8_bundle_tuple_output_and_language_codes(self):
        (self.folder / ".installed").write_text('{"repo":"bgub/pokka"}')
        bundle = self.folder / "pokka-mini-q8"
        bundle.mkdir()
        (bundle / "config.json").write_text("{}")
        (bundle / "model.safetensors").touch()
        calls = []

        class Samples:
            ndim, size, dtype = 1, 100, "float32"

            def squeeze(self):
                return self

            def __mul__(self, factor):
                return self

            def astype(self, dtype):
                return self

            def tobytes(self):
                return bytes(200)

        class Model:
            SAMPLE_RATE = 24000

            @classmethod
            def from_pretrained(cls, path, backend="auto"):
                calls.append((path, backend))
                return cls()

            def generate(self, text, lang="en"):
                calls.append((text, lang))
                return Samples(), {"seconds": 0.01, "sampling_rate": 24000}

        numpy = types.SimpleNamespace(asarray=lambda _: Samples(), clip=lambda a, *_: a)
        module = types.SimpleNamespace(PokkaTTS=Model)
        with patch.dict(sys.modules, pokka=module, numpy=numpy):
            speak = renderer(self.folder)
            audio_en = speak("Virtual caption", "en")
            audio_zh = speak("虛擬旁白", "zh-TW")
        self.assertEqual(calls, [(str(bundle), "cpu"), ("Virtual caption", "en"), ("虛擬旁白", "zh")])
        with wave.open(io.BytesIO(audio_zh), "rb") as wav:
            self.assertEqual((wav.getnframes(), wav.getframerate()), (100, 24000))
        self.assertEqual(audio_en, audio_zh)

    def test_missing_native_runtime(self):
        (self.folder / ".installed").write_text('{"repo":"bgub/pokka"}')
        with patch.dict(sys.modules, pokka_tts=None, pokka=None):
            with self.assertRaisesRegex(adapter["MissingRuntime"], "pokka"):
                renderer(self.folder)

    def test_piper_pcm(self):
        model = self.folder / "voice.onnx"
        model.touch()
        (self.folder / "voice.onnx.json").write_text("{}")

        def synthesize(text, output):
            self.assertEqual(text, "Virtual caption")
            output.setnchannels(1)
            output.setsampwidth(2)
            output.setframerate(16000)
            output.writeframes(bytes(320))

        def load(filename):
            self.assertEqual(Path(filename), model)
            return types.SimpleNamespace(synthesize_wav=synthesize)

        module = types.SimpleNamespace(PiperVoice=types.SimpleNamespace(load=load))
        with patch.dict(sys.modules, piper=module):
            audio = renderer(self.folder)("Virtual caption", "en")
        with wave.open(io.BytesIO(audio), "rb") as wav:
            self.assertEqual((wav.getnframes(), wav.getframerate()), (160, 16000))

    def test_builtin_transformers_only(self):
        (self.folder / "config.json").write_text("{}")
        (self.folder / "mock.safetensors").touch()

        def pipeline(task, **options):
            self.assertEqual(task, "text-to-speech")
            self.assertFalse(options["trust_remote_code"])
            self.assertTrue(options["model_kwargs"]["use_safetensors"])
            return lambda caption: {"audio": "fixture", "sampling_rate": 22050}

        class Samples:
            ndim, size = 1, 100

            def squeeze(self):
                return self

            def __mul__(self, factor):
                return self

            def astype(self, dtype):
                return self

            def tobytes(self):
                return bytes(200)

        numpy = types.SimpleNamespace(asarray=lambda _: Samples(), clip=lambda a, *_: a)
        with patch.dict(sys.modules, numpy=numpy, transformers=types.SimpleNamespace(pipeline=pipeline)):
            audio = renderer(self.folder)("虛擬旁白", "zh-TW")
        with wave.open(io.BytesIO(audio), "rb") as wav:
            self.assertEqual((wav.getnframes(), wav.getframerate()), (100, 22050))


if __name__ == "__main__":
    unittest.main()
