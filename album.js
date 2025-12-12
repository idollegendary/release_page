document.addEventListener('DOMContentLoaded', async () => {
  try {
    // load album.json by default; you can extend to support ?id=slug
    const res = await fetch('album.json');
    if (!res.ok) return;
    const album = await res.json();
    document.getElementById('album-title').textContent = album.title || '';
    document.getElementById('album-artist').textContent = album.artist || '';
    document.getElementById('album-date').textContent = album.releaseDate || '';
    const cover = document.getElementById('album-cover'); if (cover && album.cover) cover.src = album.cover;

    const tracksEl = document.getElementById('tracks');
    tracksEl.innerHTML = '';
    (album.tracks || []).forEach((t, i) => {
      const div = document.createElement('div');
      div.className = 'p-4 bg-[#0b0b10] rounded flex items-center gap-4';
      div.innerHTML = `
        <div class="w-12">
          <div class="text-sm text-slate-200">${i+1}</div>
        </div>
        <div class="flex-1">
          <div class="text-sm text-slate-200 font-medium">${t.title}</div>
          <div class="text-xs text-slate-400">${t.artist} • ${t.duration || ''}</div>
        </div>
        <div class="w-56">
          <audio controls class="w-full">
            <source src="${t.audio || '#'}" type="audio/mpeg">
            Your browser does not support audio.
          </audio>
        </div>
      `;
      tracksEl.appendChild(div);
    });
  } catch (err) {
    console.error('Failed to load album.json', err);
  }
});
