(() => {
  'use strict';

  const AUDIO_EXT = /\.(mp3|flac|wav|m4a|aac|ogg|opus|wma)$/i;
  const DB_NAME = 'ytm-local-music';
  const STORE = 'handles';
  const HANDLE_KEY = 'root-folder';

  let dirHandle = null;
  let tracks = [];
  let currentIndex = -1;
  let audio = new Audio();
  audio.preload = 'metadata';

  // ---------------- IndexedDB helpers (persist the folder handle) ----------------
  function idbOpen() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbSet(key, val) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbGet(key) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // ---------------- Icons ----------------
  const ICONS = {
    folder: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H2v16h20V6H12l-2-2z"/></svg>`,
    music: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M9 17V5l12-2v12"/><circle cx="6" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="15" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
    play: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`,
    playLg: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`,
    pause: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>`,
    prev: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>`,
    next: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 6l8.5 6L6 18z"/></svg>`,
    close: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M18.3 5.7L12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7l-1.4-1.4L9.2 12 2.9 5.7l1.4-1.4L10.6 10.6l6.3-6.3z"/></svg>`,
    note: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M9 17V5l12-2v12"/><circle cx="6" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="15" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
    download: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 19h16"/></svg>`,
    volume: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M5 9v6h4l5 5V4L9 9H5z"/></svg>`,
    volumeMute: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M5 9v6h4l5 5V4L9 9H5z"/><line x1="16" y1="9" x2="21" y2="14" stroke="currentColor" stroke-width="2"/><line x1="21" y1="9" x2="16" y2="14" stroke="currentColor" stroke-width="2"/></svg>`,
    expand: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`,
    collapse: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>`
  };

  // Central place to swap the app's logo glyph — change this one line to
  // point at a different ICONS entry (or your own inline SVG string).
  const LOGO = ICONS.download;

  // ---------------- Folder scanning ----------------
  const COVER_FILE_NAMES = /^(cover|folder|front|albumart)\.(jpe?g|png|webp)$/i;
  const folderCoverUrlCache = new Map(); // FileSystemFileHandle -> object URL | null

  async function scanDirectory(handle, path = '') {
    let found = [];
    const entries = [];
    for await (const entry of handle.values()) entries.push(entry);

    let localCoverHandle = null;
    for (const entry of entries) {
      if (entry.kind === 'file' && COVER_FILE_NAMES.test(entry.name)) {
        localCoverHandle = entry;
        break;
      }
    }

    for (const entry of entries) {
      if (entry.kind === 'file' && AUDIO_EXT.test(entry.name)) {
        found.push({
          name: entry.name,
          handle: entry,
          path: path + entry.name,
          folderCoverHandle: localCoverHandle,
        });
      } else if (entry.kind === 'directory') {
        try {
          const sub = await scanDirectory(entry, path + entry.name + '/');
          found = found.concat(sub);
        } catch (e) { /* skip unreadable subfolder */ }
      }
    }
    return found;
  }

  // Resolves a track's cover art: prefers a cover/folder image in the same
  // directory, falls back to embedded ID3v2 APIC art extracted from the
  // file itself. Result is cached on the track object.
  async function resolveTrackCoverUrl(track) {
    if (track.coverUrl !== undefined) return track.coverUrl;

    if (track.folderCoverHandle) {
      if (folderCoverUrlCache.has(track.folderCoverHandle)) {
        const cached = folderCoverUrlCache.get(track.folderCoverHandle);
        if (cached) { track.coverUrl = cached; return cached; }
      } else {
        try {
          const file = await track.folderCoverHandle.getFile();
          const url = URL.createObjectURL(file);
          folderCoverUrlCache.set(track.folderCoverHandle, url);
          track.coverUrl = url;
          return url;
        } catch (e) {
          folderCoverUrlCache.set(track.folderCoverHandle, null);
        }
      }
    }

    try {
      const file = await track.handle.getFile();
      const url = await extractId3Cover(file);
      track.coverUrl = url || null;
      return track.coverUrl;
    } catch (e) {
      track.coverUrl = null;
      return null;
    }
  }

  // Minimal ID3v2 APIC (embedded picture) extractor — reads just the tag
  // header from the front of the file, no external library needed.
  function synchsafeToInt(b) {
    return ((b[0] & 0x7f) << 21) | ((b[1] & 0x7f) << 14) | ((b[2] & 0x7f) << 7) | (b[3] & 0x7f);
  }
  function beIntToInt(b) {
    return (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3];
  }
  async function extractId3Cover(file) {
    try {
      const headerBuf = new Uint8Array(await file.slice(0, 10).arrayBuffer());
      if (headerBuf[0] !== 0x49 || headerBuf[1] !== 0x44 || headerBuf[2] !== 0x33) return null; // no "ID3"
      const version = headerBuf[3];
      const flags = headerBuf[5];
      const unsynchronised = (flags & 0x80) !== 0;
      const hasExtendedHeader = (flags & 0x40) !== 0;
      const tagSize = synchsafeToInt(headerBuf.slice(6, 10));

      let data = new Uint8Array(await file.slice(10, 10 + tagSize).arrayBuffer());

      // Whole-tag unsynchronisation: every 0xFF 0x00 pair was inserted to
      // avoid accidental MPEG sync signals — strip the inserted 0x00 back out
      // before parsing frame headers, or every offset past the first hit is wrong.
      if (unsynchronised) {
        const out = new Uint8Array(data.length);
        let j = 0;
        for (let i = 0; i < data.length; i++) {
          out[j++] = data[i];
          if (data[i] === 0xff && data[i + 1] === 0x00) i++;
        }
        data = out.slice(0, j);
      }

      let offset = 0;
      if (hasExtendedHeader) {
        const extSize = version >= 4 ? synchsafeToInt(data.slice(0, 4)) : beIntToInt(data.slice(0, 4));
        offset = version >= 4 ? extSize : extSize + 4;
      }

      while (offset < data.length - 10) {
        const frameId = String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3]);
        if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;
        const sizeBytes = data.slice(offset + 4, offset + 8);
        const frameSize = version >= 4 ? synchsafeToInt(sizeBytes) : beIntToInt(sizeBytes);
        const frameStart = offset + 10;
        if (frameSize <= 0 || frameStart + frameSize > data.length) break;

        if (frameId === 'APIC') {
          const frame = data.slice(frameStart, frameStart + frameSize);
          let p = 0;
          const textEncoding = frame[p]; p += 1;
          let mimeEnd = p;
          while (mimeEnd < frame.length && frame[mimeEnd] !== 0) mimeEnd++;
          const mimeType = new TextDecoder('latin1').decode(frame.slice(p, mimeEnd)) || 'image/jpeg';
          p = mimeEnd + 1;
          p += 1; // picture type byte
          if (textEncoding === 1 || textEncoding === 2) {
            while (p < frame.length - 1 && !(frame[p] === 0 && frame[p + 1] === 0)) p += 2;
            p += 2;
          } else {
            while (p < frame.length && frame[p] !== 0) p++;
            p += 1;
          }
          const pictureData = frame.slice(p);
          if (pictureData.length === 0) return null;
          return URL.createObjectURL(new Blob([pictureData], { type: mimeType }));
        }
        offset = frameStart + frameSize;
      }
      return null;
    } catch (e) {
      console.warn('Local Music: ID3 cover extraction failed', e);
      return null;
    }
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  // ---------------- Build UI shell ----------------
  // Best-effort: try to also drop an entry into YT Music's real sidebar.
  // Wrapped defensively since YT's internal DOM structure can change without notice.
  function tryInjectSidebar() {
    try {
      const candidates = document.querySelectorAll(
        'ytmusic-guide-section-renderer #items, tp-yt-paper-listbox#sections'
      );
      candidates.forEach((container) => {
        if (container.querySelector('.lm-sidebar-entry')) return;
        const sibling = container.querySelector(':scope > *');
        const item = document.createElement('div');
        item.className = 'lm-sidebar-entry';
        item.innerHTML = `${LOGO}<span>Local Music</span>`;
        item.addEventListener('click', openPanel);
        container.prepend(item);
        matchSiblingStyle(item, sibling);
      });
    } catch (e) { /* non-fatal, launcher button is the reliable fallback */ }
  }

  // Copies the real sidebar item's actual rendered box (width, padding,
  // font size) onto our injected entry so it lines up pixel-for-pixel with
  // Home / Explore / Library — instead of guessing fixed values that drift
  // out of sync whenever YT tweaks its own layout.
  function matchSiblingStyle(item, sibling) {
    if (!sibling) return;
    try {
      // Prefer the actual visible label's computed style over the outer
      // wrapper's, since text sizing usually lives on an inner span/title.
      const label = sibling.querySelector('yt-formatted-string, .title, span, a') || sibling;
      const labelCs = getComputedStyle(label);
      const boxCs = getComputedStyle(sibling);

      item.style.width = '100%';
      item.style.boxSizing = 'border-box';
      item.style.padding = boxCs.padding !== '0px' ? boxCs.padding : '8px 12px';
      item.style.margin = boxCs.margin;
      item.style.borderRadius = boxCs.borderRadius && boxCs.borderRadius !== '0px' ? boxCs.borderRadius : '8px';

      const textEl = item.querySelector('span');
      if (textEl) {
        textEl.style.fontSize = labelCs.fontSize;
        textEl.style.lineHeight = labelCs.lineHeight;
        textEl.style.fontFamily = labelCs.fontFamily;
      }
      // Bold, as requested — intentionally overrides whatever weight the
      // sibling uses so the entry stands out slightly.
      item.style.fontWeight = '700';
      if (textEl) textEl.style.fontWeight = '700';
    } catch (e) { /* keep the CSS defaults from content.css */ }
  }

  function buildPanel() {
    const panel = document.createElement('div');
    panel.id = 'lm-panel';
    panel.innerHTML = `
      <div class="lm-header">
        <div class="lm-header-left">
          ${LOGO}
          <div>
            <p class="lm-title">Local Music</p>
            <p class="lm-subtitle" id="lm-subtitle">No folder selected</p>
          </div>
        </div>
        <div class="lm-header-actions">
          <button class="lm-btn lm-btn-primary" id="lm-choose-folder">Choose folder</button>
          <button class="lm-btn-icon" id="lm-close">${ICONS.close}</button>
        </div>
      </div>
      <div class="lm-search-wrap">
        <input class="lm-search" id="lm-search" placeholder="Search your local library" />
      </div>
      <div class="lm-body" id="lm-body">
        <div class="lm-empty">
          ${ICONS.note}
          <p>Pick a folder from your computer to start playing your own tracks right here in YT Music.</p>
        </div>
      </div>
    `;
    document.body.appendChild(panel);

    panel.querySelector('#lm-close').addEventListener('click', closePanel);
    panel.querySelector('#lm-choose-folder').addEventListener('click', chooseFolder);
    panel.querySelector('#lm-search').addEventListener('input', (e) => {
      renderTrackList(e.target.value.trim().toLowerCase());
    });
  }

  function buildPlayerBar() {
    const bar = document.createElement('div');
    bar.id = 'lm-player-bar';
    bar.innerHTML = `
      <div class="lm-player-thumb">${ICONS.note}</div>
      <div class="lm-player-meta">
        <div class="lm-player-name" id="lm-player-name">—</div>
        <div class="lm-player-sub" id="lm-player-sub">Local file</div>
      </div>
      <div class="lm-player-center">
        <div class="lm-player-controls">
          <button id="lm-prev" title="Previous">${ICONS.prev}</button>
          <button id="lm-playpause" class="lm-player-play" title="Play/Pause">${ICONS.play}</button>
          <button id="lm-next" title="Next">${ICONS.next}</button>
        </div>
        <div class="lm-progress-row">
          <span class="lm-time" id="lm-cur-time">0:00</span>
          <input type="range" class="lm-progress" id="lm-seek" min="0" max="100" value="0" />
          <span class="lm-time" id="lm-dur-time">0:00</span>
        </div>
      </div>
      <div class="lm-player-right">
        ${ICONS.volume}
        <input type="range" class="lm-volume" id="lm-volume" min="0" max="100" value="80" />
        <button class="lm-btn-icon" id="lm-fullscreen-btn" title="Full screen (F)">${ICONS.expand}</button>
      </div>
    `;
    document.body.appendChild(bar);

    bar.querySelector('#lm-playpause').addEventListener('click', togglePlay);
    bar.querySelector('#lm-prev').addEventListener('click', playPrev);
    bar.querySelector('#lm-next').addEventListener('click', playNext);
    bar.querySelector('#lm-seek').addEventListener('input', (e) => {
      if (audio.duration) audio.currentTime = (e.target.value / 100) * audio.duration;
    });
    bar.querySelector('#lm-volume').addEventListener('input', (e) => {
      audio.volume = e.target.value / 100;
      audio.muted = false;
    });
    bar.querySelector('#lm-fullscreen-btn').addEventListener('click', toggleFullscreen);
    audio.volume = 0.8;
  }

  function buildFullscreenView() {
    const fs = document.createElement('div');
    fs.id = 'lm-fullscreen';
    fs.innerHTML = `
      <canvas id="lm-fs-canvas"></canvas>
      <div class="lm-fs-scrim"></div>
      <button class="lm-btn-icon lm-fs-close" id="lm-fs-close" title="Exit full screen (F / Esc)">${ICONS.collapse}</button>
      <div class="lm-fs-content">
        <div class="lm-fs-art" id="lm-fs-art">${ICONS.note}</div>
        <div class="lm-fs-name" id="lm-fs-name">—</div>
        <div class="lm-fs-sub" id="lm-fs-sub">Local file</div>
        <div class="lm-fs-progress-row">
          <span class="lm-time" id="lm-fs-cur">0:00</span>
          <input type="range" class="lm-progress" id="lm-fs-seek" min="0" max="100" value="0" />
          <span class="lm-time" id="lm-fs-dur">0:00</span>
        </div>
        <div class="lm-fs-controls">
          <button id="lm-fs-prev" title="Previous (F7)">${ICONS.prev}</button>
          <button id="lm-fs-playpause" class="lm-player-play" title="Play/Pause (F8 / Space)">${ICONS.play}</button>
          <button id="lm-fs-next" title="Next (F9)">${ICONS.next}</button>
        </div>
        <div class="lm-fs-hints">Space play/pause · ← → seek · Shift+← Shift+→ track · F10 mute · F11/F12 volume</div>
      </div>
    `;
    document.body.appendChild(fs);

    fs.querySelector('#lm-fs-close').addEventListener('click', toggleFullscreen);
    fs.querySelector('#lm-fs-playpause').addEventListener('click', togglePlay);
    fs.querySelector('#lm-fs-prev').addEventListener('click', playPrev);
    fs.querySelector('#lm-fs-next').addEventListener('click', playNext);
    fs.querySelector('#lm-fs-seek').addEventListener('input', (e) => {
      if (audio.duration) audio.currentTime = (e.target.value / 100) * audio.duration;
    });
  }

  let fsAnimHandle = null;
  let fsPalette = [{ r: 255, g: 0, b: 0 }, { r: 20, g: 20, b: 20 }, { r: 80, g: 0, b: 40 }];
  let fsBlobs = [];

  function initFsBlobs() {
    fsBlobs = fsPalette.map((c, i) => ({
      color: c,
      x: 0.2 + 0.6 * ((i * 0.37) % 1),
      y: 0.2 + 0.6 * ((i * 0.61) % 1),
      vx: (Math.random() - 0.5) * 0.0009,
      vy: (Math.random() - 0.5) * 0.0009,
      r: 0.35 + Math.random() * 0.2,
    }));
  }

  function runFsBackground() {
    const canvas = document.getElementById('lm-fs-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    function frame() {
      const w = canvas.width, h = canvas.height;
      ctx.fillStyle = '#030303';
      ctx.fillRect(0, 0, w, h);
      ctx.filter = 'blur(90px)';
      fsBlobs.forEach((b) => {
        b.x += b.vx; b.y += b.vy;
        if (b.x < 0.05 || b.x > 0.95) b.vx *= -1;
        if (b.y < 0.05 || b.y > 0.95) b.vy *= -1;
        const grad = ctx.createRadialGradient(
          b.x * w, b.y * h, 0,
          b.x * w, b.y * h, b.r * Math.max(w, h)
        );
        grad.addColorStop(0, `rgba(${b.color.r},${b.color.g},${b.color.b},0.55)`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      });
      ctx.filter = 'none';
      fsAnimHandle = requestAnimationFrame(frame);
    }
    frame();
  }

  function stopFsBackground() {
    if (fsAnimHandle) cancelAnimationFrame(fsAnimHandle);
    fsAnimHandle = null;
  }

  // Samples a small downscaled copy of the cover art to build a handful of
  // ambient palette colors — this drives the fullscreen background, giving
  // a "shader" feel that's actually derived from the artwork on screen.
  async function extractPalette(imageUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const size = 24;
          const c = document.createElement('canvas');
          c.width = size; c.height = size;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, size, size);
          const data = ctx.getImageData(0, 0, size, size).data;
          const buckets = new Map();
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
            if (a < 100) continue;
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            if (max < 25 || min > 235) continue; // skip near-black / near-white
            const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
            const entry = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
            entry.r += r; entry.g += g; entry.b += b; entry.n += 1;
            buckets.set(key, entry);
          }
          const sorted = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 3);
          const palette = sorted.map((e) => ({
            r: Math.round(e.r / e.n), g: Math.round(e.g / e.n), b: Math.round(e.b / e.n),
          }));
          resolve(palette.length ? palette : null);
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = imageUrl;
    });
  }

  async function updateFullscreenTrack(track) {
    document.getElementById('lm-fs-name').textContent = track.name.replace(AUDIO_EXT, '');
    document.getElementById('lm-fs-sub').textContent = track.path;
    const art = document.getElementById('lm-fs-art');
    art.innerHTML = ICONS.note;

    const url = await resolveTrackCoverUrl(track);
    if (currentIndex !== tracks.indexOf(track)) return; // track changed again while we awaited
    if (url) {
      art.innerHTML = `<img src="${url}" alt="" />`;
      const palette = await extractPalette(url);
      if (palette && currentIndex === tracks.indexOf(track)) {
        fsPalette = palette;
        initFsBlobs();
      }
    } else {
      fsPalette = [{ r: 40, g: 40, b: 40 }, { r: 15, g: 15, b: 15 }, { r: 60, g: 60, b: 60 }];
      initFsBlobs();
    }
  }

  function toggleFullscreen() {
    const fs = document.getElementById('lm-fullscreen');
    const isOpen = fs.classList.contains('lm-open');
    if (isOpen) {
      fs.classList.remove('lm-open');
      stopFsBackground();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } else {
      if (currentIndex < 0) return; // nothing playing yet
      fs.classList.add('lm-open');
      initFsBlobs();
      runFsBackground();
      updateFullscreenTrack(tracks[currentIndex]);
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }

  // ---------------- Media Session (routes Mac hardware media keys: F7/F8/F9) ----------------
  function setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', () => { pauseYouTubeVideo(); audio.play(); });
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', playPrev);
    navigator.mediaSession.setActionHandler('nexttrack', playNext);
    navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-5));
    navigator.mediaSession.setActionHandler('seekforward', () => seekBy(5));
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.seekTime != null) audio.currentTime = details.seekTime;
    });
  }

  function updateMediaSessionMetadata(track, coverUrl) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.name.replace(AUDIO_EXT, ''),
      artist: track.path,
      album: 'Local Music',
      artwork: coverUrl ? [{ src: coverUrl, sizes: '512x512', type: 'image/jpeg' }] : [],
    });
    navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
  }

  // ---------------- Volume / seek helpers ----------------
  function seekBy(delta) {
    if (!audio.duration) return;
    audio.currentTime = Math.min(Math.max(audio.currentTime + delta, 0), audio.duration);
  }
  function adjustVolume(delta) {
    audio.muted = false;
    audio.volume = Math.min(Math.max(audio.volume + delta, 0), 1);
    const slider = document.getElementById('lm-volume');
    if (slider) slider.value = Math.round(audio.volume * 100);
  }
  function toggleMute() {
    audio.muted = !audio.muted;
  }

  // ---------------- Keyboard shortcuts ----------------
  function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return; // don't hijack typing (e.g. the search box)
      if (currentIndex < 0 && !['f'].includes(e.key.toLowerCase())) return; // nothing loaded yet

      switch (e.key) {
        case ' ':
          e.preventDefault(); togglePlay(); break;
        case 'ArrowRight':
          if (e.shiftKey) { playNext(); } else { seekBy(5); }
          e.preventDefault(); break;
        case 'ArrowLeft':
          if (e.shiftKey) { playPrev(); } else { seekBy(-5); }
          e.preventDefault(); break;
        case 'f': case 'F':
          e.preventDefault(); toggleFullscreen(); break;
        case 'Escape':
          if (document.getElementById('lm-fullscreen').classList.contains('lm-open')) toggleFullscreen();
          break;
        // Mac hardware media keys normally route through the Media Session API above,
        // not through keydown — these cover keyboards/OS setups where F7-F9 send plain
        // function-key events instead (e.g. "use F1/F2 as standard function keys" is on).
        case 'F7':
          e.preventDefault(); playPrev(); break;
        case 'F8':
          e.preventDefault(); togglePlay(); break;
        case 'F9':
          e.preventDefault(); playNext(); break;
        // F10/F11/F12: best-effort only. Browsers reserve F11 (fullscreen) and F12
        // (DevTools) at the browser-chrome level, so those two may never reach this
        // handler depending on your setup — [ ] and M below are the reliable fallback.
        case 'F10':
          e.preventDefault(); toggleMute(); break;
        case 'F11':
          e.preventDefault(); adjustVolume(-0.1); break;
        case 'F12':
          e.preventDefault(); adjustVolume(0.1); break;
        // Guaranteed-to-work fallbacks for volume/mute, since F11/F12 can get eaten by the browser.
        case 'm': case 'M':
          e.preventDefault(); toggleMute(); break;
        case '[':
          e.preventDefault(); adjustVolume(-0.1); break;
        case ']':
          e.preventDefault(); adjustVolume(0.1); break;
      }
    });
  }


  function openPanel() {
    document.getElementById('lm-panel').classList.add('lm-open');
    document.body.style.overflow = 'hidden';
    updatePlayerBarVisibility();
  }
  function closePanel() {
    document.getElementById('lm-panel').classList.remove('lm-open');
    document.body.style.overflow = '';
    updatePlayerBarVisibility(); // hides our bar, leaving YT's own player bar visible again
  }

  // ---------------- Folder selection ----------------
  async function chooseFolder() {
    if (!window.showDirectoryPicker) {
      document.getElementById('lm-subtitle').textContent =
        'Your browser has the folder picker disabled. In Brave: open brave://flags/#file-system-access-api, set it to Enabled, then relaunch.';
      return;
    }
    try {
      const handle = await window.showDirectoryPicker();
      dirHandle = handle;
      await idbSet(HANDLE_KEY, handle);
      await loadLibrary();
    } catch (e) {
      if (e.name === 'AbortError') return; // user cancelled the picker — no-op
      console.error('Local Music: folder picker failed', e);
      document.getElementById('lm-subtitle').textContent =
        `Couldn't open the folder picker (${e.name || 'error'}). See console for details.`;
    }
  }

  async function loadLibrary() {
    if (!dirHandle) return;
    document.getElementById('lm-subtitle').textContent = 'Scanning folder…';
    tracks = await scanDirectory(dirHandle);
    tracks.sort((a, b) => a.path.localeCompare(b.path));
    document.getElementById('lm-subtitle').textContent =
      `${tracks.length} track${tracks.length === 1 ? '' : 's'} · ${dirHandle.name}`;
    renderTrackList('');
  }

  async function tryRestoreFolder() {
    try {
      const handle = await idbGet(HANDLE_KEY);
      if (!handle) return;
      const perm = await handle.queryPermission({ mode: 'read' });
      if (perm === 'granted') {
        dirHandle = handle;
        await loadLibrary();
      } else {
        // Needs a user gesture to re-grant — show a reconnect prompt instead of auto-loading.
        document.getElementById('lm-subtitle').textContent = `Previously used: ${handle.name} — click "Choose folder" to reconnect`;
      }
    } catch (e) { /* no stored handle yet */ }
  }

  // ---------------- Track list rendering ----------------
  function renderTrackList(filter) {
    const body = document.getElementById('lm-body');
    const filtered = tracks.filter((t) => !filter || t.name.toLowerCase().includes(filter));

    if (tracks.length === 0) {
      body.innerHTML = `<div class="lm-empty">${ICONS.note}<p>No folder selected yet. Click "Choose folder" above to pick your music library.</p></div>`;
      return;
    }
    if (filtered.length === 0) {
      body.innerHTML = `<div class="lm-empty">${ICONS.note}<p>No tracks match "${filter}".</p></div>`;
      return;
    }

    body.innerHTML = '';
    filtered.forEach((track) => {
      const globalIndex = tracks.indexOf(track);
      const row = document.createElement('div');
      row.className = 'lm-track-row' + (globalIndex === currentIndex ? ' lm-playing' : '');
      row.innerHTML = `
        <span class="lm-track-index">${globalIndex + 1}</span>
        <span class="lm-track-play-icon">${ICONS.play}</span>
        <div class="lm-track-thumb">${ICONS.note}</div>
        <div class="lm-track-info">
          <div class="lm-track-name">${escapeHtml(track.name.replace(AUDIO_EXT, ''))}</div>
          <div class="lm-track-path">${escapeHtml(track.path)}</div>
        </div>
        <span class="lm-track-duration"></span>
      `;
      row.addEventListener('click', () => playTrackAt(globalIndex));
      body.appendChild(row);

      resolveTrackCoverUrl(track).then((url) => {
        if (!url) return;
        const thumb = row.querySelector('.lm-track-thumb');
        if (thumb) thumb.innerHTML = `<img src="${url}" alt="" />`;
      });
    });
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ---------------- Playback ----------------
  async function playTrackAt(index) {
    if (index < 0 || index >= tracks.length) return;
    currentIndex = index;
    const track = tracks[index];
    try {
      const file = await track.handle.getFile();
      const url = URL.createObjectURL(file);
      audio.src = url;
      pauseYouTubeVideo();
      await audio.play();
      updatePlayerMeta(track);
      renderTrackList(document.getElementById('lm-search').value.trim().toLowerCase());
    } catch (e) {
      console.warn('Local Music: could not play file', e);
    }
  }

  function updatePlayerMeta(track) {
    document.getElementById('lm-player-name').textContent = track.name.replace(AUDIO_EXT, '');
    document.getElementById('lm-player-sub').textContent = track.path;
    const thumb = document.querySelector('.lm-player-thumb');
    thumb.innerHTML = ICONS.note;
    resolveTrackCoverUrl(track).then((url) => {
      if (currentIndex !== tracks.indexOf(track)) return;
      if (url) thumb.innerHTML = `<img src="${url}" alt="" />`;
      updateMediaSessionMetadata(track, url);
    });
    if (document.getElementById('lm-fullscreen').classList.contains('lm-open')) {
      updateFullscreenTrack(track);
    }
  }

  function showPlayerBar(visible) {
    document.getElementById('lm-player-bar').classList.toggle('lm-visible', visible);
  }

  // Single source of truth: the bar only ever shows while the Local Music
  // panel is open AND a track is actually playing. Closing the panel — or
  // pausing — removes it immediately so YT Music's own bar isn't covered.
  function updatePlayerBarVisibility() {
    const panelOpen = document.getElementById('lm-panel').classList.contains('lm-open');
    showPlayerBar(panelOpen && !audio.paused && !!audio.src);
  }

  function togglePlay() {
    if (!audio.src) return;
    if (audio.paused) {
      pauseYouTubeVideo();
      audio.play();
    } else {
      audio.pause();
    }
  }

  function playNext() {
    if (currentIndex + 1 < tracks.length) playTrackAt(currentIndex + 1);
  }
  function playPrev() {
    if (currentIndex > 0) playTrackAt(currentIndex - 1);
  }

  function pauseYouTubeVideo() {
    const v = document.querySelector('video');
    if (v && !v.paused) v.pause();
  }

  // Keep our own player paused if the user starts playing something on YT Music itself.
  function watchYouTubePlayer() {
    document.addEventListener('play', (e) => {
      if (e.target instanceof HTMLVideoElement && !audio.paused) {
        audio.pause();
      }
    }, true);
  }

  // ---------------- Audio element event wiring ----------------
  function wireAudioEvents() {
    const playBtn = () => document.getElementById('lm-playpause');
    const fsPlayBtn = () => document.getElementById('lm-fs-playpause');

    audio.addEventListener('play', () => {
      playBtn().innerHTML = ICONS.pause;
      if (fsPlayBtn()) fsPlayBtn().innerHTML = ICONS.pause;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      updatePlayerBarVisibility();
    });
    audio.addEventListener('pause', () => {
      playBtn().innerHTML = ICONS.play;
      if (fsPlayBtn()) fsPlayBtn().innerHTML = ICONS.play;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      updatePlayerBarVisibility();
    });
    audio.addEventListener('ended', () => { playNext(); });
    audio.addEventListener('timeupdate', () => {
      if (!audio.duration) return;
      document.getElementById('lm-cur-time').textContent = fmtTime(audio.currentTime);
      document.getElementById('lm-seek').value = (audio.currentTime / audio.duration) * 100;
      const fsCur = document.getElementById('lm-fs-cur');
      const fsSeek = document.getElementById('lm-fs-seek');
      if (fsCur) fsCur.textContent = fmtTime(audio.currentTime);
      if (fsSeek) fsSeek.value = (audio.currentTime / audio.duration) * 100;
    });
    audio.addEventListener('loadedmetadata', () => {
      document.getElementById('lm-dur-time').textContent = fmtTime(audio.duration);
      const fsDur = document.getElementById('lm-fs-dur');
      if (fsDur) fsDur.textContent = fmtTime(audio.duration);
    });
    audio.addEventListener('volumechange', () => {
      const icon = document.querySelector('#lm-player-bar .lm-player-right svg');
      if (icon) icon.outerHTML = audio.muted || audio.volume === 0 ? ICONS.volumeMute : ICONS.volume;
    });
  }

  // ---------------- Boot ----------------
  function init() {
    buildPanel();
    buildPlayerBar();
    buildFullscreenView();
    wireAudioEvents();
    watchYouTubePlayer();
    setupMediaSession();
    setupKeyboardShortcuts();
    if (!window.showDirectoryPicker) {
      document.getElementById('lm-subtitle').textContent =
        'Folder picker is disabled in this browser. In Brave: brave://flags/#file-system-access-api → Enabled → relaunch.';
    } else {
      tryRestoreFolder();
    }

    // YT Music is a heavy SPA — keep trying to slot into the real sidebar
    // as it re-renders, without ever depending on it for core functionality.
    const observer = new MutationObserver(() => tryInjectSidebar());
    observer.observe(document.body, { childList: true, subtree: true });
    tryInjectSidebar();
  }

  function boot() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  // Respect the popup's on/off toggle. Defaults to enabled if nothing is
  // stored yet (fresh install). If the extension is switched off, this
  // page simply never injects anything — no panel, no sidebar entry, no
  // player bar, no keyboard shortcuts.
  try {
    chrome.storage.local.get(['lmEnabled'], (result) => {
      if (result.lmEnabled !== false) boot();
    });
  } catch (e) {
    boot(); // storage unavailable for some reason — fail open rather than silently doing nothing
  }
})();
