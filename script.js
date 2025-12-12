/*
  script.js
  - loads release.json into window.RELEASE_DATA
  - populates page
  - provides a small admin/editor UI (open/close, apply changes, download JSON)
*/

let RELEASE_DATA = null;
let uploadedAudioFile = null; // File object selected in admin
let wavesurfer = null;
let uploadedCoverFile = null;
let compressedCoverDataUrl = null;
let countdownInterval = null;
let uploadedSnippetFile = null;

// snippet player state
let snippetPlaying = false;

function formatTime(sec){
  if (!sec || isNaN(sec)) return '0:00';
  sec = Math.floor(sec);
  const m = Math.floor(sec/60); const s = sec%60; return `${m}:${s.toString().padStart(2,'0')}`;
}

function initWavesurfer(){
  if (!window.WaveSurfer) return;
  if (wavesurfer) return;
  wavesurfer = WaveSurfer.create({
    container: '#waveform',
    waveColor: '#334155',
    progressColor: '#0ea5e9',
    height: 80,
    responsive: true,
    cursorWidth: 1,
    interact: true
  });
  wavesurfer.on('ready', ()=>{
    const dur = wavesurfer.getDuration() || 0;
    const total = $id('total-duration'); if (total) total.textContent = formatTime(dur);
    const btn = $id('play-btn'); if (btn) btn.textContent = 'Play';
  });
  wavesurfer.on('audioprocess', (time)=>{ const cur = $id('current-time'); if (cur) cur.textContent = formatTime(time); });
  wavesurfer.on('finish', ()=>{ const btn = $id('play-btn'); if (btn) btn.textContent = 'Play'; wavesurfer.seekTo(0); });
  // hover tooltip
  const wf = document.getElementById('waveform');
  if (wf){
    const tip = document.createElement('div'); tip.className = 'wave-tooltip hidden'; document.body.appendChild(tip);
    wf.addEventListener('mousemove', (ev)=>{
      if (!wavesurfer) return; const rect = wf.getBoundingClientRect(); const x = ev.clientX - rect.left; const t = (x/rect.width) * (wavesurfer.getDuration()||0); tip.textContent = formatTime(t);
      tip.style.left = (ev.clientX) + 'px'; tip.style.top = (rect.top) + 'px'; tip.classList.remove('hidden');
    });
    wf.addEventListener('mouseleave', ()=>{ tip.classList.add('hidden'); });
    // click-to-seek
    wf.addEventListener('click', (ev)=>{ if (!wavesurfer) return; const rect = wf.getBoundingClientRect(); const x = ev.clientX - rect.left; const t = (x/rect.width); wavesurfer.seekTo(t); });
  }
}

async function loadRelease() {
  try {
    const res = await fetch('release.json');
    if (!res.ok) throw new Error('release.json not found');
    const data = await res.json();
    RELEASE_DATA = data;
    populatePage(data);
    populateAdminForm(data);
  } catch (err) {
    console.error('Failed to load release.json', err);
  }
}

function $id(id){ return document.getElementById(id); }

function populatePage(data){
  if (!$id('artist-name')) return;
  $id('artist-name').textContent = data.artist || '';
  $id('track-title').textContent = data.track || '';
  $id('release-date').textContent = data.releaseDate || '';
  const metaDate = $id('release-date-meta'); if (metaDate) metaDate.textContent = data.releaseDate || '';
  // show/hide release date
  const rdWrap = $id('release-date-wrap'); if (rdWrap) { if (data.releaseDate) rdWrap.classList.remove('hidden'); else rdWrap.classList.add('hidden'); }
  $id('type').textContent = data.type || '';
  const typeMeta = $id('type-meta'); if (typeMeta) typeMeta.textContent = data.type || '';
  $id('genres').textContent = (data.genres || []).join(', ');
  const genresWrap = $id('genres-wrap'); if (genresWrap) { if ((data.genres || []).length) genresWrap.classList.remove('hidden'); else genresWrap.classList.add('hidden'); }
  $id('duration').textContent = data.duration || '';
  const durWrap = $id('duration-wrap'); if (durWrap) { if (data.duration) durWrap.classList.remove('hidden'); else durWrap.classList.add('hidden'); }
  $id('description-text').textContent = data.description || '';

  // producer
  const prodEl = $id('producer-name');
  if (prodEl) prodEl.textContent = data.producer || '—';
  const prodWrap = $id('producer-wrap'); if (prodWrap) { if (data.producer && String(data.producer).trim()) prodWrap.classList.remove('hidden'); else prodWrap.classList.add('hidden'); }

  const img = document.querySelector('#cover-img');
  if (img && data.cover) img.src = data.cover;

  // snippet: set source if present (visibility handled by schedule logic)
  const snippetWrap = $id('snippet-wrap');
  const snippetAudio = $id('snippet-audio');
  if (data.snippet) {
    if (snippetAudio) {
      const src = snippetAudio.querySelector('source'); if (src) src.src = data.snippet; snippetAudio.load();
    }
  }

  // scheduled release handling: if releaseDate (+ optional releaseTime) is in the future, show countdown and hide audio player
  const countdownEl = $id('release-countdown');
  // clear existing countdown
  if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
  const releaseDateStr = data.releaseDate || '';
  const releaseTimeStr = data.releaseTime || '';
  let isScheduled = false;
  if (releaseDateStr) {
    // build ISO-ish datetime; if time missing assume 00:00
    const timePart = releaseTimeStr ? releaseTimeStr : '00:00';
    const dtString = `${releaseDateStr}T${timePart}`;
    const target = new Date(dtString);
    if (!isNaN(target.getTime()) && target > new Date()) {
      isScheduled = true;
      // show countdown
      if (countdownEl) countdownEl.classList.remove('hidden');
      // hide waveform and controls
      const wf = $id('waveform'); if (wf) wf.classList.add('hidden');
      const pc = $id('player-controls'); if (pc) pc.classList.add('hidden');
      const audioEl = $id('fallback-audio'); if (audioEl) audioEl.classList.add('hidden');
      // start interval
      const update = ()=>{
        const now = new Date();
        let diff = Math.max(0, target - now);
        if (diff <= 0) {
          // release moment reached
          clearInterval(countdownInterval); countdownInterval = null;
          if (countdownEl) countdownEl.classList.add('hidden');
          // reveal player and attempt to load audio
          const wf2 = $id('waveform'); if (wf2) wf2.classList.remove('hidden');
          const pc2 = $id('player-controls'); if (pc2) pc2.classList.remove('hidden');
          const audio2 = $id('fallback-audio'); if (audio2) audio2.classList.remove('hidden');
          // hide snippet when full track is released
          const snippetWrap3 = $id('snippet-wrap'); if (snippetWrap3) snippetWrap3.classList.add('hidden');
          // pause/reset snippet player if playing
          const snippetEl2 = $id('snippet-audio'); if (snippetEl2) { try{ snippetEl2.pause(); snippetEl2.currentTime = 0; }catch(e){} }
          const snippetBtn2 = $id('snippet-play'); if (snippetBtn2) snippetBtn2.textContent = 'Play';
          // try to load wavesurfer if applicable
          if (window.WaveSurfer) {
            try { if (uploadedAudioFile && wavesurfer && wavesurfer.loadBlob) wavesurfer.loadBlob(uploadedAudioFile); else if (RELEASE_DATA && RELEASE_DATA.audio && (RELEASE_DATA.audio.startsWith('http')||RELEASE_DATA.audio.startsWith('/')||RELEASE_DATA.audio.startsWith('data:'))) { initWavesurfer(); wavesurfer.load(RELEASE_DATA.audio); } }catch(e){}
          }
        } else {
          const days = Math.floor(diff / (1000*60*60*24)); diff -= days * (1000*60*60*24);
          const hours = Math.floor(diff / (1000*60*60)); diff -= hours * (1000*60*60);
          const mins = Math.floor(diff / (1000*60)); diff -= mins * (1000*60);
          const secs = Math.floor(diff / 1000);
          if (countdownEl) countdownEl.textContent = `До релізу: ${days}д ${hours}г ${mins}хв ${secs}с`;
        }
      };
      update(); countdownInterval = setInterval(update, 1000);
    }
  }

  // if not scheduled, ensure countdown hidden and player visible
  if (!isScheduled) {
    if (countdownEl) countdownEl.classList.add('hidden');
    const wf3 = $id('waveform'); if (wf3) wf3.classList.remove('hidden');
    const pc3 = $id('player-controls'); if (pc3) pc3.classList.remove('hidden');
    const audioEl2 = $id('fallback-audio'); if (audioEl2) audioEl2.classList.remove('hidden');
  }

  const audio = document.getElementById('fallback-audio');
  if (audio && data.audio) {
    const src = audio.querySelector('source');
    if (src) src.src = data.audio;
    audio.load();
    if (window.WaveSurfer) {
      initWavesurfer();
      try{
        // prefer a File object if present (same-session upload)
        if (uploadedAudioFile && wavesurfer.loadBlob) {
          wavesurfer.loadBlob(uploadedAudioFile);
        } else if (typeof data.audio === 'string') {
          // only call load() for http(s), relative or data URLs; skip blob: entries saved in JSON
          if (data.audio.startsWith('http') || data.audio.startsWith('/') || data.audio.startsWith('data:')) {
            wavesurfer.load(data.audio);
          } else if (data.audio.startsWith('blob:')) {
            console.warn('Audio in JSON is a blob URL and cannot be loaded by wavesurfer across sessions. Re-upload the file in admin to preview.');
          }
        }
      }catch(e){}
    }
  }
  // ensure snippet shows only during scheduled countdown
  if (isScheduled) {
    const snippetWrap2 = $id('snippet-wrap'); if (snippetWrap2 && data.snippet) snippetWrap2.classList.remove('hidden');
  } else {
    const snippetWrap2 = $id('snippet-wrap'); if (snippetWrap2) snippetWrap2.classList.add('hidden');
  }

  // update snippet metadata/duration if present and not scheduled
  const snippetEl = $id('snippet-audio');
  const snippetProgress = $id('snippet-progress');
  const snippetPlayBtn = $id('snippet-play');
  const snippetCur = $id('snippet-current-time');
  const snippetTotal = $id('snippet-total-duration');
  if (snippetEl && snippetEl.querySelector('source') && snippetEl.querySelector('source').src) {
    // set handlers to reflect times; if scheduled, we'll show/hide the wrapper elsewhere
    snippetEl.onloadedmetadata = ()=>{
      const d = snippetEl.duration || 0; if (snippetTotal) snippetTotal.textContent = formatTime(d);
      if (snippetProgress) snippetProgress.max = Math.floor(d);
    };
    snippetEl.ontimeupdate = ()=>{
      const t = snippetEl.currentTime || 0; if (snippetCur) snippetCur.textContent = formatTime(t);
      if (snippetProgress) snippetProgress.value = Math.floor(t);
      // update play button text
      if (snippetPlayBtn) snippetPlayBtn.textContent = snippetEl.paused ? 'Play' : 'Pause';
    };
    if (snippetProgress) {
      snippetProgress.addEventListener('input', (e)=>{ if (snippetEl.duration) snippetEl.currentTime = Number(e.target.value); });
    }
  }
  // set initial volume control if present
  const vol = $id('volume-range'); if (vol && wavesurfer) wavesurfer.setVolume(Number(vol.value));

  const platforms = data.platforms || {};
  const platformNames = ['Spotify','YouTube','Apple Music','SoundCloud'];
  platformNames.forEach(name => {
    const el = document.querySelector(`[data-platform="${name}"]`);
    const href = platforms[name] || '';
    if (el) {
      if (href && String(href).trim()) {
        el.href = href;
        el.classList.remove('hidden');
      } else {
        // hide individual platform button when no URL
        el.classList.add('hidden');
      }
    }
  });
  const platformsWrap = $id('platforms-wrap'); if (platformsWrap) {
    const any = platformNames.some(n=> platforms[n] && String(platforms[n]).trim());
    if (any) platformsWrap.classList.remove('hidden'); else platformsWrap.classList.add('hidden');
  }

  // album display: show title as plain metadata if no URL, otherwise show link
  const albumMeta = $id('album-link-meta');
  const albumLink = $id('album-link');
  const albumWrap = $id('album-wrap');
  if (albumMeta) {
    if (data.album && (data.album.title || data.album.url)) {
      const title = data.album.title || '';
      const url = data.album.url || '';
      if (title && !url) {
        albumMeta.textContent = title;
        if (albumLink) albumLink.classList.add('hidden');
        if (albumWrap) albumWrap.classList.remove('hidden');
      } else {
        if (albumLink) {
          albumLink.href = url || '#';
          albumLink.textContent = title ? title : 'Перейти до альбому';
          albumLink.classList.remove('hidden');
          if (albumMeta.firstElementChild !== albumLink) {
            albumMeta.innerHTML = '';
            albumMeta.appendChild(albumLink);
          }
        } else {
          albumMeta.innerHTML = `<a id="album-link" href="${url||'#'}" class="text-slate-200 text-sm">${escapeHtml(title || 'Перейти до альбому')}</a>`;
        }
        if (albumWrap) albumWrap.classList.remove('hidden');
      }
    } else {
      if (albumLink) albumLink.classList.add('hidden');
      if (albumWrap) albumWrap.classList.add('hidden');
      if (!albumMeta.firstElementChild || albumMeta.firstElementChild.id === 'album-link') albumMeta.textContent = '';
    }
  }

  const lyricsWrap = $id('lyrics-wrap');
  if (lyricsWrap) {
    if (data.lyrics && String(data.lyrics).trim().length > 0) {
      lyricsWrap.querySelector('pre').textContent = data.lyrics;
      lyricsWrap.classList.remove('hidden');
    } else {
      lyricsWrap.classList.add('hidden');
    }
  }
}

/* Admin UI */
function populateAdminForm(data){
  const form = $id('admin-form');
  if (!form || !data) return;
  form.artist.value = data.artist || '';
  form.track.value = data.track || '';
  form.producer.value = data.producer || '';
  form.releaseDate.value = data.releaseDate || '';
  form.releaseTime.value = data.releaseTime || '';
  form.type.value = data.type || '';
  form.genres.value = (data.genres || []).join(', ');
  form.duration.value = data.duration || '';
  form.description.value = data.description || '';
  form.audio.value = data.audio || '';
  // clear uploaded file selection
  const fileInput = $id('audio-file-input');
  if (fileInput) { fileInput.value = ''; uploadedAudioFile = null; }
  const fileNameLabel = $id('audio-file-name');
  if (fileNameLabel) fileNameLabel.textContent = data._audioFileName || 'No file';
  const snippetFileInput = $id('snippet-file-input'); if (snippetFileInput) { snippetFileInput.value = ''; uploadedSnippetFile = null; }
  const snippetFileNameLabel = $id('snippet-file-name'); if (snippetFileNameLabel) snippetFileNameLabel.textContent = data._snippetFileName || 'No file';
  form.cover.value = data.cover || '';
  form['snippet'].value = data.snippet || '';
  const adminCover = $id('admin-cover-preview'); if (adminCover) adminCover.src = data.cover || 'assets/cover.svg';
  // reset cover upload tracking
  uploadedCoverFile = null;
  compressedCoverDataUrl = null;
  const coverNameLabel = $id('cover-file-name'); if (coverNameLabel) coverNameLabel.textContent = data._coverFileName || 'No file';
  form.lyrics.value = data.lyrics || '';
  form['album_title'].value = (data.album && data.album.title) || '';
  form['album_url'].value = (data.album && data.album.url) || '';
  // platforms
  const platforms = data.platforms || {};
  form['platform_Spotify'].value = platforms['Spotify'] || '';
  form['platform_YouTube'].value = platforms['YouTube'] || '';
  form['platform_Apple Music'].value = platforms['Apple Music'] || '';
  form['platform_SoundCloud'].value = platforms['SoundCloud'] || '';
  // populate album admin fields (if present)
  if ($id('album-cover-url')) $id('album-cover-url').value = (data.album && data.album.cover) || '';
  if ($id('album_title_admin')) $id('album_title_admin').value = (data.album && data.album.title) || '';
  if ($id('album_artist_admin')) $id('album_artist_admin').value = (data.album && data.album.artist) || data.artist || '';
  if ($id('album_releaseDate_admin')) $id('album_releaseDate_admin').value = (data.album && data.album.releaseDate) || '';
  if (data.album && Array.isArray(data.album.tracks)) populateAlbumEditor(data.album);
}

function applyAdminChanges(){
  const form = $id('admin-form');
  if (!form) return;
  // simple validation
  const errors = [];
  if (!form.artist.value.trim()) errors.push('Artist is required');
  if (!form.track.value.trim()) errors.push('Track is required');
  const dur = form.duration.value.trim(); if (dur && !/^\d{1,2}:\d{2}$/.test(dur)) errors.push('Duration should be mm:ss');
  if (errors.length){ alert('Validation: ' + errors.join('; ')); return; }
  const newData = Object.assign({}, RELEASE_DATA || {});
  newData.artist = form.artist.value;
  newData.track = form.track.value;
  newData.releaseDate = form.releaseDate.value;
  newData.releaseTime = form.releaseTime.value || '';
  newData.type = form.type.value;
  newData.genres = form.genres.value.split(',').map(s=>s.trim()).filter(Boolean);
  newData.duration = form.duration.value;
  newData.snippet = form.snippet.value || '';
  newData.description = form.description.value;
  // prefer uploaded file if present, otherwise use URL field
  if (uploadedAudioFile) {
    const url = URL.createObjectURL(uploadedAudioFile);
    newData.audio = url;
    newData._audioFileName = uploadedAudioFile.name;
  } else {
    newData.audio = form.audio.value;
    delete newData._audioFileName;
  }
  newData.producer = form.producer.value || '';
  const albumTitle = form['album_title'].value.trim();
  const albumUrl = form['album_url'].value.trim();
  if (albumTitle || albumUrl) {
    newData.album = { title: albumTitle, url: albumUrl };
  } else {
    delete newData.album;
  }
  newData.cover = form.cover.value;
  // prefer uploaded/compressed cover if present
  if (compressedCoverDataUrl) {
    newData.cover = compressedCoverDataUrl;
    newData._coverFileName = uploadedCoverFile && uploadedCoverFile.name;
  }
  // prefer uploaded snippet file if present
  if (uploadedSnippetFile) {
    const url = URL.createObjectURL(uploadedSnippetFile);
    newData.snippet = url;
    newData._snippetFileName = uploadedSnippetFile.name;
  }
  newData.lyrics = form.lyrics.value;
  newData.platforms = {
    'Spotify': form['platform_Spotify'].value,
    'YouTube': form['platform_YouTube'].value,
    'Apple Music': form['platform_Apple Music'].value,
    'SoundCloud': form['platform_SoundCloud'].value,
  };
  RELEASE_DATA = newData;
  populatePage(newData);
}

/* Album admin functions */
let ALBUM_DATA = null;

function populateAlbumEditor(album){
  ALBUM_DATA = Object.assign({}, album || {});
  if ($id('album-cover-url')) $id('album-cover-url').value = ALBUM_DATA.cover || '';
  if ($id('album_title_admin')) $id('album_title_admin').value = ALBUM_DATA.title || '';
  if ($id('album_artist_admin')) $id('album_artist_admin').value = ALBUM_DATA.artist || '';
  if ($id('album_releaseDate_admin')) $id('album_releaseDate_admin').value = ALBUM_DATA.releaseDate || '';
  const list = $id('tracks-list'); if (!list) return; list.innerHTML = '';
  (ALBUM_DATA.tracks || []).forEach((t, i) => addTrackRow(t));
}

function addTrackRow(track){
  const list = $id('tracks-list'); if (!list) return;
  const row = document.createElement('div');
  row.className = 'p-3 bg-[#0b0b10] rounded grid grid-cols-1 md:grid-cols-6 gap-2 items-center';
  row.innerHTML = `
    <input name="title" placeholder="Title" class="col-span-2 bg-[#07070b] border border-slate-700 rounded p-2 text-slate-200" value="${escapeHtml(track.title||'')}" />
    <input name="artist" placeholder="Artist" class="col-span-1 bg-[#07070b] border border-slate-700 rounded p-2 text-slate-200" value="${escapeHtml(track.artist||'')}" />
    <input name="duration" placeholder="Duration" class="col-span-1 bg-[#07070b] border border-slate-700 rounded p-2 text-slate-200" value="${escapeHtml(track.duration||'')}" />
    <input type="text" name="audio" placeholder="Audio URL" class="col-span-1 bg-[#07070b] border border-slate-700 rounded p-2 text-slate-200" value="${escapeHtml(track.audio||'')}" />
    <div class="col-span-1 flex gap-2">
      <input type="file" accept="audio/*" name="audio_file" class="hidden" />
      <button class="upload-track px-3 py-1 rounded bg-slate-800 text-slate-200">Upload</button>
      <button class="remove-track px-3 py-1 rounded border border-slate-700 text-slate-200">Remove</button>
    </div>
  `;
  list.appendChild(row);
  const uploadBtn = row.querySelector('.upload-track');
  const fileInput = row.querySelector('input[type="file"]');
  const audioUrlInput = row.querySelector('input[name="audio"]');
  uploadBtn.addEventListener('click', (e)=>{ e.preventDefault(); fileInput.click(); });
  fileInput.addEventListener('change', (e)=>{
    const f = e.target.files && e.target.files[0];
    if (f) audioUrlInput.value = URL.createObjectURL(f);
  });
  const removeBtn = row.querySelector('.remove-track');
  removeBtn.addEventListener('click', (e)=>{ e.preventDefault(); row.remove(); });
}

function escapeHtml(str){ return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function gatherAlbumFromEditor(){
  const album = {};
  album.title = ($id('album_title_admin') && $id('album_title_admin').value) || '';
  album.artist = ($id('album_artist_admin') && $id('album_artist_admin').value) || '';
  album.releaseDate = ($id('album_releaseDate_admin') && $id('album_releaseDate_admin').value) || '';
  album.cover = ($id('album-cover-url') && $id('album-cover-url').value) || '';
  const rows = Array.from(document.querySelectorAll('#tracks-list > div'));
  album.tracks = rows.map(r => ({
    title: r.querySelector('input[name="title"]').value || '',
    artist: r.querySelector('input[name="artist"]').value || '',
    duration: r.querySelector('input[name="duration"]').value || '',
    audio: r.querySelector('input[name="audio"]').value || ''
  }));
  return album;
}

function applyAlbumEditor(){
  const album = gatherAlbumFromEditor();
  ALBUM_DATA = album;
  // client-side only: album data stays in memory and can be downloaded
}

function downloadAlbumJSON(){
  if (!ALBUM_DATA) ALBUM_DATA = gatherAlbumFromEditor();
  const name = `${(ALBUM_DATA.title||'album').replace(/\s+/g,'_')}_${Date.now()}.json`;
  const blob = new Blob([JSON.stringify(ALBUM_DATA, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

function loadAlbumIntoEditor(){
  fetch('album.json').then(r=>{ if (!r.ok) return; return r.json(); }).then(json=>{ if (json) populateAlbumEditor(json); }).catch(()=>{});
}


function handleFileInputChange(e){
  const f = e.target.files && e.target.files[0];
  const fileNameLabel = $id('audio-file-name');
  if (f) {
    uploadedAudioFile = f;
    if (fileNameLabel) fileNameLabel.textContent = f.name;
    // preview immediately
    const blob = URL.createObjectURL(f);
    const audioEl = document.getElementById('fallback-audio');
    if (audioEl) {
      const src = audioEl.querySelector('source');
      if (src) src.src = blob;
      audioEl.load();
    }
    if (window.WaveSurfer) { initWavesurfer(); try{ if (wavesurfer.loadBlob) wavesurfer.loadBlob(f); else wavesurfer.load(blob); }catch(e){} }
  } else {
    uploadedAudioFile = null;
    if (fileNameLabel) fileNameLabel.textContent = 'No file';
  }
}

function handleSnippetFileChange(e){
  const f = e.target.files && e.target.files[0];
  const fileNameLabel = $id('snippet-file-name');
  if (f) {
    uploadedSnippetFile = f;
    if (fileNameLabel) fileNameLabel.textContent = f.name;
    const blob = URL.createObjectURL(f);
    const snippetAudio = $id('snippet-audio');
    if (snippetAudio) {
      const src = snippetAudio.querySelector('source'); if (src) src.src = blob; snippetAudio.load();
    }
  } else {
    uploadedSnippetFile = null;
    if (fileNameLabel) fileNameLabel.textContent = 'No file';
  }
}

// handle cover file: resize/compress and preview
function handleCoverFile(file){
  if (!file) return;
  const maxMB = 2; // limit
  if (file.size > maxMB * 1024 * 1024){ alert('Cover file too large (max 2MB)'); return; }
  uploadedCoverFile = file;
  const img = new Image();
  const reader = new FileReader();
  reader.onload = () => {
    img.onload = () => {
      const MAX_W = 800, MAX_H = 800;
      let w = img.width, h = img.height;
      if (w > MAX_W || h > MAX_H){ const ratio = Math.min(MAX_W/w, MAX_H/h); w = Math.round(w*ratio); h = Math.round(h*ratio); }
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const ctx = canvas.getContext('2d'); ctx.drawImage(img,0,0,w,h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      compressedCoverDataUrl = dataUrl;
      // preview
      const coverImg = document.querySelector('#cover-img'); if (coverImg) coverImg.src = dataUrl;
      const adminCover = document.querySelector('#admin-cover-preview'); if (adminCover) adminCover.src = dataUrl;
      const formCover = document.querySelector('input[name="cover"]'); if (formCover) formCover.value = dataUrl;
      const coverNameLabel = $id('cover-file-name'); if (coverNameLabel) coverNameLabel.textContent = file.name;
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

// import JSON for release or album
function handleImportJSON(file){
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const json = JSON.parse(reader.result);
      if (json.track || json.artist) { populateAdminForm(json); RELEASE_DATA = json; populatePage(json); }
      if (json.tracks || json.title) { populateAlbumEditor(json); }
    } catch (err) { alert('Invalid JSON file'); }
  };
  reader.readAsText(file);
}

// download JSON with improved filename
function downloadJSON(){
  if (!RELEASE_DATA) return;
  const name = `${(RELEASE_DATA.artist||'release').replace(/\s+/g,'_')}_${(RELEASE_DATA.track||'track').replace(/\s+/g,'_')}_${Date.now()}.json`;
  const blob = new Blob([JSON.stringify(RELEASE_DATA, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

function downloadJSON(){
  if (!RELEASE_DATA) return;
  const blob = new Blob([JSON.stringify(RELEASE_DATA, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'release.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function openAdmin(){ $id('admin-panel').classList.remove('hidden'); }
function closeAdmin(){ $id('admin-panel').classList.add('hidden'); }

function selectAdminTab(tab){
  const relPanel = $id('tab-release-panel');
  const albPanel = $id('tab-album-panel');
  const tabRelBtn = $id('tab-release');
  const tabAlbBtn = $id('tab-album');
  if (tab === 'album'){
    if (relPanel) relPanel.classList.add('hidden');
    if (albPanel) albPanel.classList.remove('hidden');
    if (tabRelBtn) tabRelBtn.classList.remove('bg-accent');
    if (tabRelBtn) tabRelBtn.classList.remove('text-black');
    if (tabRelBtn) tabRelBtn.classList.add('bg-transparent');
    if (tabAlbBtn) tabAlbBtn.classList.remove('bg-transparent');
    if (tabAlbBtn) tabAlbBtn.classList.add('bg-slate-800');
    if (tabAlbBtn) tabAlbBtn.classList.remove('text-slate-400');
  } else {
    if (relPanel) relPanel.classList.remove('hidden');
    if (albPanel) albPanel.classList.add('hidden');
    if (tabRelBtn) tabRelBtn.classList.add('bg-slate-800');
    if (tabAlbBtn) tabAlbBtn.classList.remove('bg-slate-800');
    if (tabAlbBtn) tabAlbBtn.classList.add('bg-transparent');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  loadRelease();
  const toggle = $id('admin-toggle'); if (toggle) toggle.addEventListener('click', openAdmin);
  const tabRel = $id('tab-release'); if (tabRel) tabRel.addEventListener('click', ()=> selectAdminTab('release'));
  const tabAlb = $id('tab-album'); if (tabAlb) tabAlb.addEventListener('click', ()=> selectAdminTab('album'));
  const closeBtn = $id('admin-close'); if (closeBtn) closeBtn.addEventListener('click', closeAdmin);
  const applyBtn = $id('apply-changes'); if (applyBtn) applyBtn.addEventListener('click', applyAdminChanges);
  const dlBtn = $id('download-json'); if (dlBtn) dlBtn.addEventListener('click', downloadJSON);
  const resetBtn = $id('reset-from-source'); if (resetBtn) resetBtn.addEventListener('click', loadRelease);
  const fileInput = $id('audio-file-input'); if (fileInput) fileInput.addEventListener('change', handleFileInputChange);
  const importJson = $id('import-json-file'); if (importJson) importJson.addEventListener('change', (e)=>{ const f = e.target.files && e.target.files[0]; if (f) handleImportJSON(f); });
  const coverFile = $id('cover-file-input'); if (coverFile) coverFile.addEventListener('change', (e)=>{ const f = e.target.files && e.target.files[0]; if (f) handleCoverFile(f); });
  const snippetFile = $id('snippet-file-input'); if (snippetFile) snippetFile.addEventListener('change', (e)=>{ const f = e.target.files && e.target.files[0]; if (f) handleSnippetFileChange(e); });
  // volume control
  const vol = document.getElementById('volume-range'); if (vol){ vol.addEventListener('input', (e)=>{ if (wavesurfer) wavesurfer.setVolume(Number(e.target.value)); }); }
  const addTrackBtn = $id('add-track'); if (addTrackBtn) addTrackBtn.addEventListener('click', (e)=>{ e.preventDefault(); addTrackRow({}); });
  const applyAlbumBtn = $id('apply-album'); if (applyAlbumBtn) applyAlbumBtn.addEventListener('click', (e)=>{ e.preventDefault(); applyAlbumEditor(); });
  const downloadAlbumBtn = $id('download-album'); if (downloadAlbumBtn) downloadAlbumBtn.addEventListener('click', (e)=>{ e.preventDefault(); downloadAlbumJSON(); });
  const loadAlbumBtn = $id('load-album'); if (loadAlbumBtn) loadAlbumBtn.addEventListener('click', (e)=>{ e.preventDefault(); loadAlbumIntoEditor(); });
  const albumCoverFile = $id('album-cover-file'); if (albumCoverFile) albumCoverFile.addEventListener('change', (e)=>{
    const f = e.target.files && e.target.files[0]; if (f) { if ($id('album-cover-url')) $id('album-cover-url').value = URL.createObjectURL(f); }
  });
  
  const playBtn = $id('play-btn'); if (playBtn) playBtn.addEventListener('click', (e)=>{ e.preventDefault(); if (!window.WaveSurfer) return; if (!wavesurfer) { const src = (RELEASE_DATA && RELEASE_DATA.audio) || ($id('fallback-audio') && $id('fallback-audio').querySelector('source').src); if (src) { initWavesurfer(); try{ if (uploadedAudioFile && wavesurfer.loadBlob) { wavesurfer.loadBlob(uploadedAudioFile); } else if (typeof src === 'string' && (src.startsWith('http') || src.startsWith('/') || src.startsWith('data:'))) { wavesurfer.load(src); } else { console.warn('Cannot load audio source for Wavesurfer (blob URL or unsupported).'); } }catch(e){} } return; } if (wavesurfer.isPlaying()) { wavesurfer.pause(); playBtn.textContent = 'Play'; } else { wavesurfer.play(); playBtn.textContent = 'Pause'; } });

  // snippet play/pause handler
  const snippetPlayBtn = $id('snippet-play');
  const snippetElMain = $id('snippet-audio');
  const snippetProgressMain = $id('snippet-progress');
  if (snippetPlayBtn && snippetElMain) {
    snippetPlayBtn.addEventListener('click', (e)=>{
      e.preventDefault(); try{
        if (snippetElMain.paused) { snippetElMain.play(); snippetPlayBtn.textContent = 'Pause'; }
        else { snippetElMain.pause(); snippetPlayBtn.textContent = 'Play'; }
      }catch(err){ console.warn('Snippet play failed', err); }
    });
    // ensure progress drag also works (redundant safety)
    if (snippetProgressMain) snippetProgressMain.addEventListener('input', (ev)=>{ try{ snippetElMain.currentTime = Number(ev.target.value); }catch(e){} });
  }
});
