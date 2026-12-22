// js/firebase-config.js

const firebaseConfig = {
    apiKey: "AIzaSyCQ124sTDTk1K3FpGGjL7Vx5I_PA44EiWY",
    authDomain: "qlutch-36f59.firebaseapp.com",
    databaseURL: "https://qlutch-36f59-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "qlutch-36f59",
    storageBucket: "qlutch-36f59.firebasestorage.app",
    messagingSenderId: "789876429188",
    appId: "1:789876429188:web:1d433283d6d01c75f58dd1"
};

firebase.initializeApp(firebaseConfig);
const database = firebase.database();

// ========================================
// ELO LEVEL SYSTEM WITH COLORS
// ========================================
const ELO_LEVELS = [
    { level: 1,  min: 1,    max: 800,   name: "Level 1",  color: "#929292", bgColor: "rgba(146,146,146,0.15)", borderColor: "rgba(146,146,146,0.4)" },
    { level: 2,  min: 801,  max: 950,   name: "Level 2",  color: "#1abc54", bgColor: "rgba(26,188,84,0.15)",  borderColor: "rgba(26,188,84,0.4)" },
    { level: 3,  min: 951,  max: 1100,  name: "Level 3",  color: "#1abc54", bgColor: "rgba(26,188,84,0.15)",  borderColor: "rgba(26,188,84,0.4)" },
    { level: 4,  min: 1101, max: 1250,  name: "Level 4",  color: "#f5c518", bgColor: "rgba(245,197,24,0.15)", borderColor: "rgba(245,197,24,0.4)" },
    { level: 5,  min: 1251, max: 1400,  name: "Level 5",  color: "#f5c518", bgColor: "rgba(245,197,24,0.15)", borderColor: "rgba(245,197,24,0.4)" },
    { level: 6,  min: 1401, max: 1550,  name: "Level 6",  color: "#f59e18", bgColor: "rgba(245,158,24,0.15)", borderColor: "rgba(245,158,24,0.4)" },
    { level: 7,  min: 1551, max: 1700,  name: "Level 7",  color: "#f59e18", bgColor: "rgba(245,158,24,0.15)", borderColor: "rgba(245,158,24,0.4)" },
    { level: 8,  min: 1701, max: 1850,  name: "Level 8",  color: "#ff5500", bgColor: "rgba(255,85,0,0.15)",   borderColor: "rgba(255,85,0,0.4)" },
    { level: 9,  min: 1851, max: 2000,  name: "Level 9",  color: "#ff5500", bgColor: "rgba(255,85,0,0.15)",   borderColor: "rgba(255,85,0,0.4)" },
    { level: 10, min: 2001, max: 99999, name: "Level 10", color: "#e80054", bgColor: "rgba(232,0,84,0.15)",   borderColor: "rgba(232,0,84,0.4)" }
];

// Steam nicknames are user-controlled and end up in innerHTML
function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function getLevel(elo) {
    for (let i = ELO_LEVELS.length - 1; i >= 0; i--) {
        if (elo >= ELO_LEVELS[i].min) {
            return ELO_LEVELS[i];
        }
    }
    return ELO_LEVELS[0];
}

function getEloProgress(elo) {
    const level = getLevel(elo);
    if (level.level === 10) return 100;
    const range = level.max - level.min;
    const progress = elo - level.min;
    return Math.round((progress / range) * 100);
}

function getLevelHTML(elo, size = 'md') {
    const level = getLevel(elo);
    const sizes = { sm: 28, md: 36, lg: 44, xl: 56 };
    const px = sizes[size] || sizes.md;

    // Gauge: 10 segments over a 300° arc (gap at the bottom), lit up to the current level
    const point = (deg, r) => {
        const a = deg * Math.PI / 180;
        return `${(20 + r * Math.sin(a)).toFixed(2)} ${(20 - r * Math.cos(a)).toFixed(2)}`;
    };
    let segments = '';
    for (let i = 0; i < 10; i++) {
        const a0 = -150 + i * 30 + 3;
        const a1 = -150 + (i + 1) * 30 - 3;
        const lit = i < level.level;
        segments += `<path d="M ${point(a0, 17)} A 17 17 0 0 1 ${point(a1, 17)}"
            stroke="${lit ? level.color : 'rgba(255,255,255,0.12)'}" stroke-width="3.5"
            stroke-linecap="round" fill="none"/>`;
    }
    const glow = level.level === 10 ? 18 : 8;

    return `<svg class="level-badge-colored" width="${px}" height="${px}" viewBox="0 0 40 40"
        role="img" aria-label="Уровень ${level.level}"
        style="flex-shrink:0; display:inline-block; vertical-align:middle; filter: drop-shadow(0 0 ${glow * px / 56}px ${level.borderColor});">
        <circle cx="20" cy="20" r="13" fill="#141414" stroke="${level.borderColor}" stroke-width="1"/>
        <circle cx="20" cy="20" r="13" fill="${level.bgColor}"/>
        ${segments}
        <text x="20" y="21" text-anchor="middle" dominant-baseline="middle"
            font-family="Inter, sans-serif" font-weight="900"
            font-size="${level.level === 10 ? 12 : 14}" fill="${level.color}">${level.level}</text>
    </svg>`;
}

// ========================================
// ELO CALCULATION
// ========================================
function calculateEloChange(result, place) {
    const baseWin = 25;
    const baseLoss = 25;

    const winMultipliers = { 1: 1.4, 2: 1.2, 3: 1.0, 4: 0.8, 5: 0.6 };
    const lossMultipliers = { 1: 0.5, 2: 0.7, 3: 1.0, 4: 1.2, 5: 1.4 };

    if (result === 'win') {
        return Math.round(baseWin * winMultipliers[place]);
    } else {
        return -Math.round(baseLoss * lossMultipliers[place]);
    }
}

// ========================================
// STEAM API HELPER
// ========================================

// CORS proxy для Steam API (используем allorigins или свой сервер)
const STEAM_API_KEY = 'YOUR_STEAM_API_KEY'; // Замените на свой ключ
const CORS_PROXY = 'https://api.allorigins.win/raw?url=';

async function getSteamProfile(steamId64) {
    try {
        // Метод 1: Через Steam API (нужен API ключ и прокси)
        const apiUrl = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${STEAM_API_KEY}&steamids=${steamId64}`;
        const response = await fetch(CORS_PROXY + encodeURIComponent(apiUrl));
        const data = await response.json();
        
        if (data.response && data.response.players && data.response.players.length > 0) {
            const player = data.response.players[0];
            return {
                steamId: steamId64,
                nickname: player.personaname,
                avatar: player.avatarfull || player.avatarmedium || player.avatar,
                profileUrl: player.profileurl
            };
        }
    } catch (e) {
        console.log('Steam API error, trying fallback...', e);
    }
    
    // Метод 2: Fallback — парсим Steam Community
    try {
        const profileUrl = `https://steamcommunity.com/profiles/${steamId64}/?xml=1`;
        const response = await fetch(CORS_PROXY + encodeURIComponent(profileUrl));
        const text = await response.text();
        
        const parser = new DOMParser();
        const xml = parser.parseFromString(text, 'text/xml');
        
        const nickname = xml.querySelector('steamID')?.textContent || 'Player_' + steamId64.slice(-4);
        const avatar = xml.querySelector('avatarFull')?.textContent || 
                       xml.querySelector('avatarMedium')?.textContent ||
                       `https://api.dicebear.com/7.x/identicon/svg?seed=${steamId64}`;
        
        return {
            steamId: steamId64,
            nickname: nickname,
            avatar: avatar,
            profileUrl: `https://steamcommunity.com/profiles/${steamId64}`
        };
    } catch (e) {
        console.log('Steam profile fallback error', e);
    }
    
    // Метод 3: Крайний fallback
    return {
        steamId: steamId64,
        nickname: 'Player_' + steamId64.slice(-4),
        avatar: `https://api.dicebear.com/7.x/identicon/svg?seed=${steamId64}`,
        profileUrl: `https://steamcommunity.com/profiles/${steamId64}`
    };
}
