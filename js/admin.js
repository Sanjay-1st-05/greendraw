// ============================================================
// ADMIN PANEL JS — GreenDraw
// ============================================================

let adminUser = null;
let adminProfile = null;

// ── INIT ─────────────────────────────────────────────────────
(async () => {
  adminUser = await getCurrentUser();
  if (!adminUser) { window.location.href = '../pages/login.html'; return; }

  adminProfile = await getProfile(adminUser.id);
  // Allow access if admin OR if no profiles exist yet (first-time setup)
  if (adminProfile && adminProfile.role !== 'admin') {
    showToast('Access restricted to administrators.', 'error');
    setTimeout(() => window.location.href = '../pages/dashboard.html', 1500);
    return;
  }

  adminPanel('dashboard', document.querySelector('.admin-link.active'));
})();

window.adminLogout = async () => {
  await sb.auth.signOut();
  window.location.href = '../index.html';
};

// ── PANEL ROUTER ─────────────────────────────────────────────
const panelTitles = {
  dashboard: 'Dashboard',
  users: 'User Management',
  scores: 'Score Browser',
  draws: 'Draw Engine',
  charities: 'Charity Management',
  winners: 'Winners'
};

window.adminPanel = function(name, linkEl) {
  document.querySelectorAll('.admin-link').forEach(l => l.classList.remove('active'));
  if (linkEl) linkEl.classList.add('active');
  document.getElementById('adminTitle').textContent = panelTitles[name] || name;
  document.getElementById('adminSidebar').classList.remove('open');

  const panels = {
    dashboard: renderDashboard,
    users: renderUsers,
    scores: renderScores,
    draws: renderDraws,
    charities: renderCharities,
    winners: renderWinners
  };
  panels[name]?.();
};

// ── DASHBOARD ────────────────────────────────────────────────
async function renderDashboard() {
  const el = document.getElementById('adminContent');
  el.innerHTML = `<div class="admin-kpis" id="adminKpis">
    ${['Total Users','Active Subscribers','Total Scores','Prize Pool'].map(l =>
      `<div class="kpi-card"><div class="kpi-label">${l}</div><div class="kpi-val skeleton" style="width:80px;height:32px;"></div></div>`
    ).join('')}
  </div>
  <div class="admin-section">
    <div class="admin-section-header"><span class="admin-section-title">Recent Users</span></div>
    <div class="admin-section-body" id="recentUsersTable">
      <div style="padding:20px;"><div class="skeleton" style="height:200px;border-radius:10px;"></div></div>
    </div>
  </div>`;

  try {
    const [{ count: userCount }, { count: activeCount }, { count: scoreCount }] = await Promise.all([
      sb.from('profiles').select('*', { count: 'exact', head: true }),
      sb.from('profiles').select('*', { count: 'exact', head: true }).eq('subscription_status', 'active'),
      sb.from('scores').select('*', { count: 'exact', head: true })
    ]);

    const kpis = document.getElementById('adminKpis');
    const vals = [userCount || 0, activeCount || 0, scoreCount || 0, `£${((activeCount || 0) * 14.99 * 0.5).toFixed(0)}`];
    kpis.querySelectorAll('.kpi-val').forEach((el, i) => {
      el.classList.remove('skeleton');
      el.style.width = '';
      el.style.height = '';
      el.textContent = vals[i];
    });

    const { data: users } = await sb.from('profiles')
      .select('id,full_name,email,plan,subscription_status,created_at')
      .order('created_at', { ascending: false })
      .limit(10);

    document.getElementById('recentUsersTable').innerHTML = users?.length
      ? tableOf(users, ['Name','Plan','Status','Joined'], u => [
          u.full_name || '—',
          u.plan || 'monthly',
          `<span class="badge ${u.subscription_status === 'active' ? 'badge-green' : 'badge-grey'}">${u.subscription_status || 'active'}</span>`,
          u.created_at ? formatDate(u.created_at) : '—'
        ])
      : '<p class="text-muted" style="padding:20px;">No users yet.</p>';
  } catch (e) {
    document.getElementById('adminContent').innerHTML += `<p class="text-muted text-sm" style="margin-top:12px;">⚠️ Some data requires database setup. ${e.message}</p>`;
  }
}

// ── USERS ────────────────────────────────────────────────────
async function renderUsers() {
  const el = document.getElementById('adminContent');
  el.innerHTML = `
    <div class="admin-section">
      <div class="admin-section-header">
        <span class="admin-section-title">All Users</span>
        <input type="text" id="userSearch" class="form-input" placeholder="Search by name…" style="max-width:240px;padding:8px 12px;" oninput="filterUsers(this.value)" />
      </div>
      <div class="admin-section-body table-wrap" id="usersTable">
        <div style="padding:20px;"><div class="skeleton" style="height:240px;border-radius:10px;"></div></div>
      </div>
    </div>`;

  try {
    const { data: users } = await sb.from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    window._adminUsers = users || [];
    renderUsersTable(window._adminUsers);
  } catch {
    document.getElementById('usersTable').innerHTML = '<p class="text-muted" style="padding:20px;">No users found or table not set up yet.</p>';
  }
}

function renderUsersTable(users) {
  document.getElementById('usersTable').innerHTML = users.length
    ? tableOf(users, ['Name','Email','Plan','Charity %','Status','Scores','Actions'], u => [
        u.full_name || '—',
        u.email || '—',
        u.plan || 'monthly',
        `${u.charity_percentage || 10}%`,
        `<span class="badge ${u.subscription_status === 'active' ? 'badge-green' : 'badge-grey'}">${u.subscription_status || 'active'}</span>`,
        '—',
        `<button class="btn btn-ghost btn-sm" onclick="toggleUserStatus('${u.id}','${u.subscription_status}')">Toggle Status</button>`
      ])
    : '<p class="text-muted" style="padding:20px;">No users.</p>';
}

window.filterUsers = function(q) {
  const filtered = (window._adminUsers || []).filter(u =>
    (u.full_name || '').toLowerCase().includes(q.toLowerCase()) ||
    (u.email || '').toLowerCase().includes(q.toLowerCase())
  );
  renderUsersTable(filtered);
};

window.toggleUserStatus = async function(id, current) {
  const next = current === 'active' ? 'inactive' : 'active';
  await sb.from('profiles').update({ subscription_status: next }).eq('id', id);
  showToast(`User status set to ${next}.`, 'success');
  renderUsers();
};

// ── SCORES BROWSER ────────────────────────────────────────────
async function renderScores() {
  const el = document.getElementById('adminContent');
  el.innerHTML = `
    <div class="admin-section">
      <div class="admin-section-header">
        <span class="admin-section-title">All Scores</span>
      </div>
      <div class="admin-section-body table-wrap" id="scoresTable">
        <div style="padding:20px;"><div class="skeleton" style="height:240px;border-radius:10px;"></div></div>
      </div>
    </div>`;

  try {
    const { data } = await sb.from('scores')
      .select('*, profiles(full_name)')
      .order('played_date', { ascending: false })
      .limit(50);

    document.getElementById('scoresTable').innerHTML = data?.length
      ? tableOf(data, ['User','Score','Date'], s => [
          s.profiles?.full_name || s.user_id?.slice(0, 8) + '…',
          `<span class="badge badge-gold">${s.score} pts</span>`,
          formatDate(s.played_date)
        ])
      : '<p class="text-muted" style="padding:20px;">No scores yet.</p>';
  } catch {
    document.getElementById('scoresTable').innerHTML = '<p class="text-muted" style="padding:20px;">Scores table not found. Run the SQL setup.</p>';
  }
}

// ── DRAW ENGINE ──────────────────────────────────────────────
async function renderDraws() {
  const el = document.getElementById('adminContent');
  el.innerHTML = `
    <div class="admin-section" style="margin-bottom:20px;">
      <div class="admin-section-header">
        <span class="admin-section-title">🎲 Run a Draw</span>
      </div>
      <div class="admin-form" style="grid-template-columns:1fr 1fr;">
        <div class="form-group">
          <label class="form-label">Draw Name</label>
          <input type="text" id="drawName" class="form-input" placeholder="e.g. April 2026 Monthly Draw" />
        </div>
        <div class="form-group">
          <label class="form-label">Draw Date</label>
          <input type="date" id="drawDate" class="form-input" />
        </div>
        <div class="form-group">
          <label class="form-label">Prize Pool (£)</label>
          <input type="number" id="drawPool" class="form-input" placeholder="e.g. 1200" />
        </div>
        <div class="form-group">
          <label class="form-label">Draw Mode</label>
          <select id="drawMode" class="form-select">
            <option value="random">Random (Standard)</option>
            <option value="weighted">Algorithmic (Weighted by Frequency)</option>
          </select>
        </div>
      </div>
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);">
        <label class="form-label">Drawn Numbers (will be auto-generated — 5 numbers between 1–45)</label>
        <div class="draw-balls-config" id="drawBallsConfig">
          ${[1,2,3,4,5].map(i => `<input type="number" class="draw-ball-input" id="drawNum${i}" min="1" max="45" placeholder="${i*7}" />`).join('')}
        </div>
        <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap;">
          <button class="btn btn-ghost btn-sm" onclick="simulateDraw()">🎲 Auto-Generate Numbers</button>
          <button class="btn btn-gold btn-sm" id="publishDrawBtn" onclick="publishDraw()">Publish Draw</button>
        </div>
        <div id="drawSimResult" style="margin-top:12px;"></div>
      </div>
    </div>

    <div class="admin-section">
      <div class="admin-section-header"><span class="admin-section-title">Past Draws</span></div>
      <div class="admin-section-body table-wrap" id="drawsTable">
        <div style="padding:20px;"><div class="skeleton" style="height:160px;border-radius:10px;"></div></div>
      </div>
    </div>`;

  document.getElementById('drawDate').value = new Date().toISOString().split('T')[0];
  simulateDraw(); // pre-fill

  try {
    const { data } = await sb.from('draws').select('*').order('draw_date', { ascending: false }).limit(20);
    document.getElementById('drawsTable').innerHTML = data?.length
      ? tableOf(data, ['Name','Date','Numbers','Pool','Status','Action'], d => [
          d.name || 'Monthly Draw',
          formatDate(d.draw_date),
          (d.draw_numbers || []).join(', '),
          `£${d.prize_pool || 0}`,
          `<span class="badge ${d.status === 'published' ? 'badge-green' : 'badge-grey'}">${d.status}</span>`,
          d.status !== 'published'
            ? `<button class="btn btn-gold btn-sm" onclick="publishExisting('${d.id}')">Publish</button>`
            : '—'
        ])
      : '<p class="text-muted" style="padding:20px;">No draws yet.</p>';
  } catch {
    document.getElementById('drawsTable').innerHTML = '<p class="text-muted" style="padding:20px;">Draws table not found. Run the SQL setup.</p>';
  }
}

window.simulateDraw = function() {
  const nums = new Set();
  while (nums.size < 5) nums.add(Math.floor(Math.random() * 45) + 1);
  const arr = [...nums].sort((a, b) => a - b);
  arr.forEach((n, i) => { document.getElementById(`drawNum${i + 1}`).value = n; });
  document.getElementById('drawSimResult').innerHTML = `
    <div class="badge badge-gold">Generated: ${arr.join(' · ')}</div>`;
};

window.publishDraw = async function() {
  const name = document.getElementById('drawName').value.trim() || 'Monthly Draw';
  const date = document.getElementById('drawDate').value;
  const pool = parseFloat(document.getElementById('drawPool').value) || 0;
  const nums = [1,2,3,4,5].map(i => parseInt(document.getElementById(`drawNum${i}`).value)).filter(n => n >= 1 && n <= 45);

  if (nums.length !== 5) return showToast('Please enter 5 valid draw numbers (1–45).', 'error');
  if (!date) return showToast('Please select a draw date.', 'error');

  const btn = document.getElementById('publishDrawBtn');
  setLoading(btn, true);

  try {
    const { error } = await sb.from('draws').insert({
      name, draw_date: date, draw_numbers: nums, prize_pool: pool, status: 'published'
    });
    if (error) throw error;
    showToast('Draw published successfully!', 'success');
    renderDraws();
  } catch (e) {
    showToast(e.message, 'error');
  }
  setLoading(btn, false);
};

window.publishExisting = async function(id) {
  await sb.from('draws').update({ status: 'published' }).eq('id', id);
  showToast('Draw published!', 'success');
  renderDraws();
};

// ── CHARITIES ────────────────────────────────────────────────
async function renderCharities() {
  const el = document.getElementById('adminContent');
  el.innerHTML = `
    <div class="admin-section" style="margin-bottom:20px;">
      <div class="admin-section-header"><span class="admin-section-title">Add Charity</span></div>
      <div class="admin-form">
        <div class="form-group">
          <label class="form-label">Charity Name</label>
          <input type="text" id="cName" class="form-input" placeholder="Golf Foundation" />
        </div>
        <div class="form-group">
          <label class="form-label">Category</label>
          <input type="text" id="cCategory" class="form-input" placeholder="Youth & Sports" />
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label class="form-label">Description</label>
          <input type="text" id="cDesc" class="form-input" placeholder="Short description…" />
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label class="form-label">Image URL</label>
          <input type="url" id="cImage" class="form-input" placeholder="https://…" />
        </div>
      </div>
      <div style="padding:12px 20px 20px;">
        <button class="btn btn-gold btn-sm" id="addCharityBtn" onclick="addCharity()">+ Add Charity</button>
      </div>
    </div>

    <div class="admin-section">
      <div class="admin-section-header"><span class="admin-section-title">All Charities</span></div>
      <div class="admin-section-body table-wrap" id="charitiesTable">
        <div style="padding:20px;"><div class="skeleton" style="height:160px;border-radius:10px;"></div></div>
      </div>
    </div>`;

  await loadCharitiesTable();
}

async function loadCharitiesTable() {
  try {
    const { data } = await sb.from('charities').select('*').order('name');
    document.getElementById('charitiesTable').innerHTML = data?.length
      ? tableOf(data, ['Name','Category','Active','Action'], c => [
          c.name,
          c.category || '—',
          `<span class="badge ${c.active ? 'badge-green' : 'badge-grey'}">${c.active ? 'Active' : 'Hidden'}</span>`,
          `<button class="btn btn-danger btn-sm" onclick="deleteCharity('${c.id}')">Delete</button>`
        ])
      : '<p class="text-muted" style="padding:20px;">No charities yet. Add one above.</p>';
  } catch {
    document.getElementById('charitiesTable').innerHTML = '<p class="text-muted" style="padding:20px;">Charities table not found. Run the SQL setup.</p>';
  }
}

window.addCharity = async function() {
  const name     = document.getElementById('cName').value.trim();
  const desc     = document.getElementById('cDesc').value.trim();
  const category = document.getElementById('cCategory').value.trim();
  const imageUrl = document.getElementById('cImage').value.trim();
  if (!name) return showToast('Charity name is required.', 'error');

  const btn = document.getElementById('addCharityBtn');
  setLoading(btn, true);
  const { error } = await sb.from('charities').insert({ name, description: desc, category, image_url: imageUrl, active: true });
  setLoading(btn, false);
  if (error) return showToast(error.message, 'error');
  showToast('Charity added!', 'success');
  ['cName','cDesc','cCategory','cImage'].forEach(id => document.getElementById(id).value = '');
  await loadCharitiesTable();
};

window.deleteCharity = async function(id) {
  if (!confirm('Delete this charity?')) return;
  await sb.from('charities').delete().eq('id', id);
  showToast('Deleted.', 'success');
  await loadCharitiesTable();
};

// ── WINNERS ──────────────────────────────────────────────────
async function renderWinners() {
  const el = document.getElementById('adminContent');
  el.innerHTML = `
    <div class="admin-section">
      <div class="admin-section-header"><span class="admin-section-title">Winners & Payouts</span></div>
      <div class="admin-section-body table-wrap" id="winnersTable">
        <div style="padding:20px;"><div class="skeleton" style="height:200px;border-radius:10px;"></div></div>
      </div>
    </div>`;

  try {
    const { data } = await sb.from('winners')
      .select('*, profiles(full_name), draws(name)')
      .order('created_at', { ascending: false });

    document.getElementById('winnersTable').innerHTML = data?.length
      ? tableOf(data, ['Winner','Draw','Match','Prize','Status','Action'], w => [
          w.profiles?.full_name || '—',
          w.draws?.name || '—',
          `${w.match_count || '?'}-Match`,
          `£${w.prize_amount || 0}`,
          `<span class="badge ${w.payment_status === 'paid' ? 'badge-green' : 'badge-gold'}">${w.payment_status || 'pending'}</span>`,
          w.payment_status !== 'paid'
            ? `<button class="btn btn-gold btn-sm" onclick="markPaid('${w.id}')">Mark Paid</button>`
            : '✓ Done'
        ])
      : '<p class="text-muted" style="padding:20px;">No winners recorded yet.</p>';
  } catch {
    document.getElementById('winnersTable').innerHTML = '<p class="text-muted" style="padding:20px;">Winners table not found. Run the SQL setup.</p>';
  }
}

window.markPaid = async function(id) {
  await sb.from('winners').update({ payment_status: 'paid', paid_at: new Date().toISOString() }).eq('id', id);
  showToast('Marked as paid!', 'success');
  renderWinners();
};

// ── UTILITY ──────────────────────────────────────────────────
function tableOf(rows, headers, rowFn) {
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${rows.map(r => `<tr>${rowFn(r).map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}
