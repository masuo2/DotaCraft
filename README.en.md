<p align="center"><img src="docs/logo.svg" width="140" alt="DotaCraft logo"></p>

<h1 align="center">DotaCraft — Dota 2 mod editor and skin maker</h1>

<p align="center">A Dota 2 mod editor for Windows: icons, portraits, voice lines, sounds, menu background and 3D models.<br>Make your own Dota 2 skins and mods: edit everything in your browser and export a VPK.</p>

<p align="center"><b><a href="https://github.com/masuo2/DotaCraft/releases/latest">Download</a></b> · <a href="https://masuo2.github.io/DotaCraft/en/">Website</a> · <a href="docs/guide.md">Guide (Ukrainian)</a> · <a href="README.md">Українська</a></p>

> [!IMPORTANT]
> **Unpack the archive first, or DotaCraft will not start.** Right-click the ZIP → “Extract All”, open the unpacked folder and run `DotaCraft.cmd` there. It does not work from inside the archive.

![A custom model in place of Axe](docs/replaced.png)

## Features

- **Item and ability icons:** tinting, effects, layers, pixel drawing, PNG import.
- **Heroes:** three portraits, main voice lines and ability sounds. Record with a microphone or import audio.
- **Kill streaks and announcer:** your own First Blood, Rampage and other lines, for the default and extra announcer packs.
- **Main menu:** your own photo, GIF or video, and hidden event banners.
- **Your model instead of a hero:** put your `.glb` in a hero's place and it moves with the hero's animations. An anime `.vrm` or a Mixamo model snaps to the hero's bones by itself. A ready-made anime skin for Huskar is included.
- **3D workshop:** add shapes or your own model to hero items, move, rotate, paint, and hide the original.
- **Bones and shape:** open your model (`.glb`, `.vrm`, `.fbx`), see its bones, add new ones or create a human skeleton, paint weights and sculpt the shape.
- **Hero creatures:** Broodmother's spiderlings, Invoker's and Brewmaster's spirits, Beastmaster's boar, hawk and Thunderhide, Lone Druid's bear and others can use your model too.
- **VPK import:** open a finished mod as a project, see everything inside and change its icons, portraits and sounds.
- **Projects:** separate sets of edits, export to and import from a `.dotacraft` file.
- **Cursors:** image and click point, exported as a separate ZIP.
- **Three interface languages:** English, Ukrainian and Russian. The switch is in the top right corner.

Everything runs on your computer at 127.0.0.1. The original game files are not changed.

## Getting started

You need Windows 10 or 11 and Dota 2 on Steam.

1. Download the ZIP from the [releases page](https://github.com/masuo2/DotaCraft/releases/latest) and **unpack the whole archive**: right-click → “Extract All”.
2. Run `DotaCraft.cmd` in the unpacked folder. The first launch downloads the tools you are missing (up to 200 MB) and opens the editor.
3. If a Steam window opens, enable **Dota 2 Workshop Tools DLC** in the DLC tab of Dota 2 properties. The editor runs without it but cannot build a VPK.
4. Pick a section, change something, add it to the mod and build the VPK.

Keep the server window open while you use the editor. If the browser does not open, go to <http://127.0.0.1:4176>.

The tools are Node.js, Source2Viewer and FFmpeg. They come from their official sources, are checked by SHA-256 and are stored in `%LOCALAPPDATA%\DotaCraft\tools`. No administrator rights are needed.

## Installing a mod

1. Close Dota 2.
2. Add the VPK to [Dota 2 Mod Manager](https://github.com/dota2modmanager/dota2-mod-manager) under My mods.
3. Start the game. Only you see and hear the changes.

## Limits

- Before replacing a hero with your own model, take off all of the hero's cosmetics, or the model may disappear. Enigma, Morphling and Io cannot be replaced this way.
- Projects live in your browser profile. Export the important ones to a file.
- A mod may need rebuilding after a Dota 2 update.
- Mods change game client files. Use them at your own risk.

## Tests

```powershell
npm run test:unit
```

These need neither Dota 2 nor the internet. `npm test` also opens the editor in a hidden Chrome and builds test VPKs.

## Licence

The code is under the [MIT licence](LICENSE). It does not cover Dota 2 assets, including images in the screenshots.

DotaCraft is an unofficial project and is not affiliated with Valve. Dota 2 is a trademark of Valve Corporation.
