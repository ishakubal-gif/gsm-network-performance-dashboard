/**
 * script.js — GSM Dashboard Frontend Logic (PostgreSQL Live Mode)
 * Project : GSM Network Performance Dashboard
 */

Chart.defaults.color = '#8b9ab8';
Chart.defaults.borderColor = 'rgba(255,255,255,0.07)';
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.font.size = 12;
Chart.defaults.plugins.legend.display = false;

const STRONG_THRESHOLD = -65;
const WEAK_THRESHOLD = -85;
const RSSI_MIN = -125;
const RSSI_MAX = -40;

const COLORS = {
  blue: '#4f8ef7',
  cyan: '#22d3ee',
  green: '#34d399',
  orange: '#fb923c',
  purple: '#a78bfa',
  red: '#f87171',
  yellow: '#fbbf24',
  strong: '#34d399',
  medium: '#fbbf24',
  weak: '#f87171',
};

const API_BASE = window.location.protocol === 'file:'
  ? 'http://localhost:3000/api'
  : `${window.location.origin}/api`;

const REFRESH_MS = 5000;
let liveInterval = null;
let isPaused = false;
let secondsAgo = 0;
let lastSignature = '';
let allObservations = [];

const chartRefs = {};
let activeQualityFilter = 'all';

document.addEventListener('DOMContentLoaded', () => {
  const el = document.getElementById('header-date');
  if (el) {
    el.textContent = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  setupQualityFilterButtons();
  populateLocationDropdown([]);
  startLiveMode();
});

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function startLiveMode() {
  setLiveStatus('connecting');
  fetchAndUpdate();
  liveInterval = setInterval(fetchAndUpdate, REFRESH_MS);
  setInterval(() => {
    secondsAgo++;
    const el = document.getElementById('live-last-update');
    if (el) el.textContent = secondsAgo <= 1 ? 'just now' : `${secondsAgo}s ago`;
  }, 1000);
}

function toggleLivePause() {
  isPaused = !isPaused;
  const btn = document.getElementById('live-pause-btn');
  if (isPaused) {
    clearInterval(liveInterval);
    liveInterval = null;
    btn.textContent = '▶ Resume';
    setLiveStatus('paused');
  } else {
    setLiveStatus('connecting');
    fetchAndUpdate();
    liveInterval = setInterval(fetchAndUpdate, REFRESH_MS);
    btn.textContent = '⏸ Pause';
  }
}

async function fetchAndUpdate() {
  try {
    const res = await fetch(`${API_BASE}/data`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const obs = json.observations || [];

    const newestId = obs.length ? obs[obs.length - 1].id : 0;
    const signature = `${obs.length}:${newestId}`;

    updateLiveCount(obs.length);
    secondsAgo = 0;
    const u = document.getElementById('live-last-update');
    if (u) u.textContent = 'just now';

    if (obs.length === 0) {
      setLiveStatus('live-empty');
      allObservations = [];
      lastSignature = signature;
      showEmptyState();
      return;
    }

    setLiveStatus('live');
    if (signature !== lastSignature) {
      lastSignature = signature;
      allObservations = obs;
      populateLocationDropdown(obs);
      applyDashboardFilters();
    }
  } catch (err) {
    setLiveStatus('offline');
    const desc = document.getElementById('kpi-desc');
    if (desc && allObservations.length === 0) {
      desc.textContent = `Could not reach PostgreSQL API (${err.message}).`;
    }
  }
}

function setLiveStatus(state) {
  const bar = document.getElementById('live-bar');
  const dot = document.getElementById('live-dot');
  const text = document.getElementById('live-status-text');
  if (!bar || !dot || !text) return;
  bar.className = 'live-bar';
  const states = {
    connecting: ['live-bar--connecting', 'dot-yellow', 'Connecting to PostgreSQL…'],
    live: ['live-bar--live', 'dot-green', 'LIVE · PostgreSQL'],
    'live-empty': ['live-bar--live', 'dot-green', 'Connected · Waiting for first reading'],
    paused: ['live-bar--paused', 'dot-yellow', 'Paused'],
    offline: ['live-bar--offline', 'dot-red', 'Server offline'],
  };
  const [cls, dotCls, label] = states[state] || states.offline;
  bar.classList.add(cls);
  dot.className = `live-dot ${dotCls}`;
  text.textContent = label;
}

function updateLiveCount(n) {
  const c1 = document.getElementById('live-count-text');
  const c2 = document.getElementById('total-badge');
  if (c1) c1.textContent = `${n} reading${n !== 1 ? 's' : ''}`;
  if (c2) c2.textContent = `${n} Readings`;
}

function showEmptyState() {
  const emptyEl = document.getElementById('empty-state');
  const kpiGrid = document.getElementById('kpi-grid');
  const probGrid = document.getElementById('prob-grid');
  const tbody = document.getElementById('obs-tbody');
  const desc = document.getElementById('kpi-desc');

  if (emptyEl) emptyEl.style.display = 'block';
  if (kpiGrid) kpiGrid.innerHTML = '';
  if (probGrid) probGrid.innerHTML = '';
  if (tbody) tbody.innerHTML = '';
  if (desc) desc.textContent = 'No readings stored in PostgreSQL yet.';
}

function populateLocationDropdown(obs) {
  const sel = document.getElementById('filter-location');
  if (!sel) return;
  const prev = sel.value;
  const vit = window.VIT_LOCATIONS || { categories: [], all: [] };
  const knownSet = new Set(vit.all || []);

  let html = '<option value="">All VIT Locations</option>';
  for (const cat of vit.categories || []) {
    html += `<optgroup label="${escapeHtml(cat.label)}">`;
    for (const loc of cat.locations) {
      html += `<option value="${escapeHtml(loc)}">${escapeHtml(loc)}</option>`;
    }
    html += '</optgroup>';
  }

  const legacyLocs = [...new Set(
    (obs || []).map((o) => o.location).filter((l) => l && !knownSet.has(l))
  )].sort((a, b) => a.localeCompare(b));

  if (legacyLocs.length > 0) {
    html += '<optgroup label="Other / Historical">';
    for (const loc of legacyLocs) {
      html += `<option value="${escapeHtml(loc)}">${escapeHtml(loc)}</option>`;
    }
    html += '</optgroup>';
  }

  sel.innerHTML = html;
  if (prev && ([...knownSet, ...legacyLocs].includes(prev))) {
    sel.value = prev;
  }
}

function setupQualityFilterButtons() {
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeQualityFilter = btn.dataset.filter || 'all';
      applyDashboardFilters();
    });
  });
}

function getActiveFilters() {
  return {
    contributor: (document.getElementById('search-contributor')?.value || '').trim(),
    date: document.getElementById('filter-date')?.value || '',
    location: document.getElementById('filter-location')?.value || '',
    sort: document.getElementById('sort-order')?.value || 'date_desc',
    quality: activeQualityFilter === 'all' ? '' : activeQualityFilter,
  };
}

function updateExportLinks(filters) {
  const params = new URLSearchParams();
  if (filters.contributor) params.set('contributor', filters.contributor);
  if (filters.date) params.set('date', filters.date);
  if (filters.location) params.set('location', filters.location);
  if (filters.quality) params.set('quality', filters.quality);
  if (filters.sort) params.set('sort', filters.sort);

  const qs = params.toString();
  const csvHref = `${API_BASE}/export/csv${qs ? `?${qs}` : ''}`;
  const jsonHref = `${API_BASE}/export/json${qs ? `?${qs}` : ''}`;

  const topCsv = document.getElementById('download-csv-btn');
  const tblCsv = document.getElementById('table-csv-btn');
  const topJson = document.getElementById('download-json-btn');
  if (topCsv) topCsv.href = csvHref;
  if (tblCsv) tblCsv.href = csvHref;
  if (topJson) topJson.href = jsonHref;
}

function resetDashboardFilters() {
  const contrib = document.getElementById('search-contributor');
  const dateEl = document.getElementById('filter-date');
  const locEl = document.getElementById('filter-location');
  const sortEl = document.getElementById('sort-order');

  if (contrib) contrib.value = '';
  if (dateEl) dateEl.value = '';
  if (locEl) locEl.value = '';
  if (sortEl) sortEl.value = 'date_desc';

  activeQualityFilter = 'all';
  document.querySelectorAll('.filter-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.filter === 'all');
  });

  applyDashboardFilters();
}

function applyDashboardFilters() {
  const filters = getActiveFilters();
  updateExportLinks(filters);

  if (allObservations.length === 0) {
    showEmptyState();
    return;
  }

  const contribLower = filters.contributor.toLowerCase();
  const filtered = allObservations.filter((o) => {
    if (contribLower && !String(o.contributor_name || '').toLowerCase().includes(contribLower)) return false;
    if (filters.date && o.recorded_date !== filters.date) return false;
    if (filters.location && o.location !== filters.location) return false;
    if (filters.quality && o.quality !== filters.quality) return false;
    return true;
  });

  const sortedForTable = [...filtered].sort((a, b) => {
    if (filters.sort === 'date_asc') {
      return (a.recorded_date || '').localeCompare(b.recorded_date || '') || a.id - b.id;
    }
    if (filters.sort === 'id_desc') {
      return b.id - a.id;
    }
    return (b.recorded_date || '').localeCompare(a.recorded_date || '') || b.id - a.id;
  });

  // Update dashboard analytics from allObservations (or filtered if any filter is active)
  const hasFilter = Boolean(filters.contributor || filters.date || filters.location || filters.quality);
  const analysisSet = hasFilter ? filtered : allObservations;

  const emptyEl = document.getElementById('empty-state');
  if (emptyEl) emptyEl.style.display = 'none';

  if (analysisSet.length > 0) {
    buildDashboard(analysisSet, allObservations.length, hasFilter);
  } else {
    const desc = document.getElementById('kpi-desc');
    if (desc) desc.textContent = `0 of ${allObservations.length} readings match your current filters.`;
    document.getElementById('kpi-grid').innerHTML = '';
    document.getElementById('prob-grid').innerHTML = '';
  }

  buildTable(sortedForTable, allObservations.length);
}

const mean = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
const variance = (arr) => {
  const m = mean(arr);
  return arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length;
};
const qColor = (rssi) =>
  rssi >= STRONG_THRESHOLD ? COLORS.strong : rssi >= WEAK_THRESHOLD ? COLORS.medium : COLORS.weak;

function buildHistogram(data, numBins = 8) {
  const mn = Math.min(...data);
  const mx = Math.max(...data);
  const w = mn === mx ? 1 : (mx - mn) / numBins;
  return Array.from({ length: numBins }, (_, i) => ({
    label: `${(mn + i * w).toFixed(0)}`,
    count: 0,
    min: mn + i * w,
    max: mn + (i + 1) * w,
  })).map((bin, _, bins) => {
    data.forEach((v) => {
      if (v >= bin.min && (v < bin.max || bin === bins[bins.length - 1])) bin.count++;
    });
    return bin;
  });
}

function buildDashboard(obs, totalInDb, isFiltered) {
  const chronological = [...obs].sort((a, b) => a.id - b.id);
  const N = chronological.length;
  const rssiArr = chronological.map((o) => Number(o.rssi));
  const callArr = chronological.map((o) => Number(o.call_success));

  const nDrop = callArr.filter((c) => c === 0).length;
  const nSuccess = N - nDrop;

  const weakObs = chronological.filter((o) => o.rssi < WEAK_THRESHOLD);
  const medObs = chronological.filter((o) => o.rssi >= WEAK_THRESHOLD && o.rssi < STRONG_THRESHOLD);
  const strongObs = chronological.filter((o) => o.rssi >= STRONG_THRESHOLD);

  const pDrop = nDrop / N;
  const pDropWeak = weakObs.length ? weakObs.filter((o) => !o.call_success).length / weakObs.length : 0;
  const pDropMed = medObs.length ? medObs.filter((o) => !o.call_success).length / medObs.length : 0;
  const pDropStrong = strongObs.length ? strongObs.filter((o) => !o.call_success).length / strongObs.length : 0;

  const meanRSSI = mean(rssiArr);
  const varRSSI = variance(rssiArr);
  const stdRSSI = Math.sqrt(varRSSI);

  const desc = document.getElementById('kpi-desc');
  if (desc) {
    desc.textContent = isFiltered
      ? `Showing filtered analysis for ${N} of ${totalInDb} PostgreSQL readings.`
      : `Live statistics computed from ${totalInDb} reading(s) in PostgreSQL.`;
  }

  buildKPI(N, totalInDb, meanRSSI, pDrop, stdRSSI, nDrop, nSuccess, weakObs.length, medObs.length, strongObs.length);
  buildRSSIChart(chronological, rssiArr);
  buildCallChart(nSuccess, nDrop, pDrop, pDropWeak, pDropMed, pDropStrong);
  buildLocationChart(chronological);
  buildHistChart(rssiArr);
  buildProbSection(
    meanRSSI,
    varRSSI,
    stdRSSI,
    N,
    nDrop,
    nSuccess,
    pDrop,
    pDropWeak,
    pDropMed,
    pDropStrong,
    weakObs.length,
    medObs.length,
    strongObs.length
  );
}

function buildKPI(N, totalInDb, meanRSSI, pDrop, stdRSSI, nDrop, nSuccess, nWeak, nMed, nStrong) {
  const grid = document.getElementById('kpi-grid');
  if (!grid) return;
  const qLabel = meanRSSI >= STRONG_THRESHOLD ? 'Strong' : meanRSSI >= WEAK_THRESHOLD ? 'Medium' : 'Weak';
  const kpis = [
    { accent: 'blue', icon: '📡', label: 'Average RSSI', value: `${meanRSSI.toFixed(1)} dBm`, sub: `Quality: ${qLabel} · σ = ${stdRSSI.toFixed(1)} dBm` },
    { accent: 'red', icon: '📵', label: 'Call Drop Probability', value: `${(pDrop * 100).toFixed(1)}%`, sub: `${nDrop} drops / ${N} attempts` },
    { accent: 'green', icon: '✅', label: 'Call Success Rate', value: `${((nSuccess / N) * 100).toFixed(1)}%`, sub: `${nSuccess} successful calls` },
    { accent: 'orange', icon: '📊', label: 'Signal Distribution', value: `${nStrong}·${nMed}·${nWeak}`, sub: 'Strong · Medium · Weak' },
    { accent: 'purple', icon: '📈', label: 'Total Readings', value: `${totalInDb}`, sub: N === totalInDb ? 'Stored in PostgreSQL' : `${N} shown after filter` },
  ];
  grid.innerHTML = kpis.map((k, i) => `
    <div class="kpi-card" data-accent="${k.accent}" id="kpi-card-${i}">
      <div class="kpi-icon">${k.icon}</div>
      <div class="kpi-label">${k.label}</div>
      <div class="kpi-value">${k.value}</div>
      <div class="kpi-sub">${k.sub}</div>
    </div>`).join('');
}

function buildRSSIChart(obs, rssiArr) {
  const canvas = document.getElementById('rssiChart');
  if (!canvas) return;
  const labels = obs.map((o) => o.id);
  const ptColors = rssiArr.map((r) => qColor(r));

  if (chartRefs.rssi) {
    chartRefs.rssi.data.labels = labels;
    chartRefs.rssi.data.datasets[0].data = rssiArr;
    chartRefs.rssi.data.datasets[0].pointBackgroundColor = ptColors;
    chartRefs.rssi.options.plugins.tooltip.callbacks.label = (ctx) => {
      const o = obs[ctx.dataIndex];
      return [
        `  RSSI: ${o.rssi} dBm`,
        `  ${o.location}`,
        `  Contributor: ${o.contributor_name || '—'}`,
        `  Quality: ${o.quality}`,
        `  Call: ${o.call_success ? '✅ OK' : '❌ Drop'}`,
      ];
    };
    chartRefs.rssi.update();
    return;
  }

  chartRefs.rssi = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'RSSI (dBm)',
        data: rssiArr,
        borderColor: COLORS.blue,
        borderWidth: 2.5,
        pointBackgroundColor: ptColors,
        pointBorderColor: 'rgba(15,20,34,0.8)',
        pointRadius: 5,
        pointHoverRadius: 7,
        tension: 0.35,
        fill: { target: 'origin', above: 'rgba(79,142,247,0.07)', below: 'rgba(79,142,247,0.03)' },
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 350 },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        tooltip: {
          backgroundColor: '#151c2e',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          callbacks: {
            label: (ctx) => {
              const o = obs[ctx.dataIndex];
              return [
                `  RSSI: ${o.rssi} dBm`,
                `  ${o.location}`,
                `  Contributor: ${o.contributor_name || '—'}`,
                `  Quality: ${o.quality}`,
                `  Call: ${o.call_success ? '✅ OK' : '❌ Drop'}`,
              ];
            },
          },
        },
      },
      scales: {
        x: { title: { display: true, text: 'Record ID', color: '#4a5872', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4a5872' } },
        y: { title: { display: true, text: 'RSSI (dBm)', color: '#4a5872', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4a5872' }, min: RSSI_MIN, max: RSSI_MAX },
      },
    },
  });
}

function buildCallChart(nSuccess, nDrop, pDrop, pDropWeak, pDropMed, pDropStrong) {
  const canvas = document.getElementById('callChart');
  if (!canvas) return;
  if (chartRefs.call) {
    chartRefs.call.data.datasets[0].data = [nSuccess, nDrop];
    chartRefs.call.update();
  } else {
    chartRefs.call = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: ['Connected ✅', 'Dropped ❌'],
        datasets: [{
          data: [nSuccess, nDrop],
          backgroundColor: ['rgba(52,211,153,0.75)', 'rgba(248,113,113,0.75)'],
          borderColor: [COLORS.green, COLORS.red],
          borderWidth: 2,
          borderRadius: 10,
          borderSkipped: false,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 350 },
        scales: {
          y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4a5872', precision: 0 }, title: { display: true, text: 'Count', color: '#4a5872' } },
          x: { grid: { display: false }, ticks: { color: '#8b9ab8', font: { size: 12, weight: '600' } } },
        },
      },
    });
  }

  const badges = document.getElementById('prob-badges');
  if (badges) {
    badges.innerHTML = [
      ['P(Success)', `${((1 - pDrop) * 100).toFixed(1)}%`, 'pbg'],
      ['P(Drop)', `${(pDrop * 100).toFixed(1)}%`, 'pbr'],
      ['P(Drop|Weak)', `${(pDropWeak * 100).toFixed(1)}%`, 'pbr'],
      ['P(Drop|Medium)', `${(pDropMed * 100).toFixed(1)}%`, 'pbr'],
      ['P(Drop|Strong)', `${(pDropStrong * 100).toFixed(1)}%`, 'pbg'],
    ].map(([l, v, c]) => `<div class="prob-badge ${c}"><div class="pbl">${l}</div><div class="pbv">${v}</div></div>`).join('');
  }
}

function buildLocationChart(obs) {
  const canvas = document.getElementById('locationChart');
  if (!canvas) return;
  const locMap = {};
  obs.forEach((o) => {
    const k = o.location || 'Unknown';
    if (!locMap[k]) locMap[k] = { sum: 0, n: 0 };
    locMap[k].sum += Number(o.rssi);
    locMap[k].n++;
  });
  const sorted = Object.entries(locMap)
    .map(([loc, d]) => ({ loc, avg: Math.round((d.sum / d.n) * 10) / 10 }))
    .sort((a, b) => a.avg - b.avg);

  const labels = sorted.map((d) => d.loc);
  const values = sorted.map((d) => d.avg);
  const barColors = values.map((v) =>
    v >= STRONG_THRESHOLD ? 'rgba(52,211,153,0.75)' : v >= WEAK_THRESHOLD ? 'rgba(251,191,36,0.75)' : 'rgba(248,113,113,0.75)'
  );

  canvas.style.height = Math.max(280, labels.length * 34) + 'px';

  if (chartRefs.location) {
    chartRefs.location.data.labels = labels;
    chartRefs.location.data.datasets[0].data = values;
    chartRefs.location.data.datasets[0].backgroundColor = barColors;
    chartRefs.location.data.datasets[0].borderColor = barColors.map((c) => c.replace('0.75', '1'));
    chartRefs.location.update();
    return;
  }

  chartRefs.location = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Avg RSSI (dBm)',
        data: values,
        backgroundColor: barColors,
        borderColor: barColors.map((c) => c.replace('0.75', '1')),
        borderWidth: 1.5,
        borderRadius: 5,
        borderSkipped: false,
        barPercentage: 0.65,
      }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 350 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#151c2e',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          callbacks: { label: (ctx) => `  Avg RSSI: ${ctx.raw} dBm` },
        },
      },
      scales: {
        x: { title: { display: true, text: 'Average RSSI (dBm)', color: '#4a5872', font: { size: 11 } }, min: RSSI_MIN, max: RSSI_MAX, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4a5872' } },
        y: { grid: { display: false }, ticks: { color: '#8b9ab8', font: { size: 10 } } },
      },
    },
  });
}

function buildHistChart(rssiArr) {
  const canvas = document.getElementById('histChart');
  if (!canvas) return;
  const bins = buildHistogram(rssiArr, 8);
  const barColors = bins.map((b) => {
    const mid = (b.min + b.max) / 2;
    return mid >= STRONG_THRESHOLD ? 'rgba(52,211,153,0.7)' : mid >= WEAK_THRESHOLD ? 'rgba(251,191,36,0.7)' : 'rgba(248,113,113,0.7)';
  });

  if (chartRefs.hist) {
    chartRefs.hist.data.labels = bins.map((b) => `${b.min.toFixed(0)}`);
    chartRefs.hist.data.datasets[0].data = bins.map((b) => b.count);
    chartRefs.hist.data.datasets[0].backgroundColor = barColors;
    chartRefs.hist.data.datasets[0].borderColor = barColors.map((c) => c.replace('0.7', '1'));
    chartRefs.hist.update();
    return;
  }

  chartRefs.hist = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: bins.map((b) => `${b.min.toFixed(0)}`),
      datasets: [{
        label: 'Frequency',
        data: bins.map((b) => b.count),
        backgroundColor: barColors,
        borderColor: barColors.map((c) => c.replace('0.7', '1')),
        borderWidth: 1.5,
        borderRadius: 6,
        borderSkipped: false,
        barPercentage: 0.85,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 350 },
      plugins: {
        tooltip: {
          backgroundColor: '#151c2e',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          callbacks: {
            title: (ctx) => {
              const b = bins[ctx[0].dataIndex];
              return `RSSI: ${b.min.toFixed(0)} to ${b.max.toFixed(0)} dBm`;
            },
            label: (ctx) => `  Count: ${ctx.raw}`,
          },
        },
      },
      scales: {
        x: { title: { display: true, text: 'RSSI (dBm)', color: '#4a5872', font: { size: 11 } }, grid: { display: false }, ticks: { color: '#4a5872', maxRotation: 45, font: { size: 10 } } },
        y: { beginAtZero: true, title: { display: true, text: 'Frequency', color: '#4a5872', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#4a5872', stepSize: 1 } },
      },
    },
  });
}

function buildProbSection(meanRSSI, varRSSI, stdRSSI, N, nDrop, nSuccess, pDrop, pDropWeak, pDropMed, pDropStrong, nWeak, nMed, nStrong) {
  const cards = [
    { icon: '📉', label: 'Mean RSSI (μ)', value: `${meanRSSI.toFixed(2)} dBm`, formula: `μ = Σ(RSSI_i) / ${N}`, color: '#4f8ef7' },
    { icon: '📐', label: 'Variance of RSSI (σ²)', value: `${varRSSI.toFixed(2)} dBm²`, formula: `σ² = Σ(RSSI_i − μ)² / ${N}`, color: '#a78bfa' },
    { icon: '📏', label: 'Std Dev of RSSI (σ)', value: `${stdRSSI.toFixed(2)} dBm`, formula: 'σ = √σ²', color: '#22d3ee' },
    { icon: '📵', label: 'P(Call Drop)', value: `${(pDrop * 100).toFixed(2)}%`, formula: `P(D) = ${nDrop} / ${N}`, color: '#f87171' },
    { icon: '🔴', label: 'P(Drop | Weak Signal)', value: `${(pDropWeak * 100).toFixed(2)}%`, formula: 'P(D|W) = drops in Weak / n(Weak)', color: '#f87171' },
    { icon: '🟡', label: 'P(Drop | Medium Signal)', value: `${(pDropMed * 100).toFixed(2)}%`, formula: 'P(D|M) = drops in Med / n(Med)', color: '#fbbf24' },
    { icon: '🟢', label: 'P(Drop | Strong Signal)', value: `${(pDropStrong * 100).toFixed(2)}%`, formula: 'P(D|S) = drops in Strong / n(Strong)', color: '#34d399' },
    { icon: '📶', label: 'Strong Readings', value: `${nStrong} (${((nStrong / N) * 100).toFixed(0)}%)`, formula: 'RSSI ≥ −65 dBm', color: '#34d399' },
    { icon: '🔶', label: 'Medium Readings', value: `${nMed} (${((nMed / N) * 100).toFixed(0)}%)`, formula: '−85 ≤ RSSI < −65 dBm', color: '#fbbf24' },
    { icon: '⚠️', label: 'Weak Readings', value: `${nWeak} (${((nWeak / N) * 100).toFixed(0)}%)`, formula: 'RSSI < −85 dBm', color: '#f87171' },
  ];
  const grid = document.getElementById('prob-grid');
  if (!grid) return;
  grid.innerHTML = cards.map((c, i) => `
    <div class="prob-stat-card" id="psc-${i}">
      <div class="psc-icon">${c.icon}</div>
      <div class="psc-body">
        <div class="psc-label">${c.label}</div>
        <div class="psc-value" style="color:${c.color}">${c.value}</div>
        <div class="psc-formula">${c.formula}</div>
      </div>
    </div>`).join('');
}

function buildTable(obs, totalInDb) {
  const tbody = document.getElementById('obs-tbody');
  const cnt = document.getElementById('filter-count');
  if (!tbody) return;

  if (obs.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--txt-muted);">No readings match the current filters.</td></tr>';
    if (cnt) cnt.textContent = `Showing 0 of ${totalInDb} readings`;
    return;
  }

  tbody.innerHTML = obs.map((o) => {
    const rssiCls = o.rssi >= STRONG_THRESHOLD ? 'rssi-strong' : o.rssi >= WEAK_THRESHOLD ? 'rssi-medium' : 'rssi-weak';
    const callHTML = Number(o.call_success) === 1
      ? '<span class="call-pill success">✅ Connected</span>'
      : '<span class="call-pill fail">❌ Dropped</span>';
    const ts = o.submitted_at ? new Date(o.submitted_at).toLocaleString('en-IN') : '—';
    return `<tr>
      <td class="mono-val">${o.id}</td>
      <td>${escapeHtml(o.contributor_name || '—')}</td>
      <td class="mono-val">${escapeHtml(o.recorded_date || '—')}</td>
      <td class="mono-val">${escapeHtml(o.recorded_time || o.time || '—')}</td>
      <td>${escapeHtml(o.location)}</td>
      <td class="rssi-val ${rssiCls}">${o.rssi} dBm</td>
      <td>${callHTML}</td>
      <td><span class="quality-badge ${escapeHtml(o.quality)}">${escapeHtml(o.quality)}</span></td>
      <td class="mono-val" style="font-size:.75rem;color:var(--txt-muted)">${escapeHtml(ts)}</td>
    </tr>`;
  }).join('');

  if (cnt) cnt.textContent = `Showing ${obs.length} of ${totalInDb} readings`;
}
