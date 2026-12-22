// js/admin.js - Admin Panel Logic (Updated with Level Colors)

const ADMIN_PASSWORD = 'qlutch_admin_2025';

let isAdminLoggedIn = false;
let allPlayers = {};
let selectedPlayerId = null;
let matchResult = 'win';
let matchPlace = 1;

// ========================================
// ADMIN AUTH
// ========================================

function adminLogin() {
    const password = document.getElementById('admin-password').value;
    
    if (password === ADMIN_PASSWORD) {
        isAdminLoggedIn = true;
        sessionStorage.setItem('admin_logged_in', 'true');
        document.getElementById('admin-login').classList.add('hidden');
        document.getElementById('admin-dashboard').classList.remove('hidden');
        loadAllPlayers();
        showToast('Вход выполнен', 'success');
    } else {
        document.getElementById('login-error').classList.remove('hidden');
        document.getElementById('admin-password').value = '';
        setTimeout(() => {
            document.getElementById('login-error').classList.add('hidden');
        }, 3000);
    }
}

// Check session
if (sessionStorage.getItem('admin_logged_in') === 'true') {
    isAdminLoggedIn = true;
    document.addEventListener('DOMContentLoaded', () => {
        document.getElementById('admin-login').classList.add('hidden');
        document.getElementById('admin-dashboard').classList.remove('hidden');
        loadAllPlayers();
    });
}

// ========================================
// LOAD ALL PLAYERS
// ========================================

function loadAllPlayers() {
    database.ref('users').on('value', snapshot => {
        allPlayers = {};
        let totalMatchCount = 0;
        
        if (snapshot.exists()) {
            snapshot.forEach(child => {
                allPlayers[child.key] = child.val();
                totalMatchCount += (child.val().wins || 0) + (child.val().losses || 0);
            });
        }
        
        document.getElementById('total-players').textContent = Object.keys(allPlayers).length;
        document.getElementById('total-matches').textContent = totalMatchCount;
        
        renderPlayers();
    });
}

function renderPlayers(filter = '') {
    const grid = document.getElementById('players-grid');
    grid.innerHTML = '';
    
    const playerEntries = Object.entries(allPlayers);
    
    if (playerEntries.length === 0) {
        grid.innerHTML = `
            <div class="no-players">
                <i class="fas fa-users"></i>
                <p>Игроков пока нет. Добавь первого кнопкой «Добавить игрока».</p>
            </div>
        `;
        return;
    }
    
    playerEntries.sort((a, b) => (b[1].elo || 0) - (a[1].elo || 0));
    
    let renderedCount = 0;
    
    playerEntries.forEach(([id, player]) => {
        if (filter && !player.nickname?.toLowerCase().includes(filter.toLowerCase()) && 
            !id.toLowerCase().includes(filter.toLowerCase())) {
            return;
        }
        
        renderedCount++;
        const elo = player.elo || 1000;
        const level = getLevel(elo);
        const matches = (player.wins || 0) + (player.losses || 0);
        const winrate = matches > 0 ? ((player.wins || 0) / matches * 100).toFixed(0) : 0;
        const kd = (player.totalDeaths || 0) > 0 ? 
            ((player.totalKills || 0) / player.totalDeaths).toFixed(2) : 
            (player.totalKills || 0).toFixed(2);
        
        const card = document.createElement('div');
        card.className = 'player-card';
        card.onclick = () => showPlayerDetail(id);
        card.innerHTML = `
            <div class="player-card-header">
                <img src="${player.avatar || 'https://api.dicebear.com/7.x/identicon/svg?seed=' + id}" 
                     alt="" class="player-card-avatar">
                <div class="player-card-info">
                    <div class="player-card-name">${escapeHtml(player.nickname || 'Без имени')}</div>
                    <div class="player-card-id">${id}</div>
                </div>
                ${getLevelHTML(elo, 'lg')}
            </div>
            <div class="player-card-stats">
                <div class="pc-stat">
                    <span class="pc-stat-value" style="color: ${level.color}">${elo}</span>
                    <span class="pc-stat-label">ELO</span>
                </div>
                <div class="pc-stat">
                    <span class="pc-stat-value">${matches}</span>
                    <span class="pc-stat-label">Матчи</span>
                </div>
                <div class="pc-stat">
                    <span class="pc-stat-value">${winrate}%</span>
                    <span class="pc-stat-label">Винрейт</span>
                </div>
                <div class="pc-stat">
                    <span class="pc-stat-value">${kd}</span>
                    <span class="pc-stat-label">K/D</span>
                </div>
            </div>
            <div class="player-card-actions">
                <button class="btn-action" onclick="event.stopPropagation(); showPlayerDetail('${id}')">
                    Открыть
                </button>
                <button class="btn-action" onclick="event.stopPropagation(); showEditPlayer('${id}')">
                    Изменить
                </button>
                <button class="btn-action primary" onclick="event.stopPropagation(); showAddMatchModal('${id}')">
                    <i class="fas fa-plus" aria-hidden="true"></i> Матч
                </button>
            </div>
        `;
        
        grid.appendChild(card);
    });
    
    if (renderedCount === 0 && filter) {
        grid.innerHTML = `
            <div class="no-players">
                <i class="fas fa-search"></i>
                <p>Никого не нашлось по запросу «${escapeHtml(filter)}»</p>
            </div>
        `;
    }
}

function filterPlayers() {
    const filter = document.getElementById('search-input').value;
    renderPlayers(filter);
}

// ========================================
// ADD PLAYER (with Steam profile fetch)
// ========================================

function showAddPlayerModal() {
    document.getElementById('new-steam-id').value = '';
    document.getElementById('new-nickname').value = '';
    document.getElementById('new-avatar').value = '';
    document.getElementById('new-elo').value = '1000';
    openModal('add-player-modal');
}

async function addPlayer() {
    const steamId = document.getElementById('new-steam-id').value.trim();
    let nickname = document.getElementById('new-nickname').value.trim();
    let avatar = document.getElementById('new-avatar').value.trim();
    const elo = parseInt(document.getElementById('new-elo').value) || 1000;
    
    if (!steamId) {
        showToast('Укажи Steam ID', 'error');
        return;
    }
    
    // If no nickname/avatar provided, try to fetch from Steam
    if (!nickname || !avatar) {
        showToast('Загружаем профиль Steam…', 'info');
        try {
            const steamProfile = await getSteamProfile(steamId);
            if (!nickname) nickname = steamProfile.nickname;
            if (!avatar) avatar = steamProfile.avatar;
        } catch (e) {
            console.log('Could not fetch Steam profile', e);
        }
    }
    
    if (!nickname) nickname = 'Player_' + steamId.slice(-4);
    if (!avatar) avatar = `https://api.dicebear.com/7.x/identicon/svg?seed=${steamId}`;
    
    const newPlayer = {
        steamId: steamId,
        nickname: nickname,
        avatar: avatar,
        profileUrl: `https://steamcommunity.com/profiles/${steamId}`,
        elo: elo,
        totalKills: 0,
        totalDeaths: 0,
        totalAssists: 0,
        wins: 0,
        losses: 0,
        joinDate: new Date().toISOString()
    };
    
    database.ref('users/' + steamId).set(newPlayer)
        .then(() => {
            closeModal('add-player-modal');
            showToast(`Игрок «${escapeHtml(nickname)}» добавлен`, 'success');
        })
        .catch(err => {
            showToast('Ошибка базы: ' + err.message, 'error');
        });
}

// ========================================
// EDIT PLAYER
// ========================================

let editingPlayerId = null;

function showEditPlayer(playerId) {
    editingPlayerId = playerId;
    const player = allPlayers[playerId];
    if (!player) return;
    
    document.getElementById('edit-nickname').value = player.nickname || '';
    document.getElementById('edit-avatar').value = player.avatar || '';
    document.getElementById('edit-elo').value = player.elo || 1000;
    document.getElementById('edit-kills').value = player.totalKills || 0;
    document.getElementById('edit-deaths').value = player.totalDeaths || 0;
    document.getElementById('edit-assists').value = player.totalAssists || 0;
    document.getElementById('edit-wins').value = player.wins || 0;
    document.getElementById('edit-losses').value = player.losses || 0;
    
    openModal('edit-player-modal');
}

function savePlayerEdit() {
    if (!editingPlayerId) return;
    
    const updates = {
        nickname: document.getElementById('edit-nickname').value.trim(),
        avatar: document.getElementById('edit-avatar').value.trim(),
        elo: parseInt(document.getElementById('edit-elo').value) || 1000,
        totalKills: parseInt(document.getElementById('edit-kills').value) || 0,
        totalDeaths: parseInt(document.getElementById('edit-deaths').value) || 0,
        totalAssists: parseInt(document.getElementById('edit-assists').value) || 0,
        wins: parseInt(document.getElementById('edit-wins').value) || 0,
        losses: parseInt(document.getElementById('edit-losses').value) || 0
    };
    
    database.ref('users/' + editingPlayerId).update(updates)
        .then(() => {
            closeModal('edit-player-modal');
            showToast('Изменения сохранены', 'success');
        })
        .catch(err => {
            showToast('Ошибка базы: ' + err.message, 'error');
        });
}

// ========================================
// ADD MATCH
// ========================================

function showAddMatchModal(playerId) {
    selectedPlayerId = playerId;
    const player = allPlayers[playerId];
    if (!player) return;
    
    document.getElementById('match-player-name').textContent = player.nickname;
    document.getElementById('match-kills').value = '0';
    document.getElementById('match-deaths').value = '0';
    document.getElementById('match-assists').value = '0';
    document.getElementById('match-score-team').value = '';
    document.getElementById('match-score-enemy').value = '';

    matchResult = 'win';
    matchPlace = 1;
    
    document.getElementById('result-win').classList.add('active');
    document.getElementById('result-loss').classList.remove('active');
    
    document.querySelectorAll('.place-btn').forEach(btn => {
        btn.classList.remove('active');
        if (btn.dataset.place === '1') btn.classList.add('active');
    });
    
    updateEloPreview();
    openModal('add-match-modal');
}

function setResult(result) {
    matchResult = result;
    document.getElementById('result-win').classList.toggle('active', result === 'win');
    document.getElementById('result-loss').classList.toggle('active', result === 'loss');
    updateEloPreview();
}

function setPlace(place) {
    matchPlace = place;
    document.querySelectorAll('.place-btn').forEach(btn => {
        btn.classList.toggle('active', parseInt(btn.dataset.place) === place);
    });
    updateEloPreview();
}

function updateEloPreview() {
    if (!selectedPlayerId || !allPlayers[selectedPlayerId]) return;
    
    const currentElo = allPlayers[selectedPlayerId].elo || 1000;
    const change = calculateEloChange(matchResult, matchPlace);
    const newElo = Math.max(0, currentElo + change);
    
    const currentLevel = getLevel(currentElo);
    const newLevel = getLevel(newElo);
    
    document.getElementById('preview-current-elo').textContent = currentElo;
    document.getElementById('preview-current-elo').style.color = currentLevel.color;
    
    document.getElementById('preview-new-elo').textContent = newElo;
    document.getElementById('preview-new-elo').style.color = newLevel.color;
    
    const changeEl = document.getElementById('preview-elo-change');
    changeEl.innerHTML = `<span>${change >= 0 ? '+' : ''}${change}</span>`;
    changeEl.className = `elo-change-preview ${change >= 0 ? 'positive' : 'negative'}`;
    
    // Show level change notification
    if (currentLevel.level !== newLevel.level) {
        const direction = newLevel.level > currentLevel.level ? '▲' : '▼';
        changeEl.innerHTML += `<div style="font-size:11px; margin-top:4px; color: ${newLevel.color}">
            ${direction} уровень ${newLevel.level}
        </div>`;
    }
}

function addMatch() {
    if (!selectedPlayerId) return;
    
    const player = allPlayers[selectedPlayerId];
    if (!player) return;
    
    const kills = parseInt(document.getElementById('match-kills').value) || 0;
    const deaths = parseInt(document.getElementById('match-deaths').value) || 0;
    const assists = parseInt(document.getElementById('match-assists').value) || 0;
    const scoreTeamRaw = document.getElementById('match-score-team').value;
    const scoreEnemyRaw = document.getElementById('match-score-enemy').value;

    // Score is optional, but if given it must be complete and agree with the result
    if ((scoreTeamRaw === '') !== (scoreEnemyRaw === '')) {
        showToast('Заполни оба поля счёта или оставь оба пустыми', 'error');
        return;
    }
    const hasScore = scoreTeamRaw !== '';
    const scoreTeam = parseInt(scoreTeamRaw);
    const scoreEnemy = parseInt(scoreEnemyRaw);
    if (hasScore && (isNaN(scoreTeam) || isNaN(scoreEnemy) || scoreTeam < 0 || scoreEnemy < 0)) {
        showToast('Счёт должен быть целым числом от 0', 'error');
        return;
    }
    if (hasScore && ((matchResult === 'win') !== (scoreTeam > scoreEnemy))) {
        showToast(`Счёт ${scoreTeam}:${scoreEnemy} не совпадает с результатом «${matchResult === 'win' ? 'Победа' : 'Поражение'}»`, 'error');
        return;
    }

    const eloChange = calculateEloChange(matchResult, matchPlace);
    const currentElo = player.elo || 1000;
    const newElo = Math.max(0, currentElo + eloChange);
    
    const matchData = {
        result: matchResult,
        place: matchPlace,
        kills: kills,
        deaths: deaths,
        assists: assists,
        eloChange: eloChange,
        eloBefore: currentElo,
        eloAfter: newElo,
        timestamp: Date.now()
    };
    if (hasScore) {
        matchData.scoreTeam = scoreTeam;
        matchData.scoreEnemy = scoreEnemy;
    }
    
    const playerUpdates = {
        elo: newElo,
        totalKills: (player.totalKills || 0) + kills,
        totalDeaths: (player.totalDeaths || 0) + deaths,
        totalAssists: (player.totalAssists || 0) + assists,
        wins: matchResult === 'win' ? (player.wins || 0) + 1 : (player.wins || 0),
        losses: matchResult === 'loss' ? (player.losses || 0) + 1 : (player.losses || 0)
    };
    
    const updates = {};
    const matchKey = database.ref('matches/' + selectedPlayerId).push().key;
    updates[`matches/${selectedPlayerId}/${matchKey}`] = matchData;
    
    Object.keys(playerUpdates).forEach(key => {
        updates[`users/${selectedPlayerId}/${key}`] = playerUpdates[key];
    });
    
    database.ref().update(updates)
        .then(() => {
            closeModal('add-match-modal');
            
            const oldLevel = getLevel(currentElo);
            const newLevel = getLevel(newElo);
            
            let msg = `${player.nickname}: ${eloChange >= 0 ? '+' : ''}${eloChange} ELO`;
            if (oldLevel.level !== newLevel.level) {
                msg += ` → уровень ${newLevel.level}`;
            }
            
            showToast(msg, eloChange >= 0 ? 'success' : 'error');
        })
        .catch(err => {
            showToast('Ошибка базы: ' + err.message, 'error');
        });
}

// ========================================
// PLAYER DETAIL
// ========================================

function showPlayerDetail(playerId) {
    selectedPlayerId = playerId;
    const player = allPlayers[playerId];
    if (!player) return;
    
    const elo = player.elo || 1000;
    const level = getLevel(elo);
    const matches = (player.wins || 0) + (player.losses || 0);
    const winrate = matches > 0 ? ((player.wins || 0) / matches * 100).toFixed(1) : '0.0';
    const kd = (player.totalDeaths || 0) > 0 ? 
        ((player.totalKills || 0) / player.totalDeaths).toFixed(2) : 
        (player.totalKills || 0).toFixed(2);
    
    const body = document.getElementById('player-detail-body');
    body.innerHTML = `
        <div class="detail-header">
            <img src="${player.avatar || 'https://api.dicebear.com/7.x/identicon/svg?seed=' + playerId}" 
                 alt="" class="detail-avatar" style="border-color: ${level.color}">
            <div class="detail-info">
                <h3>${escapeHtml(player.nickname || 'Без имени')}</h3>
                <div class="detail-meta">
                    <span><i class="fas fa-fingerprint"></i> ${playerId}</span>
                    <span><i class="fas fa-calendar"></i> ${player.joinDate ? new Date(player.joinDate).toLocaleDateString('ru-RU') : 'дата неизвестна'}</span>
                    <a href="https://steamcommunity.com/profiles/${playerId}" target="_blank" 
                       style="color: #66c0f4; text-decoration: none;">
                        <i class="fab fa-steam"></i> Steam
                    </a>
                </div>
            </div>
            ${getLevelHTML(elo, 'xl')}
        </div>
        
        <div class="detail-stats-grid">
            <div class="detail-stat">
                <span class="value" style="color: ${level.color}">${elo}</span>
                <span class="label">ELO</span>
            </div>
            <div class="detail-stat">
                <span class="value">${matches}</span>
                <span class="label">Матчи</span>
            </div>
            <div class="detail-stat">
                <span class="value" style="color: var(--win)">${player.wins || 0}</span>
                <span class="label">Победы</span>
            </div>
            <div class="detail-stat">
                <span class="value" style="color: var(--loss)">${player.losses || 0}</span>
                <span class="label">Поражения</span>
            </div>
            <div class="detail-stat">
                <span class="value">${winrate}%</span>
                <span class="label">Винрейт</span>
            </div>
            <div class="detail-stat">
                <span class="value">${player.totalKills || 0}</span>
                <span class="label">Убийства</span>
            </div>
            <div class="detail-stat">
                <span class="value">${player.totalDeaths || 0}</span>
                <span class="label">Смерти</span>
            </div>
            <div class="detail-stat">
                <span class="value">${kd}</span>
                <span class="label">K/D</span>
            </div>
        </div>
        
        <div class="detail-matches-title">Матчи</div>
        <div class="detail-match-list" id="detail-match-list">
            <div class="detail-empty">
                <i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Загрузка…
            </div>
        </div>
    `;
    
    document.getElementById('delete-player-btn').onclick = () => deletePlayer(playerId);
    document.getElementById('add-match-from-detail-btn').onclick = () => {
        closeModal('player-detail-modal');
        setTimeout(() => showAddMatchModal(playerId), 300);
    };
    
    openModal('player-detail-modal');
    loadPlayerMatches(playerId);
}

function loadPlayerMatches(playerId) {
    database.ref('matches/' + playerId).orderByChild('timestamp').once('value').then(snapshot => {
        const list = document.getElementById('detail-match-list');
        list.innerHTML = '';
        
        if (!snapshot.exists()) {
            list.innerHTML = '<div class="detail-empty">Матчей пока нет</div>';
            return;
        }
        
        const matches = [];
        snapshot.forEach(child => {
            matches.push({ id: child.key, ...child.val() });
        });
        
        matches.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        
        matches.forEach(match => {
            const isWin = match.result === 'win';
            const date = match.timestamp ? new Date(match.timestamp) : new Date();
            const eloChange = match.eloChange || 0;
            
            const item = document.createElement('div');
            item.className = 'detail-match-item';
            item.innerHTML = `
                <span class="detail-match-result ${isWin ? 'win' : 'loss'}">${isWin ? 'Победа' : 'Поражение'}</span>
                <span class="detail-match-score">${match.scoreTeam != null ? `${match.scoreTeam} : ${match.scoreEnemy}` : '— : —'}</span>
                <span class="detail-match-stats">
                    <span>${match.kills || 0}/${match.deaths || 0}/${match.assists || 0}</span>
                    <span style="color:var(--text-muted)">•</span>
                    <span>#${match.place || '-'}</span>
                </span>
                <span class="detail-match-elo ${eloChange >= 0 ? 'positive' : 'negative'}">
                    ${eloChange >= 0 ? '+' : ''}${eloChange}
                </span>
                <span class="detail-match-date">${date.toLocaleDateString('ru-RU')}</span>
                <button class="detail-match-delete" onclick="deleteMatch('${playerId}', '${match.id}')" title="Delete match">
                    <i class="fas fa-trash-alt"></i>
                </button>
            `;
            list.appendChild(item);
        });
    });
}

// ========================================
// DELETE OPERATIONS
// ========================================

function deletePlayer(playerId) {
    const player = allPlayers[playerId];
    if (!player) return;
    
    if (!confirm(`Удалить игрока «${player.nickname}»?\nВся история матчей будет потеряна.`)) return;
    
    database.ref().update({
        ['users/' + playerId]: null,
        ['matches/' + playerId]: null
    }).then(() => {
        closeModal('player-detail-modal');
        showToast(`Игрок «${escapeHtml(player.nickname)}» удалён`, 'info');
    }).catch(err => {
        showToast('Ошибка базы: ' + err.message, 'error');
    });
}

function deleteMatch(playerId, matchId) {
    if (!confirm('Удалить матч? ELO и статистика будут пересчитаны.')) return;
    
    // First get match data
    database.ref('matches/' + playerId + '/' + matchId).once('value').then(snapshot => {
        if (!snapshot.exists()) return;
        
        const matchData = snapshot.val();
        const player = allPlayers[playerId];
        if (!player) return;
        
        const updates = {};
        updates[`matches/${playerId}/${matchId}`] = null;
        updates[`users/${playerId}/elo`] = Math.max(0, (player.elo || 1000) - (matchData.eloChange || 0));
        updates[`users/${playerId}/totalKills`] = Math.max(0, (player.totalKills || 0) - (matchData.kills || 0));
        updates[`users/${playerId}/totalDeaths`] = Math.max(0, (player.totalDeaths || 0) - (matchData.deaths || 0));
        updates[`users/${playerId}/totalAssists`] = Math.max(0, (player.totalAssists || 0) - (matchData.assists || 0));
        
        if (matchData.result === 'win') {
            updates[`users/${playerId}/wins`] = Math.max(0, (player.wins || 0) - 1);
        } else {
            updates[`users/${playerId}/losses`] = Math.max(0, (player.losses || 0) - 1);
        }
        
        database.ref().update(updates).then(() => {
            showToast('Матч удалён', 'info');
            setTimeout(() => {
                if (allPlayers[playerId]) showPlayerDetail(playerId);
            }, 500);
        }).catch(err => {
            showToast('Ошибка базы: ' + err.message, 'error');
        });
    });
}

// ========================================
// MODAL HELPERS
// ========================================

function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
    document.body.style.overflow = '';
}

document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            overlay.classList.add('hidden');
            document.body.style.overflow = '';
        }
    });
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay:not(.hidden)').forEach(m => {
            m.classList.add('hidden');
        });
        document.body.style.overflow = '';
    }
});

// ========================================
// TOAST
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
        info: '#60a5fa'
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
// ELO PREVIEW LISTENERS
// ========================================
document.addEventListener('DOMContentLoaded', () => {
    ['match-kills', 'match-deaths', 'match-assists'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', updateEloPreview);
    });

    // Typing the round score picks the result, so it's one less click
    ['match-score-team', 'match-score-enemy'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', () => {
            const team = parseInt(document.getElementById('match-score-team').value);
            const enemy = parseInt(document.getElementById('match-score-enemy').value);
            if (!isNaN(team) && !isNaN(enemy) && team !== enemy) setResult(team > enemy ? 'win' : 'loss');
        });
    });

    // Enter in any match field records the match
    document.getElementById('add-match-modal')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') addMatch();
    });
});
