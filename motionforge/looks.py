"""Ready-made animated scenes in many styles. Each folder in web/looks holds one: look.json says what can be changed in it,
and scene.html draws it. A new folder is a new look. Nothing else has to know about it."""
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re

ROOT=Path(__file__).with_name('web')
FOLDER=ROOT/'looks'

def every():
    """All looks, also the retired ones. Those can still be drawn, so that older projects open and look the same."""
    return sorted(path.parent.name for path in FOLDER.glob('*/look.json'))

def names():
    """The looks to choose from."""
    return [name for name in every() if not look(name).get('retired')]

@lru_cache(maxsize=None)
def look(name):
    if name not in every(): raise ValueError(f'No look {name}. There are {", ".join(names())}')
    return json.loads((FOLDER/name/'look.json').read_text(encoding='utf-8'))

def defaults(name):
    return {key:rule['default'] for key,rule in look(name)['props'].items()}

def fill(name,props):
    """Everything a scene gets: its own values, with the changes of a layer on top."""
    return {**defaults(name),**props}

def duration(name,props):
    """Seconds until a scene has shown everything. Some follow their own content, such as one beat for every word."""
    book,values=look(name),fill(name,props)
    if 'seconds' in book['props']: return values['seconds']
    if 'pace' in book: return round(values[book['pace'][0]]*len(values[book['pace'][1]]),4)
    return book['duration']

def limit(name,props):
    """The last second that can be drawn. An endless scene keeps moving gently after it has shown everything."""
    return 60 if look(name).get('endless') else duration(name,props)

def catalog(name=None):
    """What a person or an agent needs to choose a look, or with a name to change one."""
    if name is None: return [{'look':item,**{key:look(item)[key] for key in ('title','space','about')},'seconds':duration(item,{})} for item in names()]
    book=look(name)
    return {'look':name,**{key:book[key] for key in ('title','space','about','props','source')},'seconds':duration(name,{}),'endless':book.get('endless',False),**({'pace':book['pace']} if 'pace' in book else {}),**({'retired':True} if book.get('retired') else {})}

def check(name,props):
    """Explain the first value that does not fit. Unknown names are refused, so a typing mistake cannot pass unseen."""
    rules=look(name)['props']
    for key,value in props.items():
        if key not in rules: raise ValueError(f'{name} has no {key}. It takes {", ".join(rules)}')
        problem=fault(rules[key],value)
        if problem: raise ValueError(f'{name}: {key} {problem}')
    full=fill(name,props)
    if name=='paper_map' and full['highlight'] and not any(full['highlight'] in line for line in full['title']):
        raise ValueError(f'paper_map: highlight has to be a piece of the title, spelled the same way. {full["highlight"]!r} is not in it')

def number(value):
    return isinstance(value,(int,float)) and not isinstance(value,bool)

def words(rule,value,most):
    if not isinstance(value,str): return 'must be text'
    if len(value)>most: return f'takes up to {most} characters, not {len(value)}'
    if len(value)<rule.get('min',0) and rule['type']=='text': return 'must not be empty'
    if rule.get('pattern') and not re.fullmatch(rule['pattern'],value): return 'takes only Latin letters, digits, spaces, dots and dashes'

def fault(rule,value):
    kind=rule['type']
    if kind=='text': return words(rule,value,rule['max'])
    if kind=='color': return None if isinstance(value,str) and re.fullmatch('#[0-9a-fA-F]{6}',value) else 'is a color such as #D8C49A'
    if kind=='flag': return None if isinstance(value,bool) else 'is true or false'
    if kind=='choice': return None if value in rule['options'] else f'is one of {", ".join(rule["options"])}'
    if kind=='number':
        if not number(value) or not rule['min']<=value<=rule['max']: return f'must be a number from {rule["min"]:g} to {rule["max"]:g}'
        return 'must be a whole number' if rule.get('whole') and value!=int(value) else None
    if not isinstance(value,list) or not rule['min']<=len(value)<=rule['max']:
        return f'is a list of {rule["min"]}' + (f' to {rule["max"]}' if rule['max']!=rule['min'] else '')
    if kind=='lines': return next(filter(None,(words(rule,line,rule['length']) for line in value)),None)
    if kind=='choices': return next((f'has no {item}. It takes {", ".join(rule["options"])}' for item in value if item not in rule['options']),None)
    if not all(number(item) and item>=rule['low'] for item in value): return f'takes numbers of at least {rule["low"]:g}'
    return None if max(value)>0 else 'needs at least one number above 0'

@lru_cache(maxsize=None)
def stamp(name):
    """Editing a scene or anything that scenes share retires the frames drawn with it."""
    look(name)
    files=[*sorted((FOLDER/name).rglob('*')),*sorted(path for path in ROOT.rglob('*') if FOLDER not in path.parents and path!=FOLDER)]
    whole=hashlib.sha256()
    for path in files:
        if path.is_file() and not path.name.startswith('.') and path.suffix not in ('.jpg','.md','.txt'):
            whole.update(f'{path.relative_to(ROOT)} {path.stat().st_size} '.encode()+path.read_bytes())
    return whole.hexdigest()
