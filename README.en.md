<p align="center"><img src="docs/logo.svg" width="140" alt="DotaCraft logo"></p>

<h1 align="center">DotaCraft: Dota 2 mod editor and skin maker</h1>

<p align="center">Change icons, portraits, voice lines, sounds, the menu background and even the heroes themselves.<br>You do it all in the browser and get a ready VPK.</p>

<p align="center"><b><a href="https://github.com/masuo2/DotaCraft/releases/latest">Download</a></b> · <a href="https://masuo2.github.io/DotaCraft/en/">Website</a> · <a href="docs/guide.md">Guide (Ukrainian)</a> · <a href="README.md">Українська</a></p>

> [!IMPORTANT]
> **Unpack the archive first!** Nothing will start from inside the ZIP. Right-click it → “Extract All”, then run `DotaCraft.cmd` from the new folder.

![A custom model in place of Axe](docs/replaced.png)

## What you can do

- **Put your own model in place of a hero.** Drop in a `.glb` or an anime `.vrm` and it runs and fights with the hero's animations. If it has a human skeleton (VRM, Mixamo, Garry's Mod), it snaps to the bones by itself. No model of your own? Pick one of seven in the library.
- **Swap creatures:** Broodmother's spiderlings, Invoker's forge spirits, the Brewmaster spirits, Beastmaster's boar, hawk and dinosaur, Lone Druid's bear and more.
- **Use your own courier, wards, creeps and even Roshan.**
- **Rebuild the map:** click right on it to change the river, ground, trees, towers and the Ancient. You can put your own picture on the river.
- **Recolour a hero's effects.** Pick a colour and all of the hero's spells take it.
- **Dig into the bones.** Open a model, look at its skeleton, add bones, fix the weights or the shape. A bit like Blender, just simpler.
- **Stick things onto hero items:** a cube on an axe, your model instead of a sword, another colour. You can hide the original.
- **Redraw item and ability icons** with colours, effects, layers and pixel drawing, or just use your own PNG.
- **Re-voice a hero, the announcer or First Blood.** Record with a microphone or pick a file.
- **Set your own menu background:** a picture, GIF or video. Event banners can go too.
- **Change hero portraits and cursors.** Cursors are saved as a separate ZIP.
- **Open someone's VPK mod,** see what is inside and change what you want.

Your edits live in projects. Save one to a file, move it to another PC or send it to a friend with a picture and a description. The interface comes in English, Ukrainian and Russian.

Everything runs on your computer, and your models and recordings are not sent anywhere. DotaCraft does not change the original game files, a mod sits next to them as a separate file. At start it asks GitHub whether there is a new version. To turn that off, add `NO_UPDATE_CHECK="1"` to `.env`.

## Getting started

You need Windows 10 or 11 and Dota 2 on Steam.

1. Get the ZIP from the [releases page](https://github.com/masuo2/DotaCraft/releases/latest) and **unpack it**.
2. Run `DotaCraft.cmd` in the unpacked folder. The first time, it downloads whatever is missing (up to 200 MB) and opens the editor.
3. If a Steam window pops up, go to Dota 2 properties → DLC and tick **Dota 2 Workshop Tools DLC**. The editor opens without it but cannot build a VPK.
4. Change what you like, press “Add to the mod”, then “Build VPK”.

Leave the black window open while you work, the editor runs in it. If the browser does not open, go to <http://127.0.0.1:4176>.

What gets downloaded is Node.js, Source2Viewer and FFmpeg. They come from their official pages, are checked by SHA-256 and sit in `%LOCALAPPDATA%\DotaCraft\tools`. You don't need administrator rights.

## Installing a mod

1. Close Dota.
2. Press “Put into Dota”. The button next to it removes the mod.
3. Start the game. Only you see and hear the mod.

If you use [Dota 2 Mod Manager](https://github.com/dota2modmanager/dota2-mod-manager), press “Build VPK” and add the file under My mods. Do the same if your game is in English and has no mods folder yet.

## Good to know

- Before you replace a hero, take off all of its cosmetics, or your model may disappear.
- Enigma, Morphling and Io can't be replaced completely.
- If another mod already changes the same hero, turn it off. The two will clash.
- A Dota update can break a mod. Open your project and build the VPK again.
- Projects live in the browser. Clear the site data and they are gone, so export the ones you care about.
- Mods change game client files, and Valve promises nothing about them. Use them at your own risk.

## Tests

```powershell
npm run test:unit
```

These are quick and need neither Dota 2 nor the internet. `npm test` runs everything: it also opens the editor in a hidden Chrome and builds test VPKs.

## Licence and credits

The code is [MIT](LICENSE), do what you like with it. That does not cover Dota 2 files or the game art in the screenshots.

Models that come with it:

- **Huskar** (`examples/anime-huskar.glb`): [AvatarSample_D](https://opengameart.org/content/vroid-studio-cc0-models) by VRoid Project, CC0. Pose, bones and texture size changed.
- **Invoker** (`examples/anime-invoker.glb`): [Armoured Maiden](https://sketchfab.com/3d-models/armoured-maiden-3d-preview-for-gmod-fbb1cd1ced12430ba0ee8d67a6d0a7db), made by warpstar, rigged by 8sianDude, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Textures compressed, animation removed. If you share a mod with it, credit the authors.
- **The rest of the library** is downloaded from [OpenGameArt](https://opengameart.org/content/vroid-studio-cc0-models) when you pick a skin. Models by VRoid Project, CC0.

DotaCraft is unofficial and not affiliated with Valve. Dota 2 is a trademark of Valve Corporation.
