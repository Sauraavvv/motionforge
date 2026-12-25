# MotionForge | Architecture

**Decision record 01 · Local first · Single Mac · v0.3**

Build one editable production timeline. Give Claude Code, Codex and the command line the same commands and revision IDs. Each visual style gets its own renderer and assets. A shot may combine several styles.

The first release proved the path from editable data to reviewed video. The second added projects, typed edits that detect a stale base, a render queue and a frame cache. This one completes the build order: titles and artwork, a cartoon character with dialogue, Blender passes that survive a title change, a rigged 3D character and a realistic style.

## 1 · Boundaries

```text
  Claude Code + project skill     Codex + project skill
               |                         |
               +-------- stdio MCP ------+
                             |
  CLI ---------------------->+
                             |
                      Project commands
            validation · revisions · asset references
                             |
                 Timeline and shot evaluator
          frame number → transforms, actions, camera, cues
                             |
            +----------------+-----------------+--------------------+
            |                                  |                    |
       2D renderer                        3D worker          ready-made styles
    vector / type / rigs              Blender in background   Chrome in background
            |                         stylized / realistic     2D pages, three.js
            +--------------+-------------------+--------------------+
                           |
                 compositor + audio mix
                           |
                 preview / MP4 / master
                           |
                quality checks + notes
                           |
             revision + frames back to agent
```

**Running today** — Python, Pydantic, Pillow, resvg, Blender, Chrome with three.js for ready-made styles, local files, SQLite, MCP over stdio and FFmpeg. See [the run guide](README.md). The CLI and the MCP server call the same functions. [pyproject.toml](pyproject.toml) turns the same code into a package that `uvx` installs and starts with one command. An installed copy carries the examples and the guide inside, and keeps its projects in the home folder. Previews render in the calling process. Queued exports run in one separate worker process, which keeps one Blender and one or two Chromes open for the whole job, and starts neither if nothing needs it.

**Rules that hold the parts together**

- Blender receives evaluated numbers, never a timeline. One request holds the camera, the light, the color and the joint positions of one frame.
- Chrome receives a style, its settings and one moment in seconds, never a timeline. [Its session](motionforge/browser.py) and the Blender session [answer the same call](motionforge/engines.py), so the compositor, the cache and the queue treat both alike.
- Every character follows [one motion library](motionforge/motion.py). It plans footsteps, solves the limbs and simulates Pip's antenna in plain Python, so 2D, 3D and the tests see the same motion.
- An imported character brings its proportions, not its motion. [The skeleton reader](motionforge/rigs.py) matches bones to limbs and measures them without Blender, the motion library plans for those measurements, and [the Blender side](motionforge/cast.py) turns the character's own bones to the planned joints.
- The mouth and the mix read the same samples through one conversion from frames to samples.
- Lips follow words in three steps, all in plain Python. [The first](motionforge/words.py) turns a text into speech sounds, [the second](motionforge/align.py) finds each sound in the recording, and [the third](motionforge/lips.py) turns them into 15 mouth shapes that blend into their neighbors. The times are stored inside the WAV file, so they belong to the asset ID. Older revisions keep their old mouth, and a job never has to work them out again.

## 2 · Style and asset contracts

| Target | What the artist or agent edits | Full target | First acceptance shot |
|---|---|---|---|
| 2D graphics | Text, vector paths, masks, easing | SVG layers and a pinned browser worker with a frame-driven clock | A title slides behind an object and stays inside the safe area in landscape and portrait |
| 2D cartoons | Layer hierarchy, pivots, bones, expression and mouth poses | Cutout rig evaluator with PixiJS for preview and a controlled frame capture | A character walks, stops, blinks and speaks with its feet planted |
| Stylized 3D | Rig, action clips, camera, lights, toon materials | Blender worker with EEVEE preview and a validated stylized preset | A rigged character turns and waves under moving light |
| Realistic 3D | Models in real units, PBR textures, environment, focal length | Blender with Cycles, sample budget and denoising | A product close-up retains contact shadows and stable reflections |
| Hybrid | Shot cuts, depth order, mattes, subtitles, audio | Linear-light compositing, premultiplied alpha, FFmpeg delivery | Change a title over a rendered product without a new 3D job |

What runs today differs from the full target in these places.

| Target | Running today | Still open |
|---|---|---|
| 2D graphics | Titles and imported SVG or PNG through resvg, a small rasterizer that runs no scripts. It replaces the pinned browser for titles. [Ready-made styles](#ready-made-styles) do run in a browser with a frame-driven clock | Paths and masks edited in the project |
| 2D cartoons | One rig drawn in Python with walk, turn, wave, nod, blink and speech with lips that form the words. It replaces PixiJS, so preview and export share one painter | More rigs, expressions |
| Stylized 3D | An armature with blended weights, flat tones and ink lines in EEVEE. Imported characters perform the same clips through a bone map | Toon materials for imported models, clips from outside files |
| Realistic 3D | Cycles with 32 samples, denoising, depth of field and caught shadows | Environment images, texture libraries |
| Hybrid | Any order of 2D layers and 3D passes, cuts and crossfades, sound that runs across them | Linear-light compositing |

A single character ID can bind a drawn rig and a 3D armature. They need separately prepared artwork, mesh weights and action mappings. A shared action such as “wave” resolves to a clip for the selected rig. Missing assets produce a specific error before rendering. Realistic quality depends on model detail, lighting, material quality and render budget.

## 3 · Project model

**Version 1, one shot** — [example scene](examples/dawn.json) and [generated schema](examples/scene.schema.json). The authoritative model is in motionforge/core.py. Python validators also enforce track compatibility, unique layer IDs, ordering and limits that the generated JSON schema alone cannot express.

- Frames use the half-open range [0, N). The key at N can close a loop. A track holds its first and last values outside its keyed range. Easing belongs to the outgoing segment.
- Canvas coordinates start at the top left. X runs right and Y runs down. Units are pixels. Balloon yaw uses degrees. Later layers cover earlier ones. The sky clears the canvas.
- Each validated snapshot gets an ID from its serialized content. Identical serialization yields the same ID. A new edit keeps the old snapshot readable. Pass the ID between sessions. A v1 scene has no shared current pointer. Projects do.
- Each layer kind has its own fields and tracks. Adding a keyframed property requires an evaluator, a renderer implementation and a test.
- An optional field that is empty stays out of the JSON, so revisions saved before sound or crossfades existed keep their IDs. A test pins both.

**Version 2, a project** — wraps v1 scenes as shots. Running today with these rules.

- A project has an ID, a parent revision, a rational frame rate, a size, a color space and 1 to 64 shots. The first revision's parent is the v1 scene it came from, and that snapshot stays readable.
- Shots run back to back from frame 0. A crossfade of N frames starts a shot N frames before the one ahead of it ends. At most two shots share a frame, and each keeps at least one frame alone. Adding, removing, resizing or blending one moves the later shots. Layer keys count from the start of their own shot, so a moved shot keeps its pixels and its cached frames.
- Migration compares the first frame, the last frame and up to a dozen key frames of both versions pixel by pixel. The project appears only if they match.
- Each project has one current revision, its head. The store moves the head in a single transaction and only from the revision the edit was based on.

The table below is the full target. Actions and audio cues run as described. A model layer carries its own camera, light and style, so shots have no separate camera yet. A bone map belongs to the layer, as `bones`, and holds only corrections to the automatic match. Node parents are not in the schema yet. Unknown fields are rejected, so an agent cannot set something that no renderer reads. Add each field together with the renderer that uses it.

| Entity | Required fields | Invariant |
|---|---|---|
| Project | ID, revision, parent, frame rate numerator and denominator, size, color space | The edit time base is explicit |
| Shot | ID, start, exclusive end, camera, layers, render preset | Frame-local time equals project frame minus shot start |
| Node | ID, parent, type, transform, asset version, tracks | IDs are stable, parent links are acyclic |
| Asset | ID, content digest, source, allowed use, units, rig map, dependencies | Every linked file resolves inside the approved library |
| Action | Actor, clip, time range, blend, contact markers | Rig and clip declare compatible bones |
| Audio cue | Asset, start sample, range, gain, fades | Convert frame positions to samples once at 48 kHz |
| Render job | Job ID, frozen revision, frame range, settings, cache key, status | A running job never reads a moving edit |

For 3D use right-handed coordinates with Z up. The stage scales every subject to one unit tall, so the same camera distance frames a lens and a character. Axes are converted on import. Camera projection and explicit anchor points connect 3D to 2D. Keep 3D transforms separate from screen pixels. Pin fonts, textures, renderer versions, seeds and color settings in a render manifest.

## 4 · Agent interface

| MCP call | Result |
|---|---|
| get_guide() | How to work with all of this. Server instructions point to it, so an agent without the skill file knows it too |
| list_capabilities() | Layers, clips, rigs, styles and whether Blender, Chrome and FFmpeg are ready |
| list_looks(name) | Every ready-made style, or all settings of one with their limits |
| get_example(), get_schema(version) | An editable scene, and the exact shape of a scene or a project |
| save_scene(scene) | Validated revision ID |
| migrate_scene(revision, project, shot) | First revision of a new project |
| list_projects(), read_scene(revision) | Current revisions, and one full scene or project |
| patch_scene(base_revision, operations, branch) | New revision and the shots touched, or a conflict |
| restore_revision(base_revision, target_revision) | Undo or redo as a new revision |
| revision_history(revision, limit) | Ancestors and the fields each one changed |
| import_asset(path, name, allowed_use, words), speak(text, voice, name) | Asset ID with its size or length |
| make_music(look, seconds, props) | Asset ID of the music and sounds of a ready-made style, timed to its events |
| match_lips(asset, text) | A new asset ID of the same sound with the time of every word, and whether the text fits |
| list_assets() | The library with allowed use, and which models can perform |
| inspect_rig(asset, bones) | Which bone is which limb, what is missing, and why a model cannot perform |
| preview_frame(revision, index, draft) | PNG image returned directly to the client |
| check_revision(revision) | Problems with timecodes, found without rendering |
| list_notes, add_note, resolve_note | Review notes pinned to frames |
| render_video(revision) | Absolute local MP4 path. Blocks, and accepts 2D only |
| submit_render(revision, start, end) | Job ID at once. An identical request returns the same job |
| job_status(job), cancel_job(job) | State, frames done and reused, new 3D frames, MP4 path or error |

Prefer one command per meaningful edit. “Walk two body heights in three seconds” is one action with a distance and a range. Thousands of individual bone calls would slow the agent and complicate undo.

Edit payload for a shared timeline.

```json
{
  "base_revision": "from_read_scene",
  "operations": [
    {"op": "set", "node": "ember", "property": "color", "value": "#0088AA"}
  ]
}
```

A project is landscape or portrait. The canvas measures 1280 × 720 or 720 × 1280 units, and set_output moves every layer with the middle of the canvas. Presets are drawn once on the landscape canvas and continued up and down. Blender uses the same field of view for both, so the 3D stage needs no portrait code. Version 1 scenes are always landscape.

The operations are set, set_actions, set_audio, remove_audio, set_output, add_node, remove_node, add_shot, remove_shot, resize_shot and set_crossfade. They validate and commit as one transaction, and only if the project head still equals base_revision. The reply holds the new ID and the shots touched. A conflict saves nothing and returns the latest ID and every changed field. The agent reapplies independent edits, or passes branch to keep both when two clients changed the same property. Sending the same edit again while it is still the latest returns the same revision, so a lost reply is safe to retry.

Expose bounded, typed tools. Renderer scripts belong to the project codebase. Scene JSON carries data only. A layer names a file by its content digest, which the local library resolves. Import rejects SVG files with scripts or outside links and GLB files that link to other files. Blender starts with factory settings and script execution off. Default to local storage. A connected AI client may transmit prompts, scene data and previews to its provider.

## 5 · Rendering and failure recovery

1. Validate unsupported properties, absent assets, missing fonts, frame ranges and available disk before allocating a worker.
2. Evaluate every layer at the same frame. For simulations bake a deterministic cache from the start of the shot or an earlier checkpoint. Scrubbing reads baked state.
3. Render 3D passes and 2D layers separately. Use low-resolution previews for motion checks. Store high-precision image sequences only for jobs that need compositing or recovery.
4. Key each layer cache by source tracks, dependent assets, camera, lights, simulation, frame, backend version and preset. A title change invalidates its overlay and final composite. A camera change also invalidates the 3D pass. Today finished frames are keyed by the size, the evaluated state of every layer, the painter source and the library versions. Blender passes have their own cache and limit, keyed by the evaluated 3D state, the size, the stage source and the Blender version. Passes of imported models also depend on the code that moves them. Pictures of ready-made styles share that cache, keyed by the style, its settings, the moment, the size, the files it draws with and the main version of Chrome. The two shots of a crossfade are stored apart and blended when read, so a new length draws nothing again. Single 2D layers are not cached because it would cost time. They draw in 0.2 to 5.6 ms and take 1.6 to 11.5 ms to read back.
5. Mix audio, composite in a defined working space and apply the delivery transform once. Export H.264 for review. Preserve a master when requested.
6. Verify frame count, duration, resolution, audio sync and decodability. Inspect key poses, extreme movement, first and last frames and short motion clips. Human review decides acting, style and narrative quality.
7. Publish completed files atomically. Keep the previous output on failure. A job can move from queued to running, then succeeded, failed or cancelled. Resume missing frames after a crash. Limit automatic correction attempts and return remaining issues with timecodes.

How this runs today. The range, assets, FFmpeg, Blender and free disk are checked before a job is accepted. Titles are checked for missing glyphs when they are saved. The antenna simulation is baked once per performance and stored, so scrubbing reads it. A finished movie is decoded and compared with the timeline in frame count, size and sound length before it is published. A job publishes its MP4 in the same transaction that marks it succeeded, so a cancel can never leave a half-replaced file. A job whose worker dies three times is reported as failed. [system.py](motionforge/system.py) holds everything that differs between a Mac and Windows: the lock that a worker inherits, pipes with a time limit, ending a program with its helpers, and where programs are installed. The rest of the code is the same on both.

Passes are 8-bit PNG with a view transform already applied, and layers blend in display color. That matches how the 2D layers always worked. Move to half-float passes and linear light when a shot needs grading, glow or motion blur across layers.

Local plan: SQLite for queue and asset metadata, ordinary files for scenes and media. Start with one heavy worker. Measure frame time, peak memory and disk usage before choosing concurrency. At 1080p, 24 fps, ten seconds of uncompressed 8-bit RGBA alone takes about 1.85 GiB. Stream previews and bound the cache. Keep original assets outside cleanup paths.

## 6 · Build order and exit tests

| Milestone | Deliverable | Exit test and result |
|---|---|---|
| 0 · Done | Shared core, CLI, MCP tools, skills, Dawn example | Two SDK sessions exchange a revision. A 144-frame movie decodes at 24 fps |
| 1 · Done | The same server registered in both clients | Live on 25 December 2026. Claude Code saved the red balloon, Codex turned it teal, and Claude still read #F04A28 from the original. Then both edited one base. Codex got the conflict, reapplied its edit, and both changes survived |
| 2 · Done | V2 migration, shot list, patch transactions, local queue and cache | A stale edit raises a conflict. Cancelling a job keeps the previous output. Both run in the test suite |
| 3 · Done | SVG title and one Blender model with a camera orbit | A 5-second 1080p product shot rendered 120 passes. A new title then exported in 18 s instead of 368 s, with 0 new passes |
| 4 · Done | One original cutout rig, clip library, audio and mouth cues | Two shots reuse Pip. In the exported MP4 all 9 footsteps sound on the frame where the foot lands, and the mouth agrees with the sound in 98% of the spoken frames |
| 5 · Done | Rigged asset, action mapper, materials, lighting and simulation caches | A 6-second toon walk rendered at 1080p in under 6 minutes, and its planted feet stay on one spot. The 5-second lens shot in Cycles renders at about 23 s per frame and shows no flicker. Its brightness strays from a smooth change by at most 0.08 of 255 levels between frames |
| 6 · Done, editor since removed | Undo, job status, checks and QC notes for every client, and a visual editor in the browser | Two clients edit one project, and each continues from the other's revision and notes. Runs in the test suite over MCP. The editor passed the same test and was removed on 25 December 2026, because all work goes through the agents. Commit 1c24544 still has it, in motionforge/studio.py and studio.html |

**Measured on this Mac** — one 1920 × 1080 product frame with 33,280 triangles, metal, rubber, glass and three soft lights. Blender 5.3.1, M2, 8 GB. Other apps were open and the Mac was using swap, so a quieter machine may be faster. Repeat it with [the benchmark script](benchmarks/blender_frame.py).

| Engine | First frame | Next frames | 5-second shot | Peak memory | EXR frame |
|---|---|---|---|---|---|
| EEVEE, 64 samples | 6.9 s | 4.7 s | about 10 minutes | 1.7 GB | 4.6 MB |
| Cycles, 32 samples, denoised | 18.9 s | 17.9 s | about 36 minutes | 6.2 GB | 4.1 MB |
| Cycles, 128 samples, denoised | 166 s with a one-time kernel compile | 51.3 s | about 1 hour 45 minutes | 5.7 GB | 3.9 MB |

These timings were taken before milestone 3 and shaped it.

- Keep one heavy worker. Cycles alone needs most of the 8 GB.
- Keep one Blender process open for a whole job. Every launch costs 2 to 5 seconds and a slower first frame.
- Do not judge metal in EEVEE without a reflection probe or an environment. In this scene its metal turned dark where Cycles reflected the floor.
- Give Blender passes their own cache budget. One 5-second shot is about 500 MB as EXR. Milestone 3 stores 8-bit PNG passes instead, with a separate 2 GB limit.
- 32 denoised samples look clean in a still. Milestone 5 confirmed it in a moving clip, so the real style uses them.

**Measured after milestone 5** — finished 1920 × 1080 frames through the queue, on the same M2 with 8 GB.

| Subject and style | Per frame | 5-second shot |
|---|---|---|
| Lens, studio (EEVEE) | 3.1 s | about 6 minutes |
| Pip, toon (EEVEE with ink lines) | 2.4 s | about 5 minutes |
| Lens, real (Cycles, 32 samples, denoised) | 23 s | about 46 minutes |
| Any of them after a title change | 0.15 s | 18 s |

A 1080p pass takes 0.1 to 0.8 MB as PNG, so the 2 GB limit holds several minutes of 3D.

**Imported characters** — added after milestone 6 and tried on six models from outside: a Mixamo soldier, a mannequin and a dancer, a cartoon robot, a plain walker and a VRM avatar. Over 140 frames with two walks, a turn, a wave and a nod, no planted foot moved by more than a millionth of a body height, and nothing sank below the floor by more than half a percent of the height. A quadruped and a model without a skeleton were refused with a reason. The test suite builds its own small figures and repeats the check in Blender.

**Lips that follow words** — added after imported characters. macOS voices report when a word starts, but not its sounds, so the project finds them itself.

| Measured on | Result |
|---|---|
| 180 sentences by three people that a test model never heard, against published labels | Half of the sounds start within 10 ms, and 90 to 95% within 40 ms, which is one frame |
| Seven macOS voices, among them Hindi and two robotic ones, against the word times Apple reports | 91 to 100% of the words start within 80 ms |
| 42 sentences by three other people from India, with music or strong noise added | 81 to 87% of the words stay within 80 ms of the clean recording |
| The same 42 with their right text and with a wrong one | No right text was rejected. A wrong one was always noticed in a clean recording, but often missed under strong noise |

Tests confirm that every P, B and M shows closed lips for at least one frame at 24 and 30 fps. In the talking sample all 13 of them do. Three kinds of imported faces were tried in Blender on two models from outside: visemes, ARKit shapes and five vowels.

### Ready-made styles

Added after the lips. Each of the 33 is a web page that draws any moment on demand. A page has no clock of its own, so scrubbing backwards, rendering twice or resuming after a crash gives the same picture.

A folder in [motionforge/web/looks](motionforge/web/looks) is all that a new one needs.

| File | Holds |
|---|---|
| look.json | Title, 2D or 3D, what it shows, duration, source with license, and `props`. Every setting has a type, a default and limits. The core checks a layer against them, and agents read them through list_looks |
| scene.html | The page. It loads `/base.js`, reads `LOOK.props`, `LOOK.tall`, `LOOK.width` and `LOOK.height`, and defines `window.draw(seconds)`. It may define `window.ready` as a promise |
| still.jpg | 480 × 270 pixels for the gallery |

- The page always measures 1920 × 1080 or 1080 × 1920 CSS pixels, whatever the output size. It must work in both shapes.
- `draw` depends on nothing but its argument. No `Math.random`, no `Date`, no CSS animation, and nothing kept from the frame before. A style that has to remember something works it out again from the start.
- `duration` is the moment when everything has been shown. With `endless` the page draws up to 60 seconds. A setting called `seconds`, or `pace` with the names of a number and a list, makes the duration follow the content.
- [film.js](motionforge/web/craft/film.js) is the camera of the 3D styles. One picture is the mean of about 30 quick ones, each with its own place inside the pixel, point on the lamp, piece of the sky, spot in the lens and moment of the open shutter. That gives smooth edges, soft shadows, dark corners, blur of depth and blur of motion at once. [moves.js](motionforge/web/craft/moves.js) has easing, springs and repeatable chance for flat styles.
- [physics.js](motionforge/web/craft/physics.js) lets balls fall, bump, pile up and break apart. The whole course runs once when the page opens, in equal steps and without chance, and is kept on a tape that tells where everything is at any moment. 1,400 marbles take about two seconds. `marble_art` runs it, looks where every marble comes to rest, and gives each the color of the picture at that place. `press_crush` uses it for the pieces.
- [people.js](motionforge/web/craft/people.js) builds toy people with joints, poses that blend, and faces that act. The faces also fit on other things, such as the vegetables of `sabzi_drama`.
- [lowpoly.js](motionforge/web/craft/lowpoly.js) draws like the first 3D consoles: few lines, corners that snap, textures that slide.
- [coast.json](motionforge/web/craft/coast.json) holds coasts and large lakes without any borders.
- `retired` in look.json takes a style off every list, while projects that hold it still open and render.
- [clock.js](motionforge/web/clock.js) has easing and timelines, `/vendor` has three.js, and `/fonts` has the fonts. Text settings must set Hindi, which a test checks for every style.

Chrome starts without a window, with an empty profile that is deleted afterwards, and without a network. Every request of a page is answered from the project folder or refused, and a refused one stops the render with a message. Pages are part of the program. A scene can only choose one and fill in its settings, so a revision from someone else cannot bring code along.

| Tested | Result |
|---|---|
| All of them in both shapes, drawn forwards, backwards and in two browsers | The same picture. Of 230,400 pixels at most 10 differ by more than 2 of 255 levels |
| 1080p frames on the M2 with 8 GB | 0.1 to 0.8 s, against 2.4 to 23 s in Blender |
| The showcase, 1,590 frames of the first 23 at 1080p | 16 minutes with titles and encoding, 0.60 s per frame. No frame differs from both its neighbors in a way the animation does not explain |

Two causes made pictures differ now and then while the Mac was busy, and both matter for a new style.

- A label was placed by its width before its font had loaded. A page that measures or paints text at the start therefore begins with `await fonts()`, in a script of type module.
- Painted on the graphics chip, the edge of a rounded box came out in one of two ways. The page is therefore painted on the processor, which took no longer. WebGL still uses the graphics chip, so another Mac may differ by a hair.

Why three.js in Chrome, and not another engine without Blender:

| Engine | Strength | Why not here |
|---|---|---|
| Babylon.js | A complete game engine for the web, also in Chrome | Would work as well. three.js is smaller and was already in use |
| WebGPU, in three.js or alone | Newer, with compute shaders | The styles use WebGL shaders and gain little. [Users still report scenes that run slower](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904) |
| Godot | Free, light, and [writes movies without dropping frames](https://docs.godotengine.org/en/stable/tutorials/animation/creating_movies.html) | Another program to install, with its own scenes and scripting. The best choice for a whole game world |
| Unreal, Unity | The best real-time light | Large programs with accounts and license terms. Unreal [asks for at least 16 GB of memory on a Mac](https://dev.epicgames.com/documentation/en-us/unreal-engine/macos-development-requirements-for-unreal-engine) |
| Filament, RealityKit | Physically based light in a small library | A native program to build and maintain, and few ready scenes. Apple's older SceneKit [gets only critical fixes](https://developer.apple.com/videos/play/wwdc2025/288/) |
| Writing one | Full control | Months of work for less |

**What to build next, in order of value**

1. One project that keeps a landscape and a portrait layout side by side. Today each shape is its own project or branch.
2. More clips, such as sit, point and jump. Every character gains them at once.
3. Facial expressions, such as happy, sad and surprised, that combine with speech.
4. Pip and imported characters inside the 3D styles, so that they perform without Blender.
5. Linear-light compositing with half-float passes.

Delay a custom GPU renderer and distributed infrastructure until profiling identifies a specific need.
