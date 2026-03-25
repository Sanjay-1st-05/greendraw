// ============================================================
// DASHBOARD JS — GreenDraw v2
// Fixes: RLS recursion handled in app layer, score form layout,
//        winnings proof upload, contribution calculator,
//        profile panel, draw participation tracking
// ============================================================

let currentUser    = null;
let currentProfile = null;
let userScores     = [];
const PANEL_TITLES = {
  overview:'Overview', scores:'My Scores', draws:'Draw History',
  charity:'My Charity', winnings:'My Winnings',
  subscription:'Subscription', profile:'Profile'
};

// ── INIT ──────────────────────────────────────────────────────
(async () => {
  currentUser = await requireAuth('../index.html');
  if (!currentUser) return;

  currentProfile = await loadProfile();
  renderUserInfo();
  setDate();

  // Load all data in parallel
  await Promise.all([loadScores(), loadCharityPanel(), loadDraws(), loadWinnings()]);
  renderOverview();
  loadNotifications();
})();

async function loadProfile() {
  try {
    const { data, error } = await sb.from('profiles').select('*').eq('id', currentUser.id).single();
    if (error || !data) {
      // Auto-create if missing
      const meta = currentUser.user_metadata || {};
      const fallback = {
        id: currentUser.id,
        email: currentUser.email,
        full_name: meta.full_name || '',
        first_name: meta.first_name || '',
        last_name: meta.last_name || '',
        plan: meta.plan || 'monthly',
        subscription_status: 'active',
        role: 'user',
        charity_percentage: 10
      };
      await sb.from('profiles').upsert(fallback);
      return fallback;
    }
    return data;
  } catch (e) {
    console.error('Profile load error:', e);
    return { plan:'monthly', subscription_status:'active', role:'user', charity_percentage:10 };
  }
}

function setDate() {
  document.getElementById('currentDate').textContent = new Date().toLocaleDateString('en-GB', {
    weekday:'short', day:'numeric', month:'long', year:'numeric'
  });
}

// ── USER INFO ─────────────────────────────────────────────────
function renderUserInfo() {
  const p = currentProfile || {};
  const name = p.full_name || p.first_name || currentUser.email?.split('@')[0] || 'User';
  const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0,2) || 'G';
  const plan   = p.plan || 'monthly';
  const status = p.subscription_status || 'active';

  document.getElementById('userAvatar').textContent = initials;
  document.getElementById('userName').textContent   = name;
  document.getElementById('userPlan').textContent   = `${plan.charAt(0).toUpperCase()+plan.slice(1)} Plan`;

  const badge = document.getElementById('subBadge');
  badge.textContent  = status === 'active' ? '● Active' : '● Inactive';
  badge.className    = `badge ${status === 'active' ? 'badge-green' : 'badge-red'}`;
}

// ── SIDEBAR ───────────────────────────────────────────────────
window.toggleSidebar = function() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebarOverlay').classList.toggle('open');
};
window.closeSidebar = function() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
};

// ── PANEL NAVIGATION ──────────────────────────────────────────
window.showPanel = function(panelId, linkEl) {
  document.querySelectorAll('.content-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));

  const panel = document.getElementById(`panel-${panelId}`);
  if (panel) panel.classList.add('active');
  if (linkEl) linkEl.classList.add('active');

  document.getElementById('pageTitle').textContent = PANEL_TITLES[panelId] || panelId;
  closeSidebar();

  // Lazy renders
  if (panelId === 'subscription') renderSubscriptionPanel();
  if (panelId === 'profile')      renderProfilePanel();
};

// ── OVERVIEW ──────────────────────────────────────────────────
function renderOverview() {
  const p = currentProfile || {};
  document.getElementById('statPlan').textContent    = (p.plan || 'Monthly').charAt(0).toUpperCase() + (p.plan||'monthly').slice(1);
  document.getElementById('statRenewal').textContent = p.plan === 'yearly' ? 'Annual membership' : 'Renews monthly';
  document.getElementById('statScores').textContent  = userScores.length;

  // Charity strip
  renderCharityStrip();
  // Latest scores
  renderLatestPreview();
}

function renderCharityStrip() {
  const el  = document.getElementById('charityStripContent');
  const pct = currentProfile?.charity_percentage || 10;
  const cid = currentProfile?.charity_id;
  const planAmt = currentProfile?.plan === 'yearly' ? (119.99/12) : 14.99;
  const contrib = ((pct/100) * planAmt).toFixed(2);

  el.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
      <span style="font-size:0.9rem;">💚 ${cid ? cid.replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()) : 'No charity selected'}</span>
      <span class="badge badge-green">${pct}% · ~£${contrib}/mo</span>
    </div>
    <div class="contribution-bar-wrap">
      <div class="contribution-bar" style="width:${pct*2}%"></div>
    </div>`;
}

function renderLatestPreview() {
  const el = document.getElementById('latestScoresPreview');
  if (!userScores.length) {
    el.innerHTML = `<div class="text-muted text-sm text-center" style="padding:28px 0;">
      No scores yet.
      <a href="#" onclick="showPanel('scores',document.querySelector('[data-panel=scores]'));return false;" style="color:var(--gold);margin-left:4px;">Add your first score →</a>
    </div>`;
    return;
  }
  el.innerHTML = `<div class="scores-list">` +
    userScores.slice(0,3).map((s,i) => `
      <div class="score-row">
        <div class="score-rank ${i===0?'first':''}">${i+1}</div>
        <div class="score-main">
          <div class="score-number">${s.score}</div>
          <div class="score-date">${formatDate(s.played_date)}</div>
        </div>
        <div class="score-bar-wrap">
          <div class="score-bar" style="width:${Math.round((s.score/45)*100)}%"></div>
        </div>
        <div class="score-actions">
          <span class="badge badge-gold" style="font-size:0.7rem;">${s.score} pts</span>
        </div>
      </div>`).join('') +
  `</div>`;
}

// ── SCORES ────────────────────────────────────────────────────
async function loadScores() {
  try {
    const { data, error } = await sb
      .from('scores')
      .select('*')
      .eq('user_id', currentUser.id)
      .order('played_date', { ascending: false })
      .limit(5);

    if (error) throw error;
    userScores = data || [];
  } catch (e) {
    console.error('Scores error:', e.message);
    userScores = [];
  }
  renderScores();
}

function renderScores() {
  document.getElementById('statScores').textContent = userScores.length;
  const el = document.getElementById('scoresList');

  if (!userScores.length) {
    document.getElementById('scoreStats').classList.add('hidden');
    el.innerHTML = `<div class="score-empty">
      <div class="score-empty-icon">⛳</div>
      <h3>No scores logged yet</h3>
      <p class="text-sm text-muted">Enter your Stableford score (1–45) above to participate in monthly draws.</p>
    </div>`;
    return;
  }

  el.innerHTML = userScores.map((s, i) => `
    <div class="score-row" id="sr-${s.id}">
      <div class="score-rank ${i===0?'first':''}">${i+1}</div>
      <div class="score-main">
        <div class="score-number">${s.score}</div>
        <div class="score-date">${formatDate(s.played_date)}</div>
      </div>
      <div class="score-bar-wrap">
        <div class="score-bar" style="width:${Math.round((s.score/45)*100)}%"></div>
      </div>
      <div class="score-actions">
        <span class="badge badge-gold" style="font-size:0.7rem;">${s.score} pts</span>
        <button class="score-delete" onclick="deleteScore('${s.id}')" title="Delete score">🗑</button>
      </div>
    </div>`).join('');

  // Score stats
  const nums = userScores.map(s => s.score);
  document.getElementById('scoreHigh').textContent  = Math.max(...nums);
  document.getElementById('scoreLow').textContent   = Math.min(...nums);
  document.getElementById('scoreAvg').textContent   = (nums.reduce((a,b)=>a+b,0)/nums.length).toFixed(1);
  const trend = nums.length >= 2 ? (nums[0] > nums[1] ? '📈' : nums[0] < nums[1] ? '📉' : '➡️') : '—';
  document.getElementById('scoreTrend').textContent = trend;
  document.getElementById('scoreStats').classList.remove('hidden');
}

window.toggleAddScore = function() {
  const form = document.getElementById('addScoreForm');
  form.classList.toggle('open');
  if (form.classList.contains('open')) {
    // Set today as default date
    document.getElementById('scoreDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('newScore').focus();
  }
};

window.submitScore = async function() {
  const scoreVal = parseInt(document.getElementById('newScore').value);
  const dateVal  = document.getElementById('scoreDate').value;
  const btn      = document.getElementById('submitScoreBtn');

  if (!scoreVal || scoreVal < 1 || scoreVal > 45) return showToast('Score must be between 1 and 45.', 'error');
  if (!dateVal) return showToast('Please choose the date you played.', 'error');

  const future = new Date(dateVal) > new Date();
  if (future) return showToast('Date cannot be in the future.', 'error');

  setLoading(btn, true);

  try {
    // If already 5 scores, delete the oldest in JS (avoids trigger RLS issue)
    if (userScores.length >= 5) {
      const oldest = userScores[userScores.length - 1];
      await sb.from('scores').delete().eq('id', oldest.id).eq('user_id', currentUser.id);
    }

    const { error } = await sb.from('scores').insert({
      user_id: currentUser.id,
      score: scoreVal,
      played_date: dateVal
    });

    if (error) throw error;

    showToast(`Score of ${scoreVal} added! ⛳`, 'success');
    document.getElementById('newScore').value = '';
    document.getElementById('addScoreForm').classList.remove('open');
    await loadScores();
    renderLatestPreview();
  } catch(e) {
    showToast(e.message || 'Failed to save score.', 'error');
  }
  setLoading(btn, false);
};

window.deleteScore = async function(id) {
  if (!confirm('Remove this score from your record?')) return;
  const { error } = await sb.from('scores').delete().eq('id', id).eq('user_id', currentUser.id);
  if (error) return showToast(error.message, 'error');
  showToast('Score removed.', 'info');
  await loadScores();
  renderLatestPreview();
};

// ── DRAWS ─────────────────────────────────────────────────────
async function loadDraws() {
  const el = document.getElementById('drawsContent');
  try {
    const { data: draws, error } = await sb
      .from('draws')
      .select('*')
      .eq('status','published')
      .order('draw_date', { ascending: false })
      .limit(10);

    if (error) throw error;
    const drawCount = draws?.length || 0;
    document.getElementById('statDraws').textContent = drawCount;

    if (!drawCount) {
      el.innerHTML = `<div class="score-empty">
        <div class="score-empty-icon">🎰</div>
        <h3>No draws yet</h3>
        <p class="text-sm text-muted">Monthly draws are published by our admin team. Check back soon!</p>
      </div>`;
      return;
    }

    const userNums = userScores.map(s => s.score);
    el.innerHTML = draws.map(d => {
      const drawNums = d.draw_numbers || [];
      const matches  = drawNums.filter(n => userNums.includes(n));
      return `
        <div class="draw-card">
          <div>
            <div style="font-size:0.95rem;font-weight:500;margin-bottom:3px;">${d.name || 'Monthly Draw'}</div>
            <div class="text-muted text-sm">${formatDate(d.draw_date)}</div>
            ${matches.length >= 3 ? `<div class="badge badge-gold mt-8">🎯 ${matches.length}-Number Match!</div>` : ''}
          </div>
          <div>
            <div class="text-muted text-sm" style="margin-bottom:7px;font-size:0.7rem;letter-spacing:.1em;text-transform:uppercase;">Drawn Numbers</div>
            <div class="draw-numbers">
              ${drawNums.map(n=>`<div class="draw-ball ${matches.includes(n)?'match':''}">${n}</div>`).join('')}
            </div>
          </div>
          <div style="text-align:right;">
            <div class="text-muted text-sm">Prize Pool</div>
            <div style="font-family:'Cormorant Garamond',serif;font-size:1.5rem;color:var(--gold);">
              £${(d.prize_pool||0).toLocaleString()}
            </div>
            ${d.jackpot_rollover ? '<div class="badge badge-gold" style="font-size:0.7rem;margin-top:6px;">🔄 Jackpot Rollover</div>' : ''}
          </div>
        </div>`;
    }).join('');
  } catch(e) {
    el.innerHTML = `<p class="text-muted text-sm" style="padding:20px;">
      Draw history unavailable: ${e.message}
    </p>`;
  }
}

// ── CHARITY ───────────────────────────────────────────────────
async function loadCharityPanel() {
  const pct = currentProfile?.charity_percentage || 10;
  document.getElementById('changePct').value      = pct;
  document.getElementById('changePctLabel').textContent = pct;
  document.getElementById('calcPct').value        = pct;
  document.getElementById('calcPctLabel').textContent   = pct;

  document.getElementById('changePct').addEventListener('input', function(){
    document.getElementById('changePctLabel').textContent = this.value;
  });
  document.getElementById('calcPct').addEventListener('input', function(){
    document.getElementById('calcPctLabel').textContent = this.value;
    calcContribution();
  });

  // Set calculator plan
  const planVal = currentProfile?.plan === 'yearly' ? '119.99' : '14.99';
  document.getElementById('calcPlan').value = planVal;
  calcContribution();

  // Load charity dropdown
  await populateCharityDropdowns();
  renderCharityDetail();
  renderCharityStrip();
}

async function populateCharityDropdowns() {
  const sel = document.getElementById('changeCharity');
  const currentId = currentProfile?.charity_id || '';

  try {
    const { data } = await sb.from('charities').select('id,name').eq('active',true);
    if (data?.length) {
      sel.innerHTML = data.map(c =>
        `<option value="${c.id}" ${c.id === currentId ? 'selected' : ''}>${c.name}</option>`
      ).join('');
      return;
    }
  } catch {}

  // Fallback static list
  const fallback = [
    { id:'golf-foundation',  name:'Golf Foundation' },
    { id:'cancer-research',  name:'Cancer Research UK' },
    { id:'macmillan',        name:'Macmillan Cancer Support' },
    { id:'mind',             name:'Mind Mental Health' }
  ];
  sel.innerHTML = fallback.map(c =>
    `<option value="${c.id}" ${c.id === currentId ? 'selected' : ''}>${c.name}</option>`
  ).join('');
}

function renderCharityDetail() {
  const el  = document.getElementById('charityDetail');
  const pct = currentProfile?.charity_percentage || 10;
  const cid = currentProfile?.charity_id;
  const name = cid ? cid.replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()) : 'No Charity Selected';
  const planAmt = currentProfile?.plan === 'yearly' ? (119.99/12) : 14.99;
  const contrib = ((pct/100) * planAmt).toFixed(2);

  el.innerHTML = `
    <div class="charity-info-card" style="margin-bottom:20px;">
      <div class="user-avatar" style="width:52px;height:52px;font-size:1.4rem;flex-shrink:0;background:linear-gradient(135deg,var(--green),var(--green-light));">💚</div>
      <div class="charity-info">
        <h3>${name}</h3>
        <p>Your subscription supports this charity with ${pct}% of your monthly fee.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;">
          <span class="badge badge-green">${pct}% contribution</span>
          <span class="badge badge-gold">~£${contrib}/month</span>
        </div>
        <div class="contribution-bar-wrap">
          <div class="contribution-bar" style="width:${pct*2}%"></div>
        </div>
      </div>
    </div>`;
}

window.calcContribution = function() {
  const fee = parseFloat(document.getElementById('calcPlan').value) || 14.99;
  const pct = parseInt(document.getElementById('calcPct').value) || 10;
  document.getElementById('calcPctLabel').textContent = pct;

  const charity  = (fee * pct / 100).toFixed(2);
  const prize    = (fee * 0.50).toFixed(2);
  const platform = (fee - parseFloat(charity) - parseFloat(prize)).toFixed(2);

  document.getElementById('calcFee').textContent     = `£${fee.toFixed(2)}`;
  document.getElementById('calcCharity').textContent = `£${charity}`;
  document.getElementById('calcPrize').textContent   = `£${prize}`;
  document.getElementById('calcPlatform').textContent= `£${Math.max(0,parseFloat(platform)).toFixed(2)}`;
};

window.updateCharity = async function() {
  const cid = document.getElementById('changeCharity').value;
  const pct = parseInt(document.getElementById('changePct').value);

  const { error } = await sb.from('profiles').update({
    charity_id: cid,
    charity_percentage: pct
  }).eq('id', currentUser.id);

  if (error) return showToast(error.message, 'error');

  currentProfile.charity_id = cid;
  currentProfile.charity_percentage = pct;
  renderCharityDetail();
  renderCharityStrip();
  showToast('Charity preferences saved!', 'success');
};

// ── WINNINGS ──────────────────────────────────────────────────
async function loadWinnings() {
  try {
    const { data: wins } = await sb
      .from('winners')
      .select('*, draws(name, draw_date)')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: false });

    const ws = wins || [];
    const total   = ws.reduce((s,w)=>s+(w.prize_amount||0),0);
    const paid    = ws.filter(w=>w.payment_status==='paid').reduce((s,w)=>s+(w.prize_amount||0),0);
    const pending = total - paid;

    document.getElementById('statWon').textContent  = `£${total.toFixed(0)}`;
    document.getElementById('statWonSub').textContent = `${ws.length} prize${ws.length!==1?'s':''}`;
    document.getElementById('wTotal').textContent   = `£${total.toFixed(2)}`;
    document.getElementById('wPaid').textContent    = `£${paid.toFixed(2)}`;
    document.getElementById('wPending').textContent = `£${pending.toFixed(2)}`;

    // Proof upload: show if any pending wins exist
    const pendingWins = ws.filter(w => w.payment_status === 'pending' && !w.proof_url);
    if (pendingWins.length) {
      document.getElementById('proofUploadSection').classList.remove('hidden');
      document.getElementById('proofWinnerSelect').innerHTML = pendingWins.map(w =>
        `<option value="${w.id}">${w.draws?.name || 'Draw'} — £${w.prize_amount} (${w.match_count}-match)</option>`
      ).join('');
    }

    const el = document.getElementById('winningsContent');
    if (!ws.length) {
      el.innerHTML = `<div class="score-empty">
        <div class="score-empty-icon">🏆</div>
        <h3>No prizes yet</h3>
        <p class="text-sm text-muted">Keep entering draws! Your score might be the winning combination.</p>
      </div>`;
      return;
    }

    const statusColors = { paid:'badge-green', verified:'badge-gold', pending:'badge-grey', rejected:'badge-red' };
    el.innerHTML = ws.map(w => `
      <div class="draw-card" style="margin-bottom:12px;">
        <div>
          <div style="font-weight:500;">${w.draws?.name || 'Draw'}</div>
          <div class="text-muted text-sm">${w.draws?.draw_date ? formatDate(w.draws.draw_date) : '—'}</div>
          <div class="badge badge-gold mt-8">${w.match_count}-Number Match</div>
        </div>
        <div style="text-align:right;">
          <div style="font-family:'Cormorant Garamond',serif;font-size:1.5rem;color:var(--gold);">£${(w.prize_amount||0).toFixed(2)}</div>
          <div class="badge ${statusColors[w.payment_status]||'badge-grey'} mt-8">${w.payment_status}</div>
        </div>
      </div>`).join('');
  } catch(e) {
    document.getElementById('winningsContent').innerHTML = `<p class="text-muted text-sm" style="padding:20px;">Winnings unavailable: ${e.message}</p>`;
  }
}

window.submitProof = async function() {
  const winnerId = document.getElementById('proofWinnerSelect').value;
  const url      = document.getElementById('proofUrl').value.trim();
  if (!url) return showToast('Please paste a URL to your screenshot.', 'error');
  if (!url.startsWith('http')) return showToast('Please enter a valid URL.', 'error');

  const { error } = await sb.from('winners')
    .update({ proof_url: url, payment_status: 'verified' })
    .eq('id', winnerId).eq('user_id', currentUser.id);

  if (error) return showToast(error.message, 'error');
  showToast('Proof submitted! Admin will review shortly.', 'success');
  await loadWinnings();
};

// ── SUBSCRIPTION PANEL ────────────────────────────────────────
function renderSubscriptionPanel() {
  const p = currentProfile || {};
  const plan     = p.plan || 'monthly';
  const status   = p.subscription_status || 'active';
  const start    = p.subscription_start ? formatDate(p.subscription_start) : '—';
  const planAmt  = plan === 'yearly' ? 119.99 : 14.99;
  const contrib  = ((p.charity_percentage||10)/100 * planAmt).toFixed(2);

  document.getElementById('subscriptionContent').innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px;padding-bottom:20px;border-bottom:1px solid var(--border);margin-bottom:20px;">
        <div>
          <div class="stat-card-label">Current Plan</div>
          <div style="font-family:'Cormorant Garamond',serif;font-size:2.2rem;font-weight:300;">${plan.charAt(0).toUpperCase()+plan.slice(1)}</div>
          <div style="color:var(--gold);font-size:1.05rem;margin-top:2px;">${plan==='yearly'?'£119.99 / year':'£14.99 / month'}</div>
          ${plan==='yearly'?'<div class="badge badge-green mt-8">Save £59.89 vs monthly</div>':''}
        </div>
        <span class="badge ${status==='active'?'badge-green':'badge-red'}" style="font-size:0.88rem;padding:8px 16px;">
          ${status==='active'?'● Active':'● Inactive'}
        </span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:18px;margin-bottom:20px;">
        <div><div class="stat-card-label">Member Since</div><div style="font-size:0.9rem;">${start}</div></div>
        <div><div class="stat-card-label">Charity %</div><div style="font-size:0.9rem;">${p.charity_percentage||10}%</div></div>
        <div><div class="stat-card-label">Monthly Charity</div><div style="font-size:0.9rem;color:var(--success);">~£${contrib}</div></div>
        <div><div class="stat-card-label">Draw Access</div>
          <div style="font-size:0.9rem;color:${status==='active'?'var(--success)':'var(--error)'};">
            ${status==='active'?'✓ Eligible':'✕ Inactive'}
          </div>
        </div>
      </div>
      <div class="divider" style="margin:0 0 16px;"></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-outline btn-sm" onclick="showToast('Stripe billing portal coming soon — add your Stripe keys.','info')">Manage Billing</button>
        <button class="btn btn-ghost btn-sm" onclick="showPanel('charity',document.querySelector(\'[data-panel=charity]\'))">Change Charity</button>
        <button class="btn btn-danger btn-sm" onclick="showToast('To cancel your subscription, please contact support@greendraw.co','info')">Cancel Subscription</button>
      </div>
    </div>
    <div class="card" style="background:linear-gradient(135deg,rgba(26,107,58,0.08),rgba(201,168,76,0.04));border-color:rgba(201,168,76,0.2);">
      <div style="font-size:0.82rem;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--gold);margin-bottom:10px;">Want to save more?</div>
      <p class="text-muted text-sm" style="margin-bottom:12px;">Switch to the yearly plan and save £59.89 — that's 2 months free.</p>
      <button class="btn btn-gold btn-sm" onclick="showToast('Plan change coming soon. Upgrade via billing portal.','info')">Upgrade to Yearly →</button>
    </div>`;
}

// ── PROFILE PANEL ─────────────────────────────────────────────
function renderProfilePanel() {
  const p     = currentProfile || {};
  const name  = p.full_name || '';
  const parts = name.split(' ');
  const first = p.first_name || parts[0] || '';
  const last  = p.last_name  || parts.slice(1).join(' ') || '';
  const email = currentUser.email || '';
  const init  = ((first[0]||'')+(last[0]||'')).toUpperCase() || email[0]?.toUpperCase() || 'U';

  document.getElementById('profileAvatar').textContent = init.slice(0,2);
  document.getElementById('profileName').textContent   = `${first} ${last}`.trim() || email;
  document.getElementById('profileEmail').textContent  = email;
  document.getElementById('profileRole').textContent   = p.role === 'admin' ? '👑 Admin' : '🏌️ Member';
  document.getElementById('pfFirst').value  = first;
  document.getElementById('pfLast').value   = last;
  document.getElementById('pfEmail').value  = email;
}

window.saveProfile = async function() {
  const first = document.getElementById('pfFirst').value.trim();
  const last  = document.getElementById('pfLast').value.trim();
  if (!first) return showToast('First name cannot be empty.', 'error');

  const btn = document.getElementById('saveProfileBtn');
  setLoading(btn, true);

  const { error } = await sb.from('profiles').update({
    first_name: first,
    last_name:  last,
    full_name:  `${first} ${last}`.trim()
  }).eq('id', currentUser.id);

  setLoading(btn, false);
  if (error) return showToast(error.message, 'error');

  currentProfile.first_name = first;
  currentProfile.last_name  = last;
  currentProfile.full_name  = `${first} ${last}`.trim();
  renderUserInfo();
  showToast('Profile updated successfully!', 'success');
};

window.changePassword = async function() {
  const pwd  = document.getElementById('pfNewPwd').value;
  const conf = document.getElementById('pfConfirmPwd').value;
  if (pwd.length < 8)  return showToast('Password must be at least 8 characters.', 'error');
  if (pwd !== conf)    return showToast('Passwords do not match.', 'error');

  const { error } = await sb.auth.updateUser({ password: pwd });
  if (error) return showToast(error.message, 'error');

  document.getElementById('pfNewPwd').value     = '';
  document.getElementById('pfConfirmPwd').value = '';
  showToast('Password updated!', 'success');
};

// ── NOTIFICATIONS ─────────────────────────────────────────────
async function loadNotifications() {
  try {
    const { data } = await sb
      .from('notifications')
      .select('*')
      .eq('user_id', currentUser.id)
      .eq('read', false)
      .limit(10);

    const count = data?.length || 0;
    const badge = document.getElementById('notifCount');
    if (count > 0) {
      badge.textContent = count;
      badge.classList.remove('hidden');
    }
  } catch { /* notifications table may not exist yet */ }
}

// ── LOGOUT ────────────────────────────────────────────────────
window.logout = async function() {
  await sb.auth.signOut();
  window.location.href = '../index.html';
};
