"""One session for every program outside this package that draws layers. Models go to Blender and looks go to Chrome.
Neither starts before the first picture that is not cached, so 2D work needs neither."""
from . import blender,browser,looks
from .core import Look,Model

class Session:
    """Call it with the pose of a model or a look to get a transparent image."""
    def __init__(self,draft=False):
        self.parts={'model':blender.Session(draft),'look':browser.Session(draft)}

    def __enter__(self): return self
    def __exit__(self,*_): self.close()

    @property
    def rendered(self): return sum(part.rendered for part in self.parts.values())

    def key(self,pose,size): return self.parts[pose['kind']].key(pose,size)
    def __call__(self,pose,size): return self.parts[pose['kind']](pose,size)

    def close(self):
        for part in self.parts.values(): part.close()

def layers(doc,start=0,end=None):
    end=doc.frames if end is None else end
    return [layer for shot,first,last in doc.spans() if first<end and last>start for layer in shot.layers]

def solid(doc,start=0,end=None):
    """Whether a range contains 3D models, and so needs Blender."""
    return any(isinstance(layer,Model) for layer in layers(doc,start,end))

def backend(doc,start=0,end=None):
    """Identify the programs a range needs, and the looks in it, so that a job is not reused after one was edited.
    Says what to install when a program is missing, before a render starts."""
    found=layers(doc,start,end)
    scenes=sorted({layer.look for layer in found if isinstance(layer,Look)})
    return [blender.backend() if any(isinstance(layer,Model) for layer in found) else None,
            [browser.version(),*map(looks.stamp,scenes)] if scenes else None]
