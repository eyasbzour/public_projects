"""Packs render.mjs's frames: `loop` into a looping WebP plus its last frame for people who turn
motion off, `phone` rounds a screenshot's corners. Both get see-through corners, for GitHub's dark theme."""
import sys
from glob import glob
from PIL import Image, ImageChops, ImageDraw


def rounded(im, radius, line=None):
    big = Image.new('L', (im.width * 2, im.height * 2))
    ImageDraw.Draw(big).rounded_rectangle((0, 0, big.width - 1, big.height - 1), radius * 2, fill=255)
    im = im.convert('RGB')
    if line:
        ImageDraw.Draw(im).rounded_rectangle((0, 0, im.width - 1, im.height - 1), radius, outline=line, width=3)
    im.putalpha(big.resize(im.size, Image.LANCZOS))
    return im


def loop(folder, out, step, hold, radius, still=None, still_hold=0):
    """Holds the last frame for `hold` ms, and frame number `still` (default: the last) for `still_hold`."""
    images, times = [], []
    for i, f in enumerate(sorted(glob(folder + '/*.png'))):
        im = rounded(Image.open(f), int(radius))
        same = images and ImageChops.difference(im.convert('RGB'), images[-1].convert('RGB')).getbbox() is None
        if same:
            times[-1] += int(step)
        else:
            images.append(im)
            times.append(int(step))
        if still and i == int(float(still)):
            poster, times[-1] = im, times[-1] + int(still_hold)
    times[-1] += int(hold)
    images[0].save(out + '.webp', save_all=True, append_images=images[1:], duration=times, loop=0, quality=82, method=4)
    (poster if still else images[-1]).save(out + '-still.webp', quality=88, method=6)
    print(out, len(images), 'frames')


def phone(path):
    rounded(Image.open(path), 52, '#c9d2cb').save(path, optimize=True)


{'loop': loop, 'phone': phone}[sys.argv[1]](*sys.argv[2:])
