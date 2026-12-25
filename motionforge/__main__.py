import argparse
import json
from pathlib import Path
import re
import sys
from pydantic import TypeAdapter
from . import assets, engines, jobs, looks, quality, score, templates
from .core import Document, Project, Scene, example, folder, read, save
from .edit import Operations, history, migrate, patch, projects, restore
from .render import frame
from .export import movie

def load(source):
    """Accept a JSON file or a saved revision ID."""
    if source is None:
        return example()
    if re.fullmatch('[a-f0-9]{24}',source):
        return read(source)
    return Document.validate_json(Path(source).read_bytes())

def show(data):
    print(json.dumps(data,indent=2,ensure_ascii=False))

def main():
    p=argparse.ArgumentParser(prog='motionforge',description='MotionForge local renderer')
    actions=p.add_subparsers(dest='action',required=True)
    def add(name,help,*scene):
        a=actions.add_parser(name,help=help)
        if scene:
            a.add_argument('scene',nargs='?',help='JSON file or revision ID. Defaults to examples/dawn.json')
        return a
    add('validate','Check a scene or project','scene')
    a=add('preview','Write one frame as a PNG','scene')
    a.add_argument('--frame',type=int,default=0)
    a.add_argument('--draft',action='store_true',help='Half of 720p with fewer 3D samples')
    add('check','Look for unsafe titles, layers out of the picture, sliding feet and sound problems','scene')
    add('render','Write the full MP4 and wait for it','scene')
    add('schema','Print the JSON schema').add_argument('--version',type=int,choices=[1,2],default=1)
    add('serve','Run the MCP server over stdio')
    a=add('migrate','Start a version 2 project from a scene','scene')
    a.add_argument('--project',required=True)
    a.add_argument('--shot',default='main')
    a=add('new','Start a project from a template in examples or from a look')
    a.add_argument('project')
    a.add_argument('--template',default='dawn',help='A file name from examples, or a name from looks')
    a.add_argument('--shape',choices=['landscape','portrait'],default='landscape')
    add('projects','List projects and their current revisions')
    a=add('patch','Apply typed operations to a project')
    a.add_argument('base',help='Current project revision')
    a.add_argument('operations',help='JSON list of operations')
    a.add_argument('--branch',help='Save as a new project instead of moving this one')
    a=add('undo','Restore an earlier revision as a new one')
    a.add_argument('base',help='Current project revision')
    a.add_argument('target',help='Revision to bring back')
    add('history','List a revision and its ancestors').add_argument('revision')
    a=add('import','Copy an SVG, PNG, GLB, VRM or sound file into the library')
    a.add_argument('path')
    a.add_argument('--name')
    a.add_argument('--allowed',default='unspecified',help='What the license permits')
    a.add_argument('--words',help='Exactly what is said in a recording, so that lips form the words')
    add('rig','Show which bone of an imported character is which limb').add_argument('asset')
    a=add('speak','Record a line with a voice installed on this Mac')
    a.add_argument('text')
    a.add_argument('--voice',default='Samantha')
    a.add_argument('--name')
    a=add('music','Make the music and sounds of a ready-made style')
    a.add_argument('look')
    a.add_argument('--seconds',type=float,help='Length of the shot. Without it, the natural length of the style')
    a.add_argument('--props',type=json.loads,default={},help='The same settings as the layer, as JSON')
    a=add('lips','Find when each word of a recording is said, so that lips form the words')
    a.add_argument('asset')
    a.add_argument('text',nargs='?',help='Exactly what is said. Leave it out to see the times that are already known')
    add('assets','List the library')
    add('looks','List the ready-made styles, or everything one of them takes').add_argument('look',nargs='?')
    a=add('notes','List review notes of a project')
    a.add_argument('project')
    a=add('submit','Queue an MP4 render','scene')
    a.add_argument('--start',type=int,default=0)
    a.add_argument('--end',type=int)
    add('status','Report a render job').add_argument('job')
    add('cancel','Stop a render job').add_argument('job')
    add('worker','Drain the render queue. submit starts this on its own').add_argument('--slot',type=int,help=argparse.SUPPRESS)
    args=p.parse_args()
    # Windows would otherwise write in the old character set of the country, which has no Hindi.
    for stream in (sys.stdout,sys.stderr): stream.reconfigure(encoding='utf-8')
    try:
        run(args)
    except (ValueError,RuntimeError,OSError) as error:
        sys.exit(f'Error: {error}')

def run(args):
    if args.action=='serve':
        from .server import app
        return app.run(transport='stdio')
    if args.action=='worker':
        return jobs.work(args.slot)
    if args.action=='schema':
        return show((Scene if args.version==1 else Project).model_json_schema())
    if args.action=='new':
        return print(templates.create(args.template,args.project,args.shape))
    if args.action=='projects':
        return show(projects())
    if args.action=='patch':
        return show(patch(args.base,TypeAdapter(Operations).validate_json(args.operations),args.branch))
    if args.action=='undo':
        return show(restore(args.base,args.target))
    if args.action=='history':
        return show(history(args.revision))
    if args.action=='import':
        return show(assets.bring(args.path,args.name,args.allowed,words=args.words))
    if args.action=='rig':
        return show(assets.skeleton(args.asset))
    if args.action=='speak':
        return show(assets.speak(args.text,args.voice,args.name))
    if args.action=='music':
        return show(score.music(args.look,args.seconds,args.props))
    if args.action=='lips':
        return show(assets.match(args.asset,args.text))
    if args.action=='looks':
        return show(looks.catalog(args.look))
    if args.action=='assets':
        return show(assets.library())
    if args.action=='notes':
        return show(quality.notes(args.project))
    if args.action=='status':
        return show(jobs.status(args.job))
    if args.action=='cancel':
        return show(jobs.cancel(args.job))
    doc=load(args.scene)
    if args.action=='validate':
        if isinstance(doc,Project):
            return print(f'OK | {len(doc.shots)} shot{"s"*(len(doc.shots)>1)} | {doc.frames} frames | {doc.rate} fps')
        return print(f'OK | {len(doc.layers)} layers | {doc.frames} frames | {doc.fps} fps')
    rev=save(doc)
    if args.action=='migrate':
        return print(migrate(rev,args.project,args.shot))
    if args.action=='submit':
        return show(jobs.submit(rev,args.start,args.end))
    if args.action=='check':
        return show(quality.inspect(rev))
    print(f'Revision {rev}')
    if args.action=='preview':
        path=folder('previews')/f'{rev}-{args.frame}{"-draft" if args.draft else ""}.png'
        with engines.Session(args.draft) as passes:
            frame(doc,args.frame,passes,360 if args.draft else None).save(path)
        print(path)
    if args.action=='render':
        print(movie(doc))

if __name__=='__main__':
    main()
