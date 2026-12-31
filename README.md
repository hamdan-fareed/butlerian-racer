# Butlerian Racer

A pixel and ASCII spaceship racer for desktop browsers. Six ships, six zones, and no brakes.

## Controls

| Key | What it does |
|---|---|
| A and D, or the arrow keys | Steer |
| Shift | Burn nitro |
| Space | Hop over anything low |
| Esc | Pause |
| R | Start over (while paused, or any time in Time Trial) |
| M, C, S | Mode, ship, settings |

## Run it on your own computer

1. Install Node.js, version 20 or newer, from https://nodejs.org (choose the one marked LTS).
2. Open Terminal and go to the game's folder: type `cd`, a space, drag the folder onto the window, and press Return.
3. The first time only, type `npm install` and press Return.
4. Type `npm run dev` and press Return.
5. Open http://localhost:5173 in Safari or Chrome.

To stop it, press Control and C in Terminal.

## Put it online with GitHub Pages

1. Create a new public repository on https://github.com/new. Do not add a README there.
2. In the repository, open Settings, then Pages. Under "Source", choose "GitHub Actions".
3. In Terminal, in the game's folder, run these one at a time, with your own user name and repository name:

   ```
   git init -b main
   git add .
   git commit -m "Butlerian Racer"
   git remote add origin https://github.com/USERNAME/REPOSITORY.git
   git push -u origin main
   ```

4. Open the Actions tab and wait for the green tick, about two minutes.
5. The game is at `https://USERNAME.github.io/REPOSITORY/`.

Every later push to `main` tests the game and publishes it again. If a test fails, the old version stays online.

## Change how it plays

Speeds, handling, nitro, difficulty, unlock order and colours are all in `src/config.ts`. After a change, run `npm test`: it flies hundreds of races to make sure every course can still be passed.

## Add nasheeds

Put the files in `public/audio/nasheeds/` and list their names in `list.json` in the same folder, for example `[{ "file": "first.mp3" }, { "file": "second.mp3" }]`. A switch then appears in Settings. It is off until a player turns it on.

## Credits

Built with [three.js](https://threejs.org) (MIT). Fonts: Jersey 10 and Nunito (SIL Open Font License). Full texts are in `public/licenses.txt`.
