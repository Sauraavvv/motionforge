import asyncio
import os
import sys
import json
from contextlib import asynccontextmanager
from pathlib import Path
import tempfile
import unittest
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client

TOOLS={'get_example','get_schema','save_scene','read_scene','preview_frame','render_video',
       'migrate_scene','list_projects','patch_scene','submit_render','job_status','cancel_job',
       'restore_revision','revision_history','list_capabilities','import_asset','inspect_rig','speak','match_lips','list_assets','list_looks',
       'check_revision','list_notes','add_note','resolve_note','get_guide','make_music'}

@asynccontextmanager
async def connect(path):
    params=StdioServerParameters(command=sys.executable,
            args=['-B',str(Path(__file__).resolve().parents[1]/'serve.py')],
            env={**os.environ,'MOTIONFORGE_WORKSPACE':path})
    async with stdio_client(params) as (reader,writer):
        async with ClientSession(reader,writer) as client:
            hello=await client.initialize()
            assert len(hello.instructions)<2000,'Claude Code cuts longer instructions off'
            yield client

class Integration(unittest.IsolatedAsyncioTestCase):
    async def test_handoff(self):
        with tempfile.TemporaryDirectory() as root:
            async with connect(root) as first:
                self.assertEqual({tool.name for tool in (await first.list_tools()).tools},TOOLS)
                self.assertFalse((await first.call_tool('get_schema',{})).isError)
                self.assertIn('submit_render',(await first.call_tool('get_guide',{})).content[0].text)
                demo=json.loads((await first.call_tool('get_example',{})).content[0].text)
                one=await first.call_tool('save_scene',{'scene':demo})
                self.assertFalse(one.isError,one.content)
                rev=one.content[0].text
            async with connect(root) as second:
                async def retrieve():
                    return json.loads((await second.call_tool('read_scene',{'revision':rev})).content[0].text)
                edited=await retrieve()
                self.assertEqual(edited,demo)
                edited['layers'][4]['color']='#0088AA'
                two=await second.call_tool('save_scene',{'scene':edited})
                self.assertFalse(two.isError,two.content)
                self.assertNotEqual(rev,two.content[0].text)
                self.assertEqual(await retrieve(),demo)
                img=await second.call_tool('preview_frame',{'revision':two.content[0].text,'index':46})
                self.assertEqual(img.content[0].type,'image')
                self.assertTrue((await second.call_tool('preview_frame',{'revision':rev,'index':144})).isError)
                if os.getenv('MF_FULL_TEST'):
                    result=await second.call_tool('render_video',{'revision':rev})
                    self.assertFalse(result.isError,result.content)
                    movie=Path(result.content[0].text)
                    self.assertGreater(movie.stat().st_size,1000)
                    if os.getenv('MF_TEST_COPY'):
                        import shutil
                        shutil.copyfile(movie,os.environ['MF_TEST_COPY'])

    async def test_two_clients_edit_the_same_base(self):
        with tempfile.TemporaryDirectory() as root:
            async with connect(root) as claude, connect(root) as codex:
                async def call(client,name,**arguments):
                    result=await client.call_tool(name,arguments)
                    return result.isError,result.content[0].text
                def edit(client,base,prop,value,**extra):
                    return call(client,'patch_scene',base_revision=base,
                                operations=[{'op':'set','node':'ember','property':prop,'value':value}],**extra)
                demo=json.loads((await call(claude,'get_example'))[1])
                _,scene=await call(claude,'save_scene',scene=demo)
                _,base=await call(claude,'migrate_scene',revision=scene,project='dawn')
                listed=json.loads((await call(codex,'list_projects'))[1])['projects']
                self.assertEqual([(p['project'],p['revision']) for p in listed],[('dawn',base)])

                # Both clients send an edit on the same base at the same moment. One must lose.
                sent=[(claude,'color','#0088AA'),(codex,'yaw',30)]
                replies=await asyncio.gather(*(edit(client,base,*change) for client,*change in sent))
                self.assertEqual(sorted(failed for failed,_ in replies),[False,True],replies)
                lost=[failed for failed,_ in replies].index(True)
                latest=json.loads(replies[1-lost][1])['revision']
                self.assertIn(latest,replies[lost][1])
                self.assertIn(f'main/ember.{sent[1-lost][1]}',replies[lost][1])

                # The loser reapplies its own operation on the latest revision and both edits survive.
                client,*change=sent[lost]
                failed,reply=await edit(client,latest,*change)
                self.assertFalse(failed,reply)
                _,text=await call(claude,'read_scene',revision=json.loads(reply)['revision'])
                ember=json.loads(text)['shots'][0]['layers'][4]
                self.assertEqual((ember['color'],ember['tracks']['yaw'][0]['value']),('#0088AA',30))
                self.assertEqual(json.loads((await call(codex,'read_scene',revision=scene))[1]),demo)

                # A note that one client pins to a frame reaches the other, who settles it.
                done=json.loads(reply)['revision']
                failed,text=await call(codex,'add_note',revision=done,frame_index=46,text='Turn it a little',author='Codex')
                self.assertFalse(failed,text)
                note,=json.loads((await call(claude,'list_notes',project='dawn'))[1])['notes']
                self.assertEqual((note['frame'],note['text'],note['revision']),(46,'Turn it a little',done))
                await call(claude,'resolve_note',note=note['id'])
                self.assertEqual(json.loads((await call(codex,'list_notes',project='dawn'))[1])['notes'],[])

                if os.getenv('MF_FULL_TEST'):
                    job=json.loads((await call(claude,'submit_render',revision=latest,start=0,end=12))[1])
                    while job['status'] in ('queued','running'):
                        await asyncio.sleep(.1)
                        job=json.loads((await call(codex,'job_status',job=job['job']))[1])
                    self.assertEqual((job['status'],job['done']),('succeeded',12),job)
                    self.assertTrue(Path(job['output']).is_file())
