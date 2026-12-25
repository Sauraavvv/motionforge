"""Do what the agent of a new user does: start MotionForge with the one command, make a video and look at it.

python tests/new_user.py git+https://github.com/Sauraavvv/motionforge out"""
import asyncio
import base64
import json
import os
from pathlib import Path
import shutil
import sys
import time
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client

async def main(source,out):
    began,out=time.time(),Path(out)
    out.mkdir(parents=True,exist_ok=True)
    def say(*words): print(f'{time.time()-began:6.1f} s',*words,flush=True)
    start=StdioServerParameters(command='uvx',args=['--from',source,'motionforge','serve'],env={**os.environ,'MOTIONFORGE_WORKSPACE':str(out/'workspace')})
    async with stdio_client(start) as pipes, ClientSession(*pipes) as client:
        async def call(name,**given):
            got=await client.call_tool(name,given)
            if got.isError: raise SystemExit(f'{name}: {got.content[0].text}')
            return got.content[0]
        async def data(name,**given): return json.loads((await call(name,**given)).text)
        await client.initialize()
        say('connected,',len((await client.list_tools()).tools),'tools')
        ready=await data('list_capabilities')
        say({name:ready[name] for name in ('chrome','ffmpeg','blender')})
        async def picture(revision,index,name,**given):
            (out/f'{name}.png').write_bytes(base64.b64decode((await call('preview_frame',revision=revision,index=index,**given)).data))
            say('drew',name)
        props={'names':['चाय','Coffee'],'title':'Windows par kaun niklega?','seconds':8}
        seconds=(await data('list_looks',look='ball_escape'))['props']['seconds']
        props['seconds']=max(seconds['min'],min(seconds['max'],props['seconds']))
        frames=round(props['seconds']*24)
        scene=(await call('save_scene',scene={'version':1,'fps':24,'frames':frames,'layers':[{'id':'look','kind':'look','look':'ball_escape','props':props}]})).text
        base=(await call('migrate_scene',revision=scene,project='first')).text
        music=await data('make_music',look='ball_escape',seconds=frames/24,props=props)
        done=await data('patch_scene',base_revision=base,operations=[{'op':'set_output','shape':'portrait','resolution':1080},
                        {'op':'set_audio','shot':'main','cue':{'id':'music','asset':music['asset']}}])
        await picture(done['revision'],frames//2,'2d')
        say('findings',(await data('check_revision',revision=done['revision']))['findings'])
        job=await data('submit_render',revision=done['revision'])
        while job['status'] in ('queued','running'):
            await asyncio.sleep(2)
            job=await data('job_status',job=job['job'])
        say(job)
        if job['status']!='succeeded': raise SystemExit(1)
        shutil.copyfile(job['output'],out/'video.mp4')
        for look in ('low_poly','chai_stall'):  # Without a graphics card, one frame of the second can take a minute.
            solid=(await call('save_scene',scene={'version':1,'fps':24,'frames':96,'layers':[{'id':'look','kind':'look','look':look}]})).text
            await picture(solid,90,f'3d-{look}',draft=True)
    shutil.rmtree(out/'workspace',ignore_errors=True)

if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    asyncio.run(main(*sys.argv[1:3]))
