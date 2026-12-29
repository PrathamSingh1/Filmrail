"""One-time installation. Editing uses only local files."""
import hashlib
import os
import subprocess
import sys
import urllib.request
import venv
from pathlib import Path

root = Path(".cache/vision")
python = root / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
if not python.exists():
    venv.create(root, with_pip=True)
subprocess.check_call([str(python), "-m", "pip", "install", "--only-binary=:all:",
                       "faster-whisper==1.2.1", "opencv-python-headless==5.1.0.95",
                       "av==19.1.0"])


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download(name, url, expected):
    path = Path(".cache/models") / name
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and checksum(path) == expected:
        return
    print("Downloading", name, flush=True)
    temp = path.with_suffix(".part")
    try:
        urllib.request.urlretrieve(url, temp)
        if checksum(temp) != expected:
            raise ValueError("Unexpected checksum for " + name)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


download("yunet.onnx",
         "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/"
         "face_detection_yunet/face_detection_yunet_2023mar.onnx",
         "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4")
base = ("https://huggingface.co/Systran/faster-whisper-small/resolve/"
        "536b0662742c02347bc0e980a01041f333bce120/")
for filename, digest in {
    "config.json": "b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828",
    "tokenizer.json": "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab",
    "vocabulary.txt": "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913",
    "model.bin": "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671",
}.items():
    download("whisper-small/" + filename, base + filename, digest)
style = Path(".cache/style-env")
worker = style / python.relative_to(root)
if not worker.exists():
    venv.create(style, with_pip=True)
subprocess.check_call([str(worker), "-m", "pip", "install", "--only-binary=:all:",
                       "ai-edge-litert==2.5.0", "pillow==13.0.0", "av==19.1.0",
                       "opencv-contrib-python==5.1.0.95"])
download("selfie.tflite",
         "https://storage.googleapis.com/mediapipe-models/image_segmenter/"
         "selfie_segmenter/float16/1/selfie_segmenter.tflite",
         "191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b")
print("Offline speech, framing and reference effects ready.")
