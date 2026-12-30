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

renderer = runpy.run_path("scripts/recap_voice.py")["renderer"]


class OfflineAdapterTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(dir=".")
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)

    def test_unsupported_bundle(self):
        (self.folder / "placeholder.onnx").touch()
        with self.assertRaises(ValueError):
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
