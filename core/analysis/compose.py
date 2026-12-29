"""Composite on the cut's existing 24 fps clock, keeping audio in the original mux."""
import json
import sys
from contextlib import ExitStack
from functools import lru_cache

import av
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageColor

cv2.setNumThreads(2)



class Presenter:
    def __init__(self):
        from ai_edge_litert.interpreter import Interpreter
        self.model = Interpreter(model_path='.cache/models/selfie.tflite', num_threads=2)
        self.model.allocate_tensors()
        self.input = self.model.get_input_details()[0]['index']
        self.output = self.model.get_output_details()[0]['index']
        self.previous = None

    def mask(self, rgb):
        small = cv2.resize(rgb, (256, 256), interpolation=cv2.INTER_AREA)
        self.model.set_tensor(self.input, small[None].astype('float32')/255)
        self.model.invoke()
        alpha = self.model.get_tensor(self.output)[0, :, :, 0]
        if self.previous is not None:
            # Smooth only stable pixels. A moving hand or new shot needs an immediate edge.
            stable = np.abs(self.previous-alpha) < .23
            alpha[stable] = .52*alpha[stable] + .48*self.previous[stable]
        self.previous = alpha
        if (alpha > .68).mean() < .015 or (alpha > .5).mean() > .97:
            return None
        return cv2.GaussianBlur(np.clip((alpha-.25)*2, 0, 1), (5, 5), .85)


def background(shot, w, h):
    base = np.array(shot['base'], dtype=np.float32)
    color = np.array(shot['accent'], dtype=np.float32)
    y, x = np.mgrid[0:h, 0:w].astype('float32')
    layout = shot['layout']
    if layout in ('paper', 'contact'):
        color = np.maximum(base, 245)
    elif layout == 'stage':
        color = base + 20
    else:
        color = color * 1.65
        base *= .22
    distance = ((x/w-.48)*1.6)**2 + ((y/h-(.23 if layout == 'poster' else .5))*2)**2
    glow = np.exp(-distance*2.9)[:, :, None]
    return np.clip(base + (color-base)*glow, 0, 255).astype('uint8')


def thumbnails(path):
    # A small contact sheet of the actual cut, with no reference pixels.
    with av.open(path) as source:
        stream = source.streams.video[0]
        for i in range(9):
            tick = int((stream.duration or 0)*(i+.5)/9)
            source.seek(tick, stream=stream)
            for frame in source.decode(stream):
                if frame.pts >= tick:
                    yield frame.reformat(width=288, height=384, format='rgb24').to_ndarray()
                    break


def montage(canvas, rgb, layout, phase, frames):
    h, w = canvas.shape[:2]
    if layout == 'contact':
        a, b = max(1, int(w*.275)), max(1, int(h*.177))

        for i in range(9):
            x, y = int(w*.08) + i%3*(a+2), int(h*.21) + i//3*(b+2)
            thumb = cv2.resize(rgb if i == 4 or not frames else frames[i%len(frames)], (a, b))
            canvas[y:y+b, x:x+a] = cv2.convertScaleAbs(thumb, alpha=.44+.35*(i%4)/3)
    else:
        a, b = max(1, w//4), max(1, h//10)

        for i in range(7):
            tile = cv2.resize(rgb if i == 3 or not frames else frames[i%len(frames)], (a, b))
            tint = (110, 43, 169) if i < 3 else (64, 160, 87)
            tinted = cv2.addWeighted(tile, .27, np.full_like(tile, tint), .48, 0)
            y = round(h*.11) + i*(b+3)
            for x in range(int(a*(phase-1)), w, a+3):
                canvas[y:y+b, max(0, x):x+a] = tinted[:, max(0, -x):min(a, w-x)]
        canvas[:] = cv2.warpAffine(canvas, cv2.getRotationMatrix2D((w/2, h/2), -9, 1.22),
                                  (w, h), borderMode=cv2.BORDER_REFLECT)


@lru_cache(maxsize=100)
def font(name, size):
    for path in [name, 'ariblk.ttf', 'arialbd.ttf', 'DejaVuSans-Bold.ttf']:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def write_line(canvas, text, y, scale, color, elapsed, settings, shadow):
    if not text:
        return
    h, w = canvas.shape[:2]
    zone = settings['zone']
    x = (1+zone['left']-zone['right'])/2
    family = settings.get('brand', {}).get('font')
    name = {'Arial': 'arialbd.ttf', 'Verdana': 'verdanab.ttf',
            'SF Pro Display': 'SF-Pro-Display-Bold.otf'}.get(family, 'ariblk.ttf')
    entry = 1-max(0, 1-elapsed/.16)**3
    maximum = w*(1-zone['left']-zone['right'])
    size = min(h*scale, maximum*100/max(1, font(name, 100).getlength(text)))
    face = font(name, max(1, round(size*(.84+.16*entry))))
    stroke = max(1, int(size*.035)) if shadow else 0
    l, t, r, b = face.getbbox(text, stroke_width=stroke)
    image = Image.new('RGBA', (r-l, b-t))
    ImageDraw.Draw(image).text((-l, -t), text, font=face, fill=color, stroke_width=stroke,
                               stroke_fill=(250, 250, 250, 220) if sum(color)<300 else (0, 0, 0, 178))
    left = max(0, round(w*x-image.width/2))
    top = max(0, round(max(zone['top']*h, min((1-zone['bottom'])*h-image.height,
                                              h*(y+.025*(1-entry))-image.height/2))))
    patch = canvas[top:top+image.height, left:left+image.width]
    rgba = np.asarray(image)[:patch.shape[0], :patch.shape[1]]
    alpha = rgba[:, :, 3:4].astype('float32')/255
    patch[:] = patch*(1-alpha) + rgba[:, :, :3]*alpha


def compose(rgb, plate, shot, cue, time, phase, settings, presenter, envelope):
    h, w = rgb.shape[:2]
    layout = shot['layout']
    elapsed = time-cue['start'] if cue else 0
    text = cue['text'] if cue else ''
    color = (255, 255, 251)
    if settings.get('brand'):
        color = ImageColor.getrgb(settings['brand']['color'])
    elif layout == 'paper':
        color = (14, 15, 17)
    move = shot['motion']*phase if settings['motion'] else 0
    if layout in ('strips', 'contact'):
        canvas = plate.copy()
        montage(canvas, rgb, layout, move, settings['frames'])
        lines = text.split(maxsplit=1)
        for i, line in enumerate(lines):
            write_line(canvas, line, .46+.105*(i-(len(lines)-1)/2), .135, color,
                       elapsed, settings, True)
        return canvas
    alpha = presenter.mask(rgb) if layout != 'footage' else None
    if alpha is None:
        if settings['motion'] and shot.get('pullBack'):
            move = shot['motion']*(1-phase)
        if move:
            rgb = cv2.warpAffine(rgb, cv2.getRotationMatrix2D((w/2, h/2), 0, 1+.105*move), (w, h))
        if settings.get('grade'):
            # A restrained local color cast preserves detail through palette changes.
            tint = np.array(shot['base'], dtype='float32')
            shift = np.clip((tint-tint.mean())*.19, -13, 13)
            rgb = cv2.add(rgb, tuple(shift.tolist()))
        if shot['ink'] == 0 and not settings.get('brand'):
            color = (16, 16, 18)
        write_line(rgb, text, shot['line'], min(.155, shot['typeSize']*1.4),
                   color, elapsed, settings, True)
        return rgb

    canvas = plate.copy()
    lines = text.split(maxsplit=1)
    upper = lines[0] if lines else ''
    lower = lines[1] if len(lines) > 1 else ''
    compact = layout in ('stage', 'paper', 'glow')
    size = (.54 if compact else 1) + .065*move
    a, b = max(1, round(w*size)), max(1, round(h*size))
    x, y = max(0, (w-a)//2), round(h*.196) if compact else round(h*.126)
    top = .212 if compact else .15
    if layout == 'poster':
        y = round(h*.198) - round(b*.025)
    if layout == 'poster' and lower and settings['zone']['bottom'] <= .25:
        write_line(canvas, upper, .144, .127, color, elapsed, settings, bool(settings.get("brand")))
        upper, lower, top = lower, '', .258
    if settings['zone']['bottom'] > .25 and not compact and lower:
        upper, lower = text, ''
    scale = max(.115, min(.157, shot['typeSize']*1.7))
    write_line(canvas, upper, top, scale, color, elapsed, settings, bool(settings.get("brand")))
    subject = cv2.resize(rgb, (a, b))
    if layout == 'silhouette':
        subject[:] = (6, 6, 8)
    mask = cv2.resize(alpha, (a, b))
    if compact:
        fade = max(1, b//8)
        mask[-fade:] *= np.linspace(1, 0, fade)[:, None]

    if not compact:
        edge = (a-w)//2
        subject = subject[:h-y, edge:edge+w]
        mask = mask[:h-y, edge:edge+w]
    area = canvas[y:y+b, x:x+a]
    area[:] = cv2.blendLinear(subject, area, mask, 1-mask)
    if layout == 'silhouette':
        start = round(time*48000)
        for i, amp in enumerate(envelope[start//240:start//240+96]):
            pos = round((.08+i*.0088)*w)
            length = int(h*(.001+amp*.047))
            cv2.line(canvas, (pos, h//2-length), (pos, h//2+length), (240, 232, 222), max(1, w//560))
    write_line(canvas, lower, .715 if compact else .789, scale, color,
               max(0, elapsed-.035), settings, layout not in ('paper', 'stage') or bool(settings.get('brand')))
    return canvas


def levels(path):
    with av.open(path) as source:
        buffer = np.empty(0, dtype='float32')
        for frame in source.decode(audio=0):
            samples = np.concatenate([buffer, np.abs(frame.to_ndarray()[0])])
            size = len(samples)//240*240
            yield from samples[:size].reshape(-1, 240).max(axis=1)
            buffer = samples[size:]


def render(settings):
    shots = settings['shots']
    cues = iter(settings['cues'])
    cue = next(cues, None)
    settings['frames'] = (list(thumbnails(settings['input']))
                          if any(s['layout'] in ('contact', 'strips') for s in shots) else [])
    envelope = []
    if any(s['layout'] == 'silhouette' for s in shots):
        envelope = list(levels(settings['input']))
    with ExitStack() as stack:
        source = stack.enter_context(av.open(settings['input']))
        dest = stack.enter_context(av.open(settings['output'], 'w'))
        stream = dest.add_stream('libx264', rate=24)
        video = source.streams.video[0]
        stream.codec_context.width, stream.codec_context.height = video.codec_context.width, video.codec_context.height
        stream.codec_context.pix_fmt = 'yuv420p'
        stream.codec_context.options = {'preset': 'veryfast', 'crf': settings['crf'], 'threads': '4'}
        presenter = None
        index, progress = -1, -1
        for i, frame in enumerate(source.decode(video)):
            time = i/24
            while cue and time >= cue['end']:
                cue = next(cues, None)
            while index+1 < len(shots) and time >= shots[index+1]['start']:
                index += 1
                shot = shots[index]
                plate = None
                if shot['layout'] != 'footage':
                    plate = background(shot, video.codec_context.width, video.codec_context.height)
                    if shot['layout'] not in ('strips', 'contact') and presenter is None:
                        presenter = Presenter()
                end = shots[index+1]['start'] if index+1 < len(shots) else settings['duration']
            phase = min(1, (time-shot['start'])/max(.05, end-shot['start']))
            output = compose(frame.to_ndarray(format='rgb24'), plate, shot,
                             cue if cue and cue['start'] <= time else None, time,
                             1-(1-phase)**2, settings, presenter, envelope)
            image = av.VideoFrame.from_ndarray(output, format='rgb24')
            image.pts = i
            for packet in stream.encode(image):
                dest.mux(packet)
            percent = min(99, int(100*i/max(1, video.frames)))
            if percent > progress:
                print(percent, flush=True)
                progress = percent
        for packet in stream.encode():
            dest.mux(packet)
    print('{}')


render(json.load(sys.stdin.buffer))
