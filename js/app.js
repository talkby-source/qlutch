// js/app.js - Main Application Logic with Steam OpenID

let currentUser = null;
let eloChart = null;
let profileRef = null;
let matchesRef = null;

// ========================================
// YOUR SITE URL (change this!)
// ========================================
const SITE_URL = window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '/');
const RETURN_URL = SITE_URL + 'index.html';

// ========================================
// STEAM OPENID AUTH
// ========================================

function loginWithSteam() {
    // Build Steam OpenID URL
    const steamOpenIdUrl = 'https://steamcommunity.com/openid/login';
    
    const params = new URLSearchParams({
        'openid.ns': 'http://specs.openid.net/auth/2.0',
        'openid.mode': 'checkid_setup',
        'openid.return_to': RETURN_URL,
        'openid.realm': window.location.origin,
        'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
        'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
    });
    
    window.location.href = steamOpenIdUrl + '?' + params.toString();
}

function handleSteamCallback() {
    const urlParams = new URLSearchParams(window.location.search);
    
    // Check if this is a Steam OpenID callback
    const claimedId = urlParams.get('openid.claimed_id');
    if (!claimedId) return false;
    
    // Extract Steam ID from claimed_id
    // Format: https://steamcommunity.com/openid/id/76561198xxxxxxxxx
    const steamIdMatch = claimedId.match(/\/openid\/id\/(\d+)/);
    if (!steamIdMatch) {
        showToast('Steam не вернул ID аккаунта. Попробуй войти ещё раз.', 'error');
        return false;
    }
    
    const steamId64 = steamIdMatch[1];
    
    // Show loading
    document.getElementById('loading-overlay').classList.remove('hidden');
    
    // Clean URL (remove OpenID params)
    window.history.replaceState({}, document.title, window.location.pathname);
    
    // Process the login
    processSteamLogin(steamId64);
    return true;
}

async function processSteamLogin(steamId64) {
    try {
        // Check if user already exists in Firebase
        const snapshot = await database.ref('users/' + steamId64).once('value');
        
        if (snapshot.exists()) {
            // Existing user — update avatar/nickname from Steam
            const existingData = snapshot.val();
            
            // Try to get fresh Steam data
            const steamProfile = await getSteamProfile(steamId64);
            
            // Update nickname and avatar
            await database.ref('users/' + steamId64).update({
                nickname: steamProfile.nickname,
                avatar: steamProfile.avatar,
                lastLogin: new Date().toISOString()
            });
            
            currentUser = { 
                id: steamId64, 
                ...existingData, 
                nickname: steamProfile.nickname,
                avatar: steamProfile.avatar
            };
        } else {
            // New user — get Steam profile and create
            const steamProfile = await getSteamProfile(steamId64);
            
            const newUser = {
                steamId: steamId64,
                nickname: steamProfile.nickname,
                avatar: steamProfile.avatar,
                profileUrl: steamProfile.profileUrl || `https://steamcommunity.com/profiles/${steamId64}`,
                elo: 1000,
                totalKills: 0,
                totalDeaths: 0,
                totalAssists: 0,
                totalMatches: 0,
                wins: 0,
                losses: 0,
                joinDate: new Date().toISOString(),
                lastLogin: new Date().toISOString()
            };
            
            await database.ref('users/' + steamId64).set(newUser);
            currentUser = { id: steamId64, ...newUser };
        }
        
        // Save to localStorage
        localStorage.setItem('qlutch_user', JSON.stringify(currentUser));
        
        // Hide loading
        document.getElementById('loading-overlay').classList.add('hidden');
        
        updateAuthUI();
        showProfile();
        showToast(`Привет, ${escapeHtml(currentUser.nickname)}!`, 'success');

    } catch (error) {
        console.error('Steam login error:', error);
        document.getElementById('loading-overlay').classList.add('hidden');
        showToast('Не удалось войти через Steam. Попробуй ещё раз.', 'error');
    }
}

function logout() {
    currentUser = null;
    localStorage.removeItem('qlutch_user');
    updateAuthUI();
    hideProfile();
    setActiveNav('leaderboard');
    window.scrollTo({ top: 0 });
    showToast('Ты вышел из аккаунта', 'info');
}

function checkStoredAuth() {
    const stored = localStorage.getItem('qlutch_user');
    if (stored) {
        currentUser = JSON.parse(stored);
        
        // Refresh from Firebase
        database.ref('users/' + currentUser.id).once('value').then(snapshot => {
            if (snapshot.exists()) {
                currentUser = { id: currentUser.id, ...snapshot.val() };
                localStorage.setItem('qlutch_user', JSON.stringify(currentUser));
                updateAuthUI();
            } else {
                // User deleted from DB
                logout();
            }
        });

        updateAuthUI();
        showProfile();
    }
}

function updateAuthUI() {
    const authSection = document.getElementById('auth-section');
    const userSection = document.getElementById('user-section');
    
    if (currentUser) {
        authSection.classList.add('hidden');
        userSection.classList.remove('hidden');
        document.getElementById('user-avatar').src = currentUser.avatar;
        document.getElementById('user-name').textContent = currentUser.nickname;
    } else {
        authSection.classList.remove('hidden');
        userSection.classList.add('hidden');
    }
}

function toggleUserMenu() {
    const menu = document.getElementById('user-menu');
    menu.classList.toggle('hidden');
}

// Close menu on outside click
document.addEventListener('click', (e) => {
    const userSection = document.querySelector('.user-section');
    const menu = document.getElementById('user-menu');
    if (userSection && !userSection.contains(e.target)) {
        menu?.classList.add('hidden');
    }
});

// ========================================
// PROFILE
// ========================================

function showProfile(userId) {
    const targetId = userId || (currentUser ? currentUser.id : null);
    if (!targetId) return;
    
    document.getElementById('hero-section').classList.add('hidden');
    document.getElementById('leaderboard-section').classList.add('hidden');
    document.getElementById('profile-section').classList.remove('hidden');
    setActiveNav('home');

    // Drop listeners from a previously opened profile so they don't overwrite this one
    if (profileRef) profileRef.off();
    if (matchesRef) matchesRef.off();
    profileRef = database.ref('users/' + targetId);
    
    // Load user data
    profileRef.on('value', snapshot => {
        if (!snapshot.exists()) return;
        
        const user = snapshot.val();
        const elo = user.elo || 1000;
        const level = getLevel(elo);
        
        // Profile avatar & name
        document.getElementById('profile-avatar').src = user.avatar || `https://api.dicebear.com/7.x/identicon/svg?seed=${targetId}`;
        document.getElementById('profile-nickname').textContent = user.nickname || 'Без имени';
        document.getElementById('profile-level-name').textContent = `Уровень ${level.level}`;

        // ELO number with level color
        const eloBig = document.getElementById('profile-elo-big');
        eloBig.textContent = elo;
        eloBig.style.color = level.color;
        
        // Level badge
        document.getElementById('profile-level-badge').innerHTML = getLevelHTML(elo, 'lg');
        
        // Banner color
        const bannerBg = document.getElementById('profile-banner-level-bg');
        bannerBg.style.background = `linear-gradient(135deg, ${level.color} 0%, transparent 60%)`;
        
        // ELO progress bar
        const progress = getEloProgress(elo);
        const progressFill = document.getElementById('profile-elo-progress');
        progressFill.style.width = progress + '%';
        progressFill.style.backgroundColor = level.color;
        
        // Progress text
        if (level.level < 10) {
            const nextLevel = ELO_LEVELS[level.level];
            const remaining = nextLevel.min - elo;
            document.getElementById('profile-elo-progress-text').textContent =
                `${remaining} ELO до уровня ${level.level + 1}`;
        } else {
            document.getElementById('profile-elo-progress-text').textContent = 'Максимальный уровень';
        }

        // Member since
        document.getElementById('profile-member-since').innerHTML = user.joinDate
            ? `<i class="fas fa-calendar" aria-hidden="true"></i> С ${new Date(user.joinDate).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}`
            : '';
        
        // Steam profile link
        const steamLink = document.getElementById('profile-steam-link');
        steamLink.href = user.profileUrl || `https://steamcommunity.com/profiles/${targetId}`;
        
        // Stats
        const matches = (user.wins || 0) + (user.losses || 0);
        const winrate = matches > 0 ? ((user.wins || 0) / matches * 100).toFixed(1) : 0;
        const kd = (user.totalDeaths || 0) > 0 ? 
            ((user.totalKills || 0) / user.totalDeaths).toFixed(2) : 
            (user.totalKills || 0).toFixed(2);
        const avgKills = matches > 0 ? ((user.totalKills || 0) / matches).toFixed(1) : 0;
        
        document.getElementById('stat-matches').textContent = matches;
        document.getElementById('stat-wins').textContent = user.wins || 0;
        document.getElementById('stat-winrate').textContent = winrate + '%';
        document.getElementById('stat-kills').textContent = user.totalKills || 0;
        document.getElementById('stat-deaths').textContent = user.totalDeaths || 0;
        document.getElementById('stat-assists').textContent = user.totalAssists || 0;
        document.getElementById('stat-kd').textContent = kd;
        document.getElementById('stat-avg-kills').textContent = avgKills;
    });
    
    // Load match history
    loadMatchHistory(targetId);
    
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function hideProfile() {
    // The signed-in owner doesn't need the sign-in intro
    document.getElementById('hero-section').classList.toggle('hidden', !!currentUser);
    document.getElementById('leaderboard-section').classList.remove('hidden');
    document.getElementById('profile-section').classList.add('hidden');
}

function setActiveNav(page) {
    document.querySelectorAll('.nav-link').forEach(l => l.classList.toggle('active', l.dataset.page === page));
}

function loadMatchHistory(userId) {
    matchesRef = database.ref('matches/' + userId).orderByChild('timestamp');
    matchesRef.on('value', snapshot => {
        const matchList = document.getElementById('match-list');
        matchList.innerHTML = '';
        
        if (!snapshot.exists()) {
            matchList.innerHTML = `
                <div class="no-matches">
                    <i class="fas fa-crosshairs" aria-hidden="true"></i>
                    <p>Матчей пока нет</p>
                    <p>Добавь первый матч в админке, и здесь появится история.</p>
                </div>
            `;
            updateEloChart([]);
            return;
        }
        
        const matches = [];
        snapshot.forEach(child => {
            matches.push({ id: child.key, ...child.val() });
        });
        
        matches.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        
        updateEloChart(matches);
        
        matches.forEach(match => {
            const isWin = match.result === 'win';
            const eloChange = match.eloChange || 0;
            const date = match.timestamp ? new Date(match.timestamp) : new Date();
            
            const matchEl = document.createElement('div');
            matchEl.className = 'match-item';
            matchEl.innerHTML = `
                <div class="match-result ${isWin ? 'win' : 'loss'}">${isWin ? 'Победа' : 'Поражение'}</div>
                <div class="match-score">
                    ${match.scoreTeam != null
                        ? `<span class="${isWin ? 'win' : 'loss'}">${match.scoreTeam}</span><span class="match-score-sep">:</span><span>${match.scoreEnemy}</span>`
                        : '<span class="match-score-empty">счёт не указан</span>'}
                </div>
                <div class="match-info">
                    <div class="match-stats">
                        <div class="match-stat">
                            <span class="match-stat-value">${match.kills || 0}</span>
                            <span class="match-stat-label">убийства</span>
                        </div>
                        <div class="match-stat">
                            <span class="match-stat-value">${match.deaths || 0}</span>
                            <span class="match-stat-label">смерти</span>
                        </div>
                        <div class="match-stat">
                            <span class="match-stat-value">${match.assists || 0}</span>
                            <span class="match-stat-label">ассисты</span>
                        </div>
                    </div>
                    <div class="match-place">${match.place ? `${match.place}-й в команде` : ''}</div>
                </div>
                <div class="match-elo-change ${eloChange >= 0 ? 'positive' : 'negative'}">
                    ${eloChange >= 0 ? '+' : '−'}${Math.abs(eloChange)}
                </div>
                <div class="match-date">
                    ${date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                    <span class="match-time">${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
            `;
            matchList.appendChild(matchEl);
        });
    });
}

// ========================================
// ELO CHART (with level colors)
// ========================================

function updateEloChart(matches) {
    const ctx = document.getElementById('elo-chart');
    if (!ctx) return;
    
    if (eloChart) {
        eloChart.destroy();
    }
    
    if (matches.length === 0) return;
    
    const sorted = [...matches].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    
    // Start from the recorded pre-match ELO when available (players may not start at 1000)
    let runningElo = sorted[0].eloBefore ?? 1000;
    const eloData = [runningElo];
    const labels = ['Старт'];
    const pointColors = [getLevel(runningElo).color];

    sorted.forEach((match, index) => {
        runningElo = match.eloAfter ?? Math.max(0, runningElo + (match.eloChange || 0));
        eloData.push(runningElo);
        labels.push(`${index + 1}`);
        pointColors.push(getLevel(runningElo).color);
    });
    
    // Get current level color for the line
    const currentLevel = getLevel(runningElo);
    
    Chart.defaults.font.family = "'Inter', -apple-system, 'Segoe UI', sans-serif";
    eloChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'ELO',
                data: eloData,
                borderColor: currentLevel.color,
                borderWidth: 2,
                backgroundColor: currentLevel.bgColor,
                fill: true,
                tension: 0.3,
                pointRadius: eloData.length > 30 ? 0 : 3,
                pointBackgroundColor: pointColors,
                pointBorderColor: pointColors,
                pointHoverRadius: 5,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#222224',
                    titleColor: '#fafafa',
                    bodyColor: '#a1a1aa',
                    borderColor: '#34343a',
                    borderWidth: 1,
                    padding: 10,
                    displayColors: false,
                    titleFont: { family: 'Inter', weight: '600' },
                    bodyFont: { family: 'Inter' },
                    callbacks: {
                        title: (items) => items[0].label === 'Старт' ? 'Старт' : `Матч ${items[0].label}`,
                        label: (item) => {
                            const elo = item.parsed.y;
                            return `ELO ${elo} · уровень ${getLevel(elo).level}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    border: { color: '#262628' },
                    ticks: { color: '#8a8a93', font: { family: 'Inter', size: 11 }, maxTicksLimit: 8 }
                },
                y: {
                    grid: { color: '#262628' },
                    border: { display: false },
                    ticks: { color: '#8a8a93', font: { family: 'Inter', size: 11 }, maxTicksLimit: 6 }
                }
            },
            interaction: { intersect: false, mode: 'index' }
        }
    });
}

// ========================================
// LEADERBOARD
// ========================================

function loadLeaderboard() {
    database.ref('users').orderByChild('elo').on('value', snapshot => {
        const tbody = document.getElementById('leaderboard-body');
        tbody.innerHTML = '';
        
        if (!snapshot.exists()) {
            tbody.innerHTML = '<tr><td colspan="7" class="table-empty">Игроков пока нет</td></tr>';
            return;
        }
        
        const users = [];
        snapshot.forEach(child => {
            users.push({ id: child.key, ...child.val() });
        });
        
        users.sort((a, b) => (b.elo || 0) - (a.elo || 0));
        
        users.forEach((user, index) => {
            const rank = index + 1;
            const elo = user.elo || 1000;
            const level = getLevel(elo);
            const matches = (user.wins || 0) + (user.losses || 0);
            const winrate = matches > 0 ? ((user.wins || 0) / matches * 100).toFixed(1) : '0.0';
            const kd = (user.totalDeaths || 0) > 0 ? 
                ((user.totalKills || 0) / user.totalDeaths).toFixed(2) : 
                (user.totalKills || 0).toFixed(2);
            
            let winrateClass = 'winrate-mid';
            if (parseFloat(winrate) >= 55) winrateClass = 'winrate-good';
            else if (parseFloat(winrate) < 45) winrateClass = 'winrate-bad';
            
            let rankClass = '';
            if (rank === 1) rankClass = 'rank-1';
            else if (rank === 2) rankClass = 'rank-2';
            else if (rank === 3) rankClass = 'rank-3';
            
            const isMe = currentUser && currentUser.id === user.id;
            const row = document.createElement('tr');
            if (isMe) row.className = 'is-me';
            row.tabIndex = 0;
            row.onclick = () => showProfile(user.id);
            row.onkeydown = (e) => { if (e.key === 'Enter') showProfile(user.id); };
            row.innerHTML = `
                <td class="rank-cell ${rankClass}">${rank}</td>
                <td>
                    <div class="player-cell">
                        <img src="${escapeHtml(user.avatar || 'https://api.dicebear.com/7.x/identicon/svg?seed=' + user.id)}" alt="">
                        <span class="player-name">${escapeHtml(user.nickname || 'Без имени')}</span>${isMe ? '<span class="player-you">это ты</span>' : ''}
                    </div>
                </td>
                <td>
                    <div class="level-cell">
                        ${getLevelHTML(elo, 'md')}
                    </div>
                </td>
                <td class="elo-cell" style="color: ${level.color}">${elo}</td>
                <td class="kd-cell">${kd}</td>
                <td>${matches}</td>
                <td class="${winrateClass}">${winrate}%</td>
            `;
            tbody.appendChild(row);
        });
    });
}

// ========================================
// LEVEL SHOWCASE (Hero section)
// ========================================

function renderLevelShowcase() {
    const grid = document.getElementById('level-showcase-grid');
    if (!grid) return;
    
    grid.innerHTML = '';
    
    ELO_LEVELS.forEach(level => {
        const item = document.createElement('div');
        item.className = 'level-showcase-item';
        
        const eloRange = level.level === 10 ? '2001+' : level.level === 1 ? `до ${level.max}` : `${level.min}–${level.max}`;
        
        item.innerHTML = `
            ${getLevelHTML(level.min, 'md')}
            <span class="level-elo-range">${eloRange}</span>
        `;
        
        grid.appendChild(item);
    });
}

// ========================================
// NAV LINKS
// ========================================

document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
        e.preventDefault();
        const page = link.dataset.page;

        if (page !== 'leaderboard' && !currentUser) {
            showToast('Войди через Steam, чтобы увидеть свой профиль и матчи', 'info');
            return;
        }

        if (page === 'home') {
            showProfile();
        } else if (page === 'leaderboard') {
            hideProfile();
            setActiveNav('leaderboard');
            document.getElementById('leaderboard-section').scrollIntoView({ behavior: 'smooth' });
        } else if (page === 'matches') {
            showProfile();
            setActiveNav('matches');
            setTimeout(() => {
                document.querySelector('.match-history-section')?.scrollIntoView({ behavior: 'smooth' });
            }, 50);
        }
    });
});

// ========================================
// TOAST NOTIFICATIONS
// ========================================

function showToast(message, type = 'info') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
        success: 'fas fa-check-circle',
        error: 'fas fa-exclamation-circle',
        info: 'fas fa-info-circle'
    };
    
    const colors = {
        success: 'var(--win)',
        error: 'var(--loss)',
        info: 'var(--accent)'
    };
    
    toast.innerHTML = `<i class="${icons[type] || icons.info}" style="color: ${colors[type] || colors.info}"></i> ${message}`;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ========================================
// INITIALIZATION
// ========================================

document.addEventListener('DOMContentLoaded', () => {
    // Check for Steam OpenID callback FIRST
    const isSteamCallback = handleSteamCallback();
    
    if (!isSteamCallback) {
        // Normal page load — check stored auth
        checkStoredAuth();
        if (!currentUser) setActiveNav('leaderboard');
    }
    
    loadLeaderboard();
    renderLevelShowcase();
});
