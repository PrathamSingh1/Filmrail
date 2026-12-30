"""Measure visual structure only. Never pass reference frames to the renderer."""
import json
import sys

import av
import cv2
import numpy as np

cv2.setNumThreads(2)


def caption_candidate(rgb):
    """Find a compact text row with a consistent baseline, weight and outline."""
    h, w = rgb.shape[:2]
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    vivid = (rgb.max(axis=2) > 169) & (np.ptp(rgb, axis=2) > 95)
    best = None
    for light, mask in [(True, (gray > 198) | vivid), (False, gray < 46)]:
        count, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype('uint8'))
        letters = [(x, y, a, b, pixels, idx) for idx, (x, y, a, b, pixels) in enumerate(stats.tolist())
                   if idx and .016*h < b < .087*h and .1*b < a < 2.3*b and
                   .16 < pixels/(a*b) < .97 and y > .08*h and y+b < .92*h]
        for _, y, _, size, _, _ in letters[:60]:
            aligned = sorted(p for p in letters if abs(p[1]+p[3]-y-size)<.2*size
                             and .72*size <= p[3] <= 1.28*size)
            if len(aligned)<3:
                continue
            groups = [[]]
            for p in aligned:
                if groups[-1] and p[0]-groups[-1][-1][0]-groups[-1][-1][2] > size*1.4:
                    groups.append([])
                groups[-1].append(p)
            row = max(groups, key=len)
            x0, x1 = row[0][0], row[-1][0]+row[-1][2]
            if len(row)<3 or not .09*w < x1-x0 < .92*w:
                continue
            top, bottom = min(p[1] for p in row), max(p[1]+p[3] for p in row)
            region = np.s_[top-2:bottom+2, max(0,x0-2):x1+2]
            letters_mask = np.isin(labels[region], [p[5] for p in row])
            border = cv2.dilate(letters_mask.astype('uint8'), np.ones((3,3),'uint8')).astype(bool) & ~letters_mask
            surround = gray[region][border]
            if not surround.size:
                continue
            contrast = float(np.mean(surround < 112 if light else surround > 152))
            if contrast < .42:
                continue
            score = min(12,len(row))*contrast
            if best and score <= best['score']:
                continue
            fill = rgb[region][letters_mask]
            bright = fill[np.ptp(fill,axis=1)>95]
            tint = np.median(bright,axis=0).astype(int).tolist() if len(bright)>.14*len(fill) else None
            heights = [p[3] for p in row]
            best = dict(y=(top+bottom)/(2*h),x=(x0+x1)/(2*w),height=float(np.median(heights))/h,
                        width=(x1-x0)/w, light=light, score=score, accent=tint,
                        caps=bool(np.std(heights)/np.mean(heights)<.08))
    return best


def caption_style(samples, sampled):
    if not samples:
        return None
    # Vote once per sampled frame. Texture, eyes and logos shouldn't set the subtitle style.
    def neighbors(row):
        return [s for s in samples if abs(s['y']-row['y'])<.018
                and abs(s['height']-row['height']) < .009 and s['light']==row['light']]
    group = max((neighbors(r) for r in samples), key=len)
    if len(group)<max(3, sampled*.14):
        return None
    med = lambda key: float(np.median([s[key] for s in group]))
    if len(group)>5 and np.std([s['width'] for s in group])<.016:
        return None
    accents = [s['accent'] for s in group if s['accent']]
    accent = None
    if len(accents)>=max(2,.04*len(group)):
        accent = np.median(accents,axis=0).astype(int).tolist()
    return dict(line=round(med('y'),4), center=round(med('x'),4),
                height=round(med('height'),4), light=group[0]['light'],
                caps=bool(np.mean([s['caps'] for s in group])>.67),
                accent=accent, samples=len(group))


def type_band(gray):
    # Find rows of similarly sized high-contrast components, ignoring borders.
    h, w = gray.shape
    best = (0, .055, .67, 255)
    for light in (True, False):
        mask = gray > 207 if light else gray < 42
        stats = cv2.connectedComponentsWithStats(mask.astype('uint8'))[2][1:]
        letters = [(y + b/2, b, pixels) for x, y, a, b, pixels in stats.tolist()
                   if .024*h < b < .26*h and .09*b < a < 3*b and
                   .18 < pixels/(a*b) < .96 and y > .06*h and y+b < .94*h]
        for center, size, _ in letters[:100]:
            row = [p for p in letters if abs(p[0]-center) < size*.35 and .55*size < p[1] < 1.6*size]
            if len(row) >= 3:
                score = sum(p[2] for p in row)/(h*w)
                best = max(best, (score, size/h, center/h, 255 if light else 0))
    return best


def measure(rgb, mode, board):
    h, w = rgb.shape[:2]
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    score, size, y, ink = type_band(gray)
    rim = np.concatenate([rgb[:, :w//6], rgb[:, -w//6:]], axis=1)
    base = np.median(rim, axis=(0, 1))
    spread = np.ptp(rgb.astype('int16'), axis=2)
    colors = rgb[spread >= max(30, np.percentile(spread, 91))]
    accent = np.median(colors, axis=0) if colors.size else base
    edges = cv2.Canny(gray, 60, 145)
    detail = (edges > 0).mean()
    flat = (np.std(rim.astype('float32') - base, axis=2) < 10).mean()
    graphic = mode == 'graphic' or (mode == 'auto' and
              (board or (score > .009 and detail < .085 and flat > .68)))
    layout = 'footage'
    if graphic:
        light = base.mean() > 150
        # Distinguish busy montage panels from single-color poster layouts.
        if detail > .083 and np.std(rim) > 25 and (board or mode == 'graphic'):
            layout = 'contact' if light else 'strips'
        elif light:
            layout = 'paper'
        elif accent[0] > accent[1]*1.8 and accent[0] > accent[2]*1.65 and accent[0] > 65:
            layout = 'silhouette' if base.mean() < 43 else 'poster'
        elif accent[2] > accent[0]*1.3 and accent[2] > 40:
            layout = 'glow'
        else:
            layout = 'stage'
    return dict(layout=layout, base=base.astype(int).tolist(), accent=accent.astype(int).tolist(),
                typeSize=round(size, 3), line=round(y, 3), ink=ink,
                typography=bool(score > .006 or graphic), detail=round(float(detail), 3))


def read_frame(frame, small):
    if small:
        scale = min(1, 360/max(frame.width, frame.height))
        frame_rgb = frame.reformat(width=round(frame.width*scale), height=round(frame.height*scale),
                                   format='rgb24')
    else:
        frame_rgb = frame
    rgb = frame_rgb.to_ndarray(format='rgb24')
    return np.ascontiguousarray(np.rot90(rgb, round(frame.rotation/90)))


def read_board(source, board, mode):
    stream = source.streams.video[0]
    target = (stream.start_time or 0) + int(board['time']/stream.time_base)
    source.seek(target, stream=stream)
    selected = None
    for frame in source.decode(stream):
        if frame.pts is not None and frame.pts > target and selected is not None:
            break
        selected = frame
    if selected is None:
        raise ValueError("No frame at the chosen time")
    rgb = read_frame(selected, False)
    h, w = rgb.shape[:2]
    count = board['count']
    xs = [round(w*(board['x']+i*board['width']/count)) for i in range(count+1)]
    top, bottom = [round(h*v) for v in (board['y'], board['y']+board['height'])]
    shots = []
    for i in range(count):
        panel = rgb[top:bottom, xs[i]:xs[i+1]]
        if min(panel.shape[:2]) < 24:
            raise ValueError("Panel too small")
        shots.append(dict(start=i, motion=.6, **measure(panel, mode, True)))
    return shots


def zoom_delta(previous, sample):
    # Radial flow separates camera pushes from a simple pan.
    gray = [cv2.cvtColor(img, cv2.COLOR_RGB2GRAY) for img in (previous, sample)]
    flow = cv2.calcOpticalFlowFarneback(*gray, None, .5, 2, 11, 2, 5, 1.1, 0)
    y, x = np.mgrid[-24:24, -24:24]
    return float(np.median(flow[:, :, 0]*x + flow[:, :, 1]*y))


def read_sequence(source, duration, mode):
    stream = source.streams.video[0]
    stream.codec_context.thread_type = 'AUTO'
    stream.codec_context.thread_count = 3
    interval = max(.125, duration/2400)
    next_time = 0
    previous = None
    shots = []
    last_progress = -1
    samples = []
    sampled = 0
    sample_interval = max(.4, duration/320)
    for frame in source.decode(stream):
        time = max(0, float((frame.pts - (stream.start_time or 0))*stream.time_base))
        if time < next_time - .001:
            continue
        next_time = (int((time+.001)/interval)+1)*interval
        if time >= sampled*sample_interval:
            sampled += 1
            factor = min(1, 576/max(frame.width, frame.height))
            thumb = frame.reformat(width=max(1, round(frame.width*factor)), height=max(1, round(frame.height*factor)), format='rgb24').to_ndarray()
            candidate = caption_candidate(np.ascontiguousarray(np.rot90(thumb, round(frame.rotation/90))))
            if candidate:
                samples.append(candidate)
        rgb = read_frame(frame, True)
        sample = cv2.resize(rgb, (48, 48), interpolation=cv2.INTER_AREA)
        change = float(cv2.absdiff(previous, sample).mean()) if previous is not None else 0
        if not shots or (change > 34 and time-shots[-1]['start'] >= .38 and len(shots) < 240):
            shots.append(dict(start=round(time, 3) if shots else 0, motion=0, radial=0,
                              **measure(rgb, mode, False)))
        else:
            shot = shots[-1]
            if change > 2:
                shot['radial'] += zoom_delta(previous, sample)
            shot['motion'] = round(max(shot['motion'], min(1, change/28)), 3)
            if not shot['typography'] and time-shot['start'] < 3:
                candidate = measure(rgb, mode, False)
                if candidate['typography']:
                    shot.update(candidate)
        previous = sample
        progress = min(99, int(time*100/duration))
        if progress > last_progress:
            print(progress, flush=True)
            last_progress = progress
    captions = caption_style(samples, sampled)
    for shot in shots:
        if captions and mode != 'graphic':
            shot.update(caption=captions, typography=True, layout='footage', line=captions['line'],
                        typeSize=captions['height'], ink=255 if captions['light'] else 0)
        elif shot['layout']=='footage':
            shot.update(typography=False, typeSize=.032, line=.72, ink=255)
        shot['pullBack'] = shot.pop('radial') < -2
    return shots


if __name__ == '__main__':
    config = json.load(sys.stdin.buffer)
    with av.open(config['input'], options={'protocol_whitelist': 'file,pipe',
                                          'format_whitelist': 'mov,matroska,webm,avi,mpegts'}) as source:
        board = config.get('board')
        result = (read_board(source, board, config['mode']) if board else
                  read_sequence(source, config['duration'], config['mode']))
        print(json.dumps(result))
