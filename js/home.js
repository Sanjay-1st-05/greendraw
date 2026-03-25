// HOME PAGE JS

// ── Navbar scroll effect ──────────────────────────────────────
window.addEventListener('scroll', () => {
  const nav = document.getElementById('navbar');
  if (window.scrollY > 50) nav.style.background = 'rgba(11,13,12,0.97)';
  else nav.style.background = 'rgba(11,13,12,0.8)';
});

// ── Mobile hamburger ──────────────────────────────────────────
document.getElementById('hamburger').addEventListener('click', () => {
  document.getElementById('navLinks').classList.toggle('open');
});

// ── Auth state → show/hide nav login ─────────────────────────
(async () => {
  try {
    const user = await getCurrentUser();
    const loginBtn = document.getElementById('navLogin');
    if (user) {
      loginBtn.textContent = 'Dashboard';
      loginBtn.href = 'pages/dashboard.html';
    }
  } catch (e) { /* supabase not configured yet */ }
})();

// ── Load charities from Supabase ──────────────────────────────
async function loadCharities() {
  const grid = document.getElementById('charitiesGrid');

  try {
    const { data, error } = await sb
      .from('charities')
      .select('*')
      .eq('active', true)
      .limit(3);

    if (error || !data || data.length === 0) {
      renderFallbackCharities(grid);
      return;
    }

    grid.innerHTML = data.map(c => `
      <div class="charity-card">
        <img class="charity-img"
          src="${c.image_url || 'https://images.unsplash.com/photo-1593113598332-cd288d649433?w=600&q=80'}"
          alt="${c.name}"
          loading="lazy" />
        <div class="charity-body">
          <div class="charity-name">${c.name}</div>
          <p class="charity-desc">${c.description}</p>
          <span class="charity-tag">${c.category || 'Charity'}</span>
        </div>
      </div>
    `).join('');
  } catch (e) {
    renderFallbackCharities(grid);
  }
}

function renderFallbackCharities(grid) {
  const charities = [
    {
      name: 'Golf Foundation',
      desc: 'Empowering young people through golf — building confidence, resilience, and life skills across the UK.',
      tag: 'Youth & Sports',
      img: 'https://images.unsplash.com/photo-1535131749006-b7f58c99034b?w=600&q=80'
    },
    {
      name: 'Cancer Research UK',
      desc: 'World-leading cancer research to help defeat cancer and save lives across all communities.',
      tag: 'Health & Research',
      img: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=600&q=80'
    },
    {
      name: 'Macmillan Cancer Support',
      desc: 'Supporting people living with cancer — from diagnosis through treatment and beyond.',
      tag: 'Support Services',
      img: 'https://images.unsplash.com/photo-1559028012-481c04fa702d?w=600&q=80'
    }
  ];

  grid.innerHTML = charities.map(c => `
    <div class="charity-card">
      <img class="charity-img" src="${c.img}" alt="${c.name}" loading="lazy" />
      <div class="charity-body">
        <div class="charity-name">${c.name}</div>
        <p class="charity-desc">${c.desc}</p>
        <span class="charity-tag">${c.tag}</span>
      </div>
    </div>
  `).join('');
}

// ── Intersection Observer for scroll animations ───────────────
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.style.opacity = '1';
      entry.target.style.transform = 'translateY(0)';
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll('.step-card, .prize-tier, .plan-card').forEach(el => {
  el.style.opacity = '0';
  el.style.transform = 'translateY(28px)';
  el.style.transition = 'opacity 0.55s ease, transform 0.55s ease';
  observer.observe(el);
});

// ── Init ──────────────────────────────────────────────────────
loadCharities();
