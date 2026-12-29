"""Read one local media file. Emit progress and a final JSON result on stdout."""
import json
import sys
from pathlib import Path
from statistics import median

import av

MODELS = Path(".cache/models")


def progress(seconds, duration):
    percent = min(99, int(100 * seconds / duration))
    if percent > progress.last:
        print(percent, flush=True)
        progress.last = percent


progress.last = 0


def transcribe(source, duration):
    import numpy as np
    from faster_whisper import WhisperModel

    resample = av.AudioResampler(format="flt", layout="mono", rate=16000)
    audio = np.zeros(round(duration * 16000), dtype=np.float32)
    origin = (source.start_time or 0) / av.time_base
    cursor = 0
    for frame in source.decode(audio=0):
        for chunk in resample.resample(frame):
            start = round((chunk.time - origin) * 16000) if chunk.time is not None else cursor
            cursor = start + chunk.samples
            if cursor > 0 and start < len(audio):
                target = audio[max(0, start):cursor]
                offset = max(0, -start)
                target[:] = chunk.to_ndarray().ravel()[offset:offset + len(target)]

    model = WhisperModel(str(MODELS / "whisper-small"), device="cpu",
                         compute_type="int8", cpu_threads=4, local_files_only=True)
    segments, _ = model.transcribe(
        audio, word_timestamps=True, beam_size=3, vad_filter=True,
        condition_on_previous_text=False,
    )
    words = []
    for segment in segments:
        for word in segment.words or []:
            text = word.word.strip()
            start = max(0, word.start)
            end = min(duration, word.end)
            if text and start < end:
                words.append(dict(text=text, start=start, end=end))
        progress(segment.end, duration)
    return words


def subject_bounds(samples):
    # Use the group when mouth movement is inconclusive or tracks cross.
    group = [(min(f[0] for f in row), max(f[1] for f in row)) for row in samples]
    if not samples or len(samples[0]) < 2 or len(samples) < 4 or any(
            len(row) != len(samples[0]) for row in samples):
        return group
    scores = []
    for track in zip(*samples):
        if max(f[0] for f in track) - min(f[0] for f in track) > .12:
            return group
        changes = []
        for a, b in zip(track, track[1:]):
            delta = abs(a[2] - b[2])
            # Subtract simultaneous motion around the nose and cheeks.
            changes.append(float(delta[14:22, 6:18].mean() - delta[5:12, :].mean()))
        scores.append(median(changes))
    winner = max(range(len(scores)), key=scores.__getitem__)
    if scores[winner] < max(4, sorted(scores)[-2] * 1.5):
        return group
    return [(row[winner][0], row[winner][1]) for row in samples]


def detect_scenes(source, duration):
    import cv2
    import numpy as np

    cv2.setNumThreads(2)
    detector = cv2.FaceDetectorYN.create(str(MODELS / "yunet.onnx"), "", (320, 320), 0.75)
    shots = []
    previous = None
    last_sample = -1
    for frame in source.decode(video=0):
        if frame.time is None:
            continue
        if previous is None:
            origin = frame.time
        time = frame.time - origin
        # Detect cuts at frame rate and sample mouths more often in group shots.
        thumb = frame.reformat(width=64, height=36, format="gray").to_ndarray()
        if previous is None or cv2.absdiff(thumb, previous).mean() > 23:
            shots.append({"start": round(time, 5), "faces": []})
            last_sample = -1
        previous = thumb
        rows = shots[-1]["faces"]
        if time - last_sample < (0.14 if rows and len(rows[-1]) > 1 else 0.32):
            continue
        last_sample = time
        progress(time, duration)
        scale = 480 / max(frame.width, frame.height)
        image = frame.reformat(width=max(1, round(frame.width * scale)),
                               height=max(1, round(frame.height * scale)),
                               format="bgr24").to_ndarray()
        image = np.ascontiguousarray(np.rot90(image, frame.rotation // 90))
        height, width = image.shape[:2]
        detector.setInputSize((width, height))
        _, faces = detector.detect(image)
        if faces is None:
            continue
        # Ignore small background faces. Keep comparable subjects together.
        prominent = [f for f in faces if f[2] >= max(faces[:, 2]) * 0.65]
        row = []
        for f in sorted(prominent, key=lambda f: f[0]):
            x, y, w, h = map(int, f[:4])
            face = image[max(0,y):max(0,y+h), max(0,x):max(0,x+w)]
            if not face.size:
                continue
            patch = cv2.cvtColor(cv2.resize(face, (24, 24)), cv2.COLOR_BGR2GRAY).astype(np.float32)
            row.append((max(0, x/width), min(1, (x+w)/width), patch))
        if row:
            if len(row) > 1 and time - shots[-1]["start"] >= 2:
                shots.append({"start": round(time, 5), "faces": []})
            shots[-1]["faces"].append(row)

    result = []
    for shot in shots:
        faces = subject_bounds(shot["faces"])
        center = median((l + r) / 2 for l, r in faces) if faces else None
        span = max((max(center - l, r - center) * 2 for l, r in faces), default=0)
        result.append(dict(start=shot["start"], center=center, span=span))
    return result


if __name__ == "__main__":
    action, path, length = sys.argv[1:]
    with av.open(path, options={"protocol_whitelist": "file,pipe",
                                "format_whitelist": "mov,matroska,webm,avi,mpegts"}) as media:
        analyze = {"faces": detect_scenes, "speech": transcribe}[action]
        print(json.dumps(analyze(media, float(length)), allow_nan=False))
