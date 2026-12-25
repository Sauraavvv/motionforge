# MotionForge • local video maker

One editable timeline for 2D graphics, cartoons with dialogue, stylized or realistic 3D, and [33 ready-made animated styles](#ready-made-styles). You say what you want, and Claude Code or Codex builds it through a local MCP server. The same commands work in a terminal. Everything renders on your own computer, a Mac or a Windows PC. Read [the architecture and milestones](ARCHITECTURE.md) for the design.

## Ask for a video

Open this folder in Claude Code or Codex and describe the video, for example: *Make a portrait video in the chai stall style with the name of my shop, and render it.* The agent picks a style, fills in your words, looks at single frames, renders and tells you where the MP4 is. To change something, say what, such as another color or a longer title. Every version is kept, so you can always go back.

## Let someone else use it

Another person needs no copy of this folder. Their Claude Code or Codex gets MotionForge with one command.

```sh
claude mcp add --scope user motionforge "--" uvx --from git+https://github.com/Sauraavvv/motionforge motionforge serve
codex mcp add motionforge "--" uvx --from git+https://github.com/Sauraavvv/motionforge motionforge serve
```

The same command works on a Mac and on Windows, in PowerShell and in the command prompt. Keep the quotes, because PowerShell swallows a bare `--`. Before that, once:

| | Install |
|---|---|
| Mac, with [Homebrew](https://brew.sh) | `brew install uv git ffmpeg` |
| Windows | `winget install astral-sh.uv Git.Git Gyan.FFmpeg`, then open a new terminal |

Ready-made styles are drawn by Chrome, Edge, Chromium or Brave. Windows already has Edge. Python and the packages come by themselves. Blender is needed only for layers of kind `model`. `speak` works on a Mac only, so import a recording on Windows. 3D styles need a graphics card, also a built-in one. Without any, one frame can take many seconds. Linux is untested.

- Videos are made on their computer. Projects and movies go to `MotionForge` in their home folder. `MOTIONFORGE_WORKSPACE` changes that.
- The server explains itself through `get_guide`, so no skill file is needed.
- A new version arrives at the next start after you push it. Add `@v1.1.0` or another tag after the address to stay on one version.
- The first start downloads the repository, so the published one leaves out the movies in `media` and the ZIP in `archive`. If the first start is too slow for the client, run `uvx --from git+https://github.com/Sauraavvv/motionforge motionforge looks` once in a terminal and start the client again.
- Keep [NOTICE.md](motionforge/web/NOTICE.md) and the license files with it.

## Start in VS Code

Open this folder in VS Code. Press **Cmd + Shift + B** on a Mac to generate frame 46. The terminal prints the PNG path. Use **Terminal → Run Task** to validate, render the full MP4 or run the tests. Tasks and breakpoints use the interpreter in `.venv`. Create it once with the setup below. Press **F5** for breakpoints with the recommended Python debugger installed.

| What you want to do | Open |
|---|---|
| Start from an example | [Balloon at dawn](examples/dawn.json) · [Product shot with a title](examples/lens.json) · [3D character walk](examples/walk.json) · [Cartoon with dialogue](examples/hello_pip.py) · [Reel with crossfades and music](examples/reel.py) · [Imported character meets Pip](examples/friends.py) · [Pip talks, word by word](examples/talk.py) · [Every ready-made style](examples/styles.py) · [One movie for each style](examples/samples.py) · [Music and sounds for them](motionforge/score.py) |
| Plan the next feature | [Architecture](ARCHITECTURE.md) · [Interactive map for the browser](docs/architecture-map.html) |
| Change the engine | [Schemas and store](motionforge/core.py) · [Edits](motionforge/edit.py) · [Templates](motionforge/templates.py) · [Compositor](motionforge/render.py) · [Titles and artwork](motionforge/vector.py) · [Frame cache](motionforge/cache.py) · [Export](motionforge/export.py) · [Queue](motionforge/jobs.py) · [What differs on Windows](motionforge/system.py) |
| Change characters and 3D | [Clips, steps and springs](motionforge/motion.py) · [Drawn Pip](motionforge/puppet.py) · [Blender session](motionforge/blender.py) · [Blender stage](motionforge/stage.py) · [Imported skeletons](motionforge/rigs.py) · [Imported models in Blender](motionforge/cast.py) |
| Change the ready-made styles | [What they accept](motionforge/looks.py) · [Chrome](motionforge/browser.py) · [The scenes](motionforge/web/looks) · [Sources and licenses](motionforge/web/NOTICE.md) |
| Change sound and checks | [Mix and mouth](motionforge/audio.py) · [Text to speech sounds](motionforge/words.py) · [When each word is said](motionforge/align.py) · [Mouth shapes](motionforge/lips.py) · [Asset library](motionforge/assets.py) · [Checks and notes](motionforge/quality.py) |
| Extend agent tools | [MCP server](motionforge/server.py) · [Codex skill](.agents/skills/motionforge/SKILL.md) · [Claude skill](.claude/skills/motionforge/SKILL.md) |
| Check changes | [Core](tests/test_core.py) · [Edits](tests/test_edit.py) · [Layers and sound](tests/test_layers.py) · [Crossfades](tests/test_crossfade.py) · [Motion](tests/test_motion.py) · [3D passes](tests/test_blender.py) · [Imported characters](tests/test_rigs.py) · [Lips](tests/test_lips.py) · [Queue and cache](tests/test_jobs.py) · [Two MCP clients](tests/test_mcp.py) · [Templates](tests/test_templates.py) · [Ready-made styles](tests/test_looks.py) · [Installed copy and music](tests/test_package.py) · [Windows and Mac](tests/test_system.py) · [The one command, as a new user](tests/new_user.py) |

## Try the working shot

The pinned packages live in `.venv`. Create it once per machine with Python 3.13. Exports also need FFmpeg with libx264. 3D layers need Blender 5.0 or later. Set `MOTIONFORGE_BLENDER` if it is not on PATH or in Applications. Ready-made styles need Chrome 120 or later, and Chromium, Edge or Brave work too. Set `MOTIONFORGE_CHROME` if none is in Applications.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
ffmpeg -version
```

Open a terminal in this folder. Commands write into this project.

```sh
source .venv/bin/activate
python3 -m motionforge validate examples/dawn.json
python3 -m motionforge preview examples/dawn.json --frame 46
python3 -m motionforge render examples/dawn.json
```

The terminal prints the revision and output path. Find the JSON, PNG and MP4 in `studio/scenes`, `studio/previews` and `studio/renders`. To keep projects separate, set `MOTIONFORGE_WORKSPACE` to a trusted local directory before launching both clients. The default shared location is beside serve.py in the studio folder.

## Edit a project

A saved scene is a frozen snapshot. A project adds a current revision that every client shares, so nobody overwrites an edit they have not seen. Every command that takes a JSON file also takes a revision ID.

```sh
python3 -m motionforge migrate examples/dawn.json --project dawn
python3 -m motionforge patch REVISION '[{"op":"set","node":"ember","property":"color","value":"#0088AA"}]'
python3 -m motionforge projects
```

The migration compares reference frames before the project appears. Each patch applies completely or not at all and prints the new revision. A patch on an older revision stops with the latest revision and every field that changed. Reapply it there, or add `--branch new_id` to keep both versions.

| Operation | Fields |
|---|---|
| set | `node`, `property`, `value`. The property is any track or field of that layer, such as color, x, text or style. A track takes a number or a list of keys. In `props` of a style, only the settings you name change, and null brings back a default |
| set_actions | `node`, and `actions` as the full list of clips it performs |
| set_audio, remove_audio | `shot`, and `cue` as a full cue to add or replace, or as the ID to remove |
| set_output | `resolution`, 720 or 1080, and `shape`, landscape or portrait. Give one or both |
| add_node | `shot`, `node` as a full layer, and optionally `below` with the ID of the layer it sits under |
| remove_node | `node` |
| add_shot | `shot` as a new ID, `scene` as the revision of a saved scene, and optionally `before` with a shot ID |
| remove_shot | `shot` |
| resize_shot | `shot`, `frames` |
| set_crossfade | `shot` as the one that appears, and `frames` it shares with the shot before it. 0 is a cut |

Add `shot` to set, set_actions or remove_node when several shots contain the same node ID.

`undo CURRENT TARGET` brings back an earlier revision as a new one. `history REVISION` lists the ancestors and what each one changed. `check REVISION` looks for titles outside the safe area, layers beside the picture, sliding feet, cut-off sound and distortion.

## Crossfades and sound across a cut

```sh
python3 -m motionforge patch REVISION '[{"op":"set_crossfade","shot":"second","frames":12}]'
```

At 24 fps, 12 frames are half a second. Both shots keep moving while they blend, so later shots move up and the movie gets that much shorter. Every shot needs at least one frame of its own between its crossfades. A new length blends the finished frames again and draws nothing new, in 2D or 3D.

Sound follows the picture. If the end of a shot cuts a sound off, it fades out during the crossfade, and a sound that starts on frame 0 fades in. Every other sound keeps its level, so start a spoken line on frame 1 or later. A sound's own fade_in or fade_out replaces the automatic one.

To carry music or a line across a cut, set `runs_on` on the cue. It then plays under the shots that follow until it ends or the movie does. `python3 examples/reel.py` builds a reel of three shots this way, with music it writes itself.

## Ready-made styles

![The 33 styles](media/Styles.jpg)

```sh
python3 -m motionforge looks
python3 -m motionforge looks puffy_words
python3 -m motionforge new my_reel --template puffy_words --shape portrait
```

A style is a whole animated scene that you fill with your own words, colors and numbers. It becomes a new shot, or it goes into a shot you have, under the layers that are there, so titles, Pip and a 3D product can stand in front of it. Ten are 2D and twenty-three are 3D, and none of them needs Blender.

| Kind | Styles |
|---|---|
| Made for Reels and Shorts | `ball_escape` which ball gets out first · `sabzi_drama` vegetables fall in love, with your own dialogue · `what_if` a jump through the Earth · `press_crush` a press against a pot, a melon, a can and more · `marble_art` falling marbles that turn into a picture · `glass_fruit` glass fruit, sliced · `tiny_workers` tiny builders and a giant vada pav · `pose_dance` a silly pose on every beat |
| Stories from India | `chai_stall` a stall at dusk where chai is poured · `rickshaw_run` arcade race through a bazaar · `riso_kites` kite day, printed in three inks · `rangoli` colored sand and lamps · `warli_dance` white figures on a mud wall · `train_window` one window, four landscapes · `paper_monsoon` first rain in cut paper |
| Explaining | `marker_board` whiteboard, chalk or kraft paper · `iso_steps` isometric 3D steps · `ocean_dive` how deep the sea is · `bar_race` a chart that is a race · `paper_route` a red thread over a paper map, between any of 46 cities · `low_poly` why a pressure cooker whistles, like a game from 1997 |
| Products and business | `watch_parts` exploded view · `toy_globe` planes that fly from one city to others · `app_cards` glass cards |
| Big words | `bold_words` one word per beat · `puffy_words` inflated 3D letters in candy, clay, chrome, gold or foil |
| Games and retro | `voxel_island` an island built of cubes · `retro_storm` mid-nineties console · `neon_drive` neon and synthwave |
| Art and film | `clay_bloom` claymation · `oil_monsoon` moving oil paint · `light_peacock` threads of light · `one_line` drawn with a single line |

`looks NAME` lists every setting with its limits. Text can be English or Hindi. The story of a style stays the same whatever you write in it.

Each style plays at its own speed, about 4 to 9 seconds. Most then keep moving gently for up to a minute. `looks` shows which do. To play one faster, slower or in part, choose **Fitted to the shot** under Plays, or key its `time` track in seconds.

All of them were made for this project, so they are free to use in paid work. Seventeen earlier styles, adapted from two open projects, are retired. They are no longer offered, but projects that use one still open and render. [All sources and licenses](motionforge/web/NOTICE.md) must stay with the project. `warli_dance` follows the art of the Warli people, so name them when you show it. The figures in `bar_race` are examples. Put in your own.

### Samples to show

```sh
python3 examples/samples.py
python3 examples/samples.py portrait
```

This makes one 1080p movie of 4 to 8 seconds for every style, the older 2D and Blender ones too, with music and sounds of its own, and puts them into `samples` with clear names. The first run takes about half an hour. It makes a project named showcase, or showcase_portrait, with one shot for each movie. Change words and colors there and run the command again. It reuses the frames that are still in the cache. The three Blender movies are copied from `media`, because drawing them again would take an hour. The sounds come from [score.html](motionforge/score.html), where every bell, drum and raindrop is worked out from waves and noise. `python3 -m motionforge music chai_stall --seconds 8` puts one into the library, and agents use `make_music`. No movie here uses an Apple voice, which would not be allowed for commercial use. The folder stays out of git because of its size.

### 3D without Blender

The 3D styles run in Chrome, which MotionForge opens invisibly with an empty profile and without a network. [three.js](https://threejs.org) draws them on the graphics chip. A 1080p frame takes 0.1 to 0.8 seconds on an 8 GB M2, where Blender takes about 3 in `studio` style and 20 or more in `real`. The showcase of all 23, 66 seconds long, rendered in 16 minutes. Preview and export use the same picture.

| Use | For |
|---|---|
| A ready-made style (Chrome) | Motion graphics, game looks, big 3D words, maps, fast work |
| A model layer (Blender) | Your own GLB or VRM character, a product with real reflections and shadows, anything that has to look like a photograph |

To add a style, make a folder in [motionforge/web/looks](motionforge/web/looks) with `look.json`, `scene.html` and `still.jpg`. [The architecture](ARCHITECTURE.md#ready-made-styles) says what they must hold. It then appears in the commands and for the agents.

## Portrait for Reels and Shorts

```sh
python3 -m motionforge new my_reel --template lens --shape portrait
python3 -m motionforge patch REVISION '[{"op":"set_output","shape":"portrait","resolution":1080}]'
```

The first command starts a portrait project from a template. The templates dawn, lens and walk each have [a portrait layout](examples/portrait). The second turns an existing project.

The portrait canvas measures 720 × 1280 units. After a change of shape every layer keeps its distance from the middle, so a wide layout loses its sides. Run `check` to find what fell outside, then set x, y, scale or the title size again. Skies, backdrops and scenery fill the new canvas on their own.

Keep titles between x 43 and 677 and y 192 and 832. The apps draw captions and buttons over the rest. The margins follow [Meta's guidance for Reels ads as reported here](https://www.sirency.com/blog/instagram-reels-safe-zone), with a slightly larger top for Shorts. Shorts also shows buttons on the lower right, so keep small text away from there. `check` names every title that leaves this area.

## Titles, characters, 3D and sound

| Layer | What it does |
|---|---|
| title | One line in Latin or Devanagari script, with the bundled Inter and Noto Sans Devanagari fonts |
| graphic | An imported SVG or PNG |
| puppet | Pip, a drawn cutout character that walks, turns, waves, nods, blinks and speaks |
| model | A 3D subject in Blender: the lens, the same Pip with an armature, or your own GLB or VRM, which performs too if it has arms and legs. The style is `studio`, `toon` or `real` |
| look | A [ready-made style](#ready-made-styles). It fills the frame, so keep it at the bottom |
| sky, backdrop, ground, ridge, forest, disc, birds, balloon | Procedural presets |

A walk plans its footsteps first, so a planted foot stays on one spot. Move a character with a walk, not by keying x under it. The drawn Pip, the 3D Pip and imported characters follow the same clips.

```sh
python3 -m motionforge import logo.svg --allowed "own work"
python3 -m motionforge speak "नमस्ते!" --voice Lekha
python3 -m motionforge assets
python3 examples/hello_pip.py
```

Each prints an asset ID for a layer or an audio cue. Set `speech` on Pip to a cue ID and it says that line. `speak` uses voices installed on this Mac and works offline. Apple licenses those voices for personal, non-commercial use, so import your own recording for anything you publish commercially.

### Lips that form the words

```sh
python3 -m motionforge import line.m4a --words "Exactly what is said in it"
python3 -m motionforge lips ASSET "Exactly what is said in it"
python3 -m motionforge lips ASSET
```

When MotionForge knows what is said in a sound, lips form every word. They close on P, B and M, touch the teeth on F and V, and round on O and U. `speak` does this by itself in English and Hindi. For your own recording, type the text while importing, or later with `lips`. That gives a new asset ID with the same sound, which you put into the cue. The last command lists when each word begins and ends, in milliseconds, which helps to time titles and gestures as [this example](examples/talk.py) does.

The text can be English, Hindi, or Hindi in Latin letters, also mixed. Everything runs on this Mac, and a five-minute recording takes about 20 seconds. If the text does not fit the sound, you get a warning. Speech without music or loud noise works best. In a noisy recording words can shift by a tenth of a second or more, and a wrong text may go unnoticed. Without a text, and in other languages, the mouth opens with the loudness as before.

The timing uses data from Carnegie Mellon University. [Its sources and licenses](motionforge/voice/README.md) must stay with the project.

## Bring your own character

```sh
python3 -m motionforge import hero.glb --allowed "license of the model"
python3 -m motionforge rig ASSET
python3 examples/friends.py my_friends hero.glb
```

Import a GLB or VRM file of a character with a skeleton of two arms and two legs. Add it to a shot as a `model` layer with its asset ID. It then stands, breathes, walks, turns, waves and nods like Pip, with steps that fit its own legs. It can have any size and face any way in the file, as long as it stands upright. When it performs, animations inside the file are ignored.

Bones named by Mixamo, VRM, Unreal, Rigify and similar tools are recognized. `rig` shows which bone became which limb, and says why a character cannot perform. If a limb is missing or wrong, set `bones` on the layer, such as `{"thigh_l": "Bone.012"}`. Left and right are the character's own.

A character blinks if its file has a shape for closed eyes. It speaks only if the file has one that opens the mouth, such as `jawOpen`. Its lips form words if the file has a full set of mouth shapes: visemes as in Ready Player Me and VRChat, ARKit shapes, or the five vowels of VRM and MMD models. `rig` shows this under `lips`. Set `still` to keep the pose and direction from the file. If the file holds animations, that is the first frame of one of them. Animals, vehicles and models without a skeleton can be shown but not perform.

Fingers, hair and clothes keep their stored shape and move along with the nearest limb. Characters keep the materials from their file, so `toon` draws ink lines on Pip only.

The robot in the sample is [RobotExpressive](examples/models/README.md) by Tomás Laulhé, free to use under CC0. Check the license of every other model yourself, and record it with `--allowed`.

## Queue a render

```sh
python3 -m motionforge submit REVISION
python3 -m motionforge status JOB
python3 -m motionforge cancel JOB
```

A 5-second 1080p shot takes about 6 minutes with the lens in `studio` style and about 45 minutes in `real` style on an 8 GB M2. 3D passes and pictures of ready-made styles are kept apart from finished frames, so changing a title or a color of a 2D layer renders no 3D again. `passes_rendered` in the job status shows how many of them were new.

submit returns at once and starts a worker that exits when the queue is empty. One worker runs at a time, and it keeps going if the client closes. A cancelled or failed job leaves earlier MP4s alone. If the worker dies, the next status call restarts it and finished frames are reused. Add `--start` and `--end` to render part of the timeline.

Finished frames stay in `studio/cache`, up to 1 GB, and 3D passes in `studio/passes`, up to 2 GB. The least recently used go first. Set `MOTIONFORGE_CACHE_MB` and `MOTIONFORGE_PASS_CACHE_MB` to change the limits. Imported files in `studio/assets` are never removed. Worker errors go to `studio/worker.log`.

## Connect the agents

Open this folder as the project in both clients. The two project-local SKILL.md copies contain the same workflow. On this Mac both clients are registered. On another machine, run the commands below once. If the project is moved, re-register the new absolute path. Choose a fresh server name if an existing integration uses motionforge. Codex registration may be visible in other workspaces using the same configuration.

```sh
PYTHON_BIN="$PWD/.venv/bin/python"
claude mcp add --transport stdio --scope local motionforge -- "$PYTHON_BIN" "$PWD/serve.py"
codex mcp add motionforge -- "$PYTHON_BIN" "$PWD/serve.py"
claude mcp get motionforge
codex mcp get motionforge
```

If codex is not on PATH, the OpenAI extension for VS Code includes it. Set `alias codex="$(ls -d ~/.vscode/extensions/openai.chatgpt-*/bin/macos-*/codex | sort -V | tail -1)"` first.

Start fresh client sessions after registration. A successful configuration listing verifies the entry. To verify actual tool access use this handoff test.

1. In Claude Code ask “Use MotionForge get_example, save_scene and preview_frame at 46. Give me the revision ID.” Expect a red balloon over a lake.
2. In Codex ask “Read revision REPLACE_ME using MotionForge. Change only ember.color to #0088AA. Save a new revision, show frame 46 and render the MP4.” Insert the first ID. Expect a teal balloon.
3. Reopen the first ID with read_scene. The original color must remain #F04A28. Only the revision ID and shared folder carry state between clients.
4. In Claude Code ask “Migrate the first revision into project dawn and give me the project revision.” Then ask both clients to change a different ember property from that same project revision. The second one must report a conflict, reapply its edit on the latest revision and keep both changes.

Codex asks before each MotionForge tool call. In `codex exec` nobody can answer, so approve named tools for that run with `-c 'mcp_servers.motionforge.tools.read_scene.approval_mode="approve"'`.

If either agent cannot find the tools, check that the registered interpreter can import mcp, PIL and pydantic, then try the CLI. STDIO carries MCP messages. Diagnostic logging belongs on stderr.

## Verify the starter

```sh
python3 -m unittest discover -s tests -v
MF_FULL_TEST=1 python3 -m unittest discover -s tests -v
```

The full run also exports through real MCP sessions, renders every 3D subject and style in Blender, and draws every ready-made style in both shapes. The normal run uses a stand-in for Blender and opens Chrome for a few frames. Every test uses a temporary workspace. None requires an account or calls a hosted model. `python tests/all.py` runs the files side by side.

Every push to GitHub runs the tests on a real Windows computer, installs MotionForge there with the one command, and makes a video with it. See [the workflow](.github/workflows/windows.yml).

## Scope

A shot has up to 16 layers and 16 sounds, 12–30 fps and 1–360 frames. A project holds up to 64 shots, joined by cuts or crossfades. Output is H.264 at 720p or 1080p, landscape 16:9 or portrait 9:16, tagged BT.709 with the sRGB curve, with AAC sound when the project has any.

Not available yet: square output, two shapes from one project, transitions other than a crossfade, titles of more than one line, new clips or animations taken from a file, characters without two arms and two legs, cloth and fluid simulation, facial expressions, and lips that follow words in languages other than English and Hindi. Text is needed for lips that form words, because MotionForge does not recognize speech on its own. Imported models without a usable skeleton are static. Passes are 8-bit and layers blend in display color, not linear light.
