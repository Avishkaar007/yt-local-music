
# Local Music for YT Music

A Brave (Chromium) extension that adds a local music library panel, styled to
match YouTube Music's own dark UI, directly inside music.youtube.com.

## Install (unpacked, for development / personal use)
0. Install the release .zip file
1. Open **brave://extensions**
2. Turn on **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this folder (`yt-music-local`)
5. Go to https://music.youtube.com — you'll see a **"Local Music"** pill
   button floating near the bottom-left of the page.

## Using it

1. Click **Local Music** to open the panel.
2. Click **Choose folder** and pick the folder that contains your music
   (subfolders are scanned too).
3. Click any track to play it. A player bar appears at the bottom, matching
   YT Music's own player styling. It automatically pauses YouTube's own
   playback when you play a local track, and vice versa.
4. Use the search box to filter your library by filename.
5. Click the expand icon in the player bar (or press **F**) for a fullscreen
   "Now Playing" view — big album art, and an animated background whose
   colors are sampled live from the cover art itself.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `←` / `→` | Seek -5s / +5s |
| `Shift+←` / `Shift+→` | Previous / next track |
| `F` | Toggle fullscreen Now Playing view |
| `Esc` | Exit fullscreen |
| `F7` / `F8` / `F9` | Previous / play-pause / next |
| `F10` | Mute |
| `F11` / `F12` | Volume down / up |
| `M` | Mute (reliable fallback) |
| `[` / `]` | Volume down / up (reliable fallback) |

**On macOS, F7/F8/F9 mostly just work already** — those are your keyboard's
hardware media keys, and macOS routes them through the browser's Media
Session API to whichever tab is currently "now playing." This extension
registers itself with that API, so pressing the physical media-key row
controls it directly, even more reliably than a plain keydown listener
would. The `F7`/`F8`/`F9` keydown handlers are a secondary path for setups
where "Use F1, F2, etc. as standard function keys" is turned on in macOS
(in which case those keys send plain function-key events instead of media
key events).

**F11 and F12 are a browser-level exception.** Chromium browsers (Brave
included) reserve F11 for their own fullscreen toggle and F12 for DevTools
*before* the keypress ever reaches a web page — no extension can override
that. The handlers are wired up in case your setup lets them through, but
`M` and `[` `]` are there as guaranteed alternatives for mute/volume.

## About the fullscreen background

Better Lyrics and Better Lyrics Shader don't currently expose a public API
for other extensions to feed them "now playing" data or hook into their
rendering — so rather than reverse-engineering into another extension's
internals (which would be fragile and could break on any update of
theirs), this extension renders its own dynamic background: it samples a
small palette of colors directly out of the currently-playing cover art
and animates soft blurred color blobs behind the album art, similar in
spirit to the "shader" aesthetic.

Supported formats: mp3, flac, wav, m4a, aac, ogg, opus, wma (anything your
browser's `<audio>` element can decode — MP3/AAC/OGG/WAV/FLAC are well
supported in Chromium; some older `.wma` files may not play).

## About folder access & permissions

This uses the browser's native **File System Access API**
(`showDirectoryPicker`) — the only mechanism a Chromium extension has to
read real folders on your computer. A few things follow from that:

- **Nothing is uploaded anywhere.** Files are read locally and played via
  `URL.createObjectURL`; audio never leaves your machine.
- The folder handle is remembered (in the extension's local IndexedDB) so
  you don't have to re-pick it every time you open YT Music.
- Chromium's security model still requires a **user click** to re-confirm
  read access once permission has expired (usually after the browser
  restarts). When that happens you'll see a "click Choose folder to
  reconnect" message instead of the library loading automatically — this
  is a browser-level security decision, not something an extension can
  bypass.

## Notes on the sidebar integration

The floating "Local Music" button is the reliable, permanent entry point —
it doesn't depend on YouTube Music's internal page structure at all. The
extension also *tries* to slot a matching entry into YT Music's real left
sidebar for a more native feel, but that part is best-effort: YouTube
changes its internal component structure fairly often without notice, so
if that specific injection ever silently stops working, the floating
button will still work exactly as before.

## Files

- `manifest.json` — Manifest V3 config, scoped to `music.youtube.com` only
- `content.js` — folder picker, recursive scan, UI, playback logic
- `content.css` — YT Music-matched dark theme styling
- `icons/` — extension toolbar icons

## Turning it on/off

Click the extension's toolbar icon to open a small popup with an on/off
switch. Turning it off and reloading `music.youtube.com` fully restores
YT Music's stock UI — nothing gets injected while it's off.

## Entry point

The **Local Music** entry lives in YT Music's own left sidebar (styled to
match Home/Explore/Library exactly). There's no separate floating button —
just that one entry point.

## The bottom player bar

The local player bar only appears while the **Local Music panel is open
AND a track is playing**. Close the panel, or pause, and the bar
disappears immediately — your normal YT Music player bar underneath is
never covered otherwise.

