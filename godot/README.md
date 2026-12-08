# ArenaHub Penalty 3D

A playable 3D penalty-shootout graybox built with Godot 4. This is the first
native game prototype for the ArenaHub multi-game app.

The project is intentionally self-contained: the pitch, goal, net, ball,
striker, goalkeeper and UI are created procedurally, so there are no external
models or textures to import before running it.

## Run it

1. Install **Godot 4.3 or newer** from <https://godotengine.org/download>.
2. Open the Godot Project Manager.
3. Choose **Import** and select `godot/project.godot`.
4. Open the project and press **F5**.

The main scene is `scenes/main.tscn`.

## Controls

### Touch or mouse

- Drag anywhere on the pitch to aim.
- Drag farther from the starting point for more power.
- Release to shoot.
- Tap **Next kick** after the result.

### Keyboard

- Arrow keys: aim.
- Hold **Space**: charge power.
- Release **Space**: shoot.
- **Enter**: next kick after a result.
- **R**: reset the match score.

## What is included

- 3D pitch with markings, mowing stripes, stands and advertising board
- Goal frame and procedural net
- Ball with a visible flight arc
- Procedural goalkeeper with idle and dive animation
- Procedural striker silhouette
- Aim marker and trajectory preview
- Power meter
- Goal, save, miss and woodwork results
- Score and goals-per-shots tracking
- Mobile-friendly touch controls
- Compatibility renderer configuration for Android and web

## Android export

1. In Godot, open **Editor > Manage Export Templates** and install the export
   templates for your Godot version.
2. Install a JDK and the Android SDK, then set their paths under
   **Editor > Settings > Export > Android**.
3. Open **Project > Export > Add Preset > Android**.
4. Enable the ARM64 architecture.
5. For local testing, export a debug APK. For Play Store publishing, create a
   release keystore and configure the release fields first.
6. Connect an Android phone with USB debugging enabled, or install the APK on
   a device/emulator.

iOS publishing later requires macOS and Xcode. The same Godot project can be
exported to web and desktop as well.

## Project map

```text
godot/
├── project.godot          # Godot project and renderer settings
├── icon.svg               # Application icon
├── scenes/
│   └── main.tscn          # Main scene, camera, lighting and UI buttons
└── scripts/
    ├── main.gd            # Pitch, goal, ball, aiming, shooting and scoring
    └── keeper.gd          # Procedural goalkeeper and dive animation
```

## Next development steps

1. Replace the graybox characters and stadium with licensed GLB models.
2. Add PBR materials, normal maps and a realistic grass shader.
3. Add rigged striker and goalkeeper animations.
4. Add ball physics, net deformation and goal/post collision sounds.
5. Add stadium ambience, crowd audio and a replay camera.
6. Connect shot intents and results to the existing ArenaHub room API.
7. Add room joining, match setup, rematches and wallet rewards.

The current prototype is single-player. Match results are local to the scene;
the existing Next.js/Supabase backend remains the future source of truth for
online matches and credits.
