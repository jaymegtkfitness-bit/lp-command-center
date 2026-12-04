# Bakes the hero: horizontal left-to-right blur + charcoal scrim, written 4:4:4
# so the browser never has to blur or dither at paint time (that was the grain).
# SOURCE IS ALWAYS THE UNTOUCHED BACKUP, never the shipped file, or the ramp bakes twice.
import numpy as np
from PIL import Image, ImageFilter
SRC='/Users/jaymeolson/Legacy-Performance-App/site/backups/hero-source-restored-2026-12-04.jpg'
OUT='/Users/jaymeolson/Legacy-Performance-App/dashboard/img/'
INK=17.0
def smoothstep(x,a,b):
    t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def bake(name, box, size, blur_solid, blur_clear, dark_solid, dark_clear, right_scrim, radius):
    im=Image.open(SRC).convert('RGB')
    if box:  im=im.crop(box)
    if size: im=im.resize(size, Image.LANCZOS)
    w,h=im.size
    sharp=np.asarray(im,dtype='float32')
    blur =np.asarray(im.filter(ImageFilter.GaussianBlur(radius)),dtype='float32')
    x=(np.arange(w,dtype='float32')/(w-1))[None,:,None]
    t=1.0-smoothstep(x,blur_solid,blur_clear)
    out=blur*t+sharp*(1.0-t)
    d=right_scrim+(1.0-right_scrim)*(1.0-smoothstep(x,dark_solid,dark_clear))
    out=out*(1.0-d)+INK*d
    rng=np.random.default_rng(7)
    active=((d>right_scrim+0.004)&(d<0.996)).astype('float32')
    out=out+(rng.random(out.shape,dtype='float32')-rng.random(out.shape,dtype='float32'))*0.5*active
    Image.fromarray(np.clip(out,0,255).astype('uint8')).save(
        OUT+name, quality=95, subsampling=0, optimize=True, progressive=True)
    print('  wrote', name, (w,h))
# desktop: 1920x1080 native, no resample
bake('hero-kitchen.jpg',   None,               None,         .30,.68, .26,.74, .30, 26)
# mobile: 0.603 aspect to match 1130x1874, crop CENTRED ON THE MAN (Dec 4: Jayme wants him
# centred on phones, right-anchored on web). The left blur/dark ramp is eased so it stops
# shoving his lit side right; right_scrim carries the headline contrast instead.
bake('hero-kitchen-m.jpg', (1110,0,1761,1080), (1130,1874),  .04,.42, .00,.46, .42, 22)
