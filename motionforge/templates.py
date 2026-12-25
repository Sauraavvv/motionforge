"""Start a project from a scene in examples, or from a ready-made style."""
import json
from math import ceil
from pydantic import TypeAdapter
from . import looks
from .core import EXAMPLES,Document,Scene,save
from .edit import Operations,migrate,patch

FOLDER=EXAMPLES

def names():
    return sorted(path.stem for path in FOLDER.glob('*.json') if not path.name.endswith('.schema.json'))

def scene(name,fps=24):
    """Save a template as a scene. The name of a look makes a shot of just that look, long enough to show all of it."""
    if name in looks.names():
        frames=min(360,ceil((looks.duration(name,{})+.8*looks.look(name).get('endless',False))*fps))
        return save(Scene.model_validate({'version':1,'fps':fps,'frames':frames,'layers':[{'id':'look','kind':'look','look':name}]}))
    if name not in names():
        raise ValueError(f'No template or look {name}')
    return save(Document.validate_json((FOLDER/f'{name}.json').read_bytes()))

def upright(name):
    """Operations that arrange a template's layers for portrait, where simply showing the middle would crop it."""
    path=FOLDER/'portrait'/f'{name}.json'
    return json.loads(path.read_bytes()) if path.is_file() else []

def create(name,project,shape='landscape'):
    rev=migrate(scene(name),project)
    if shape=='landscape': return rev
    return patch(rev,TypeAdapter(Operations).validate_python([{'op':'set_output','shape':shape},*upright(name)]))['revision']
