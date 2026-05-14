/**
 * FPL Race Chart - Premium Visualization
 */

// Configuration
const CONFIG = {
    PROXY_URL: '/api', // Local Proxy (server.js)
    FPL_BASE_URL: 'https://fantasy.premierleague.com/api',
    COLORS: [
        '#6366f1', '#8b5cf6', '#d946ef', '#f43f5e', '#f59e0b',
        '#10b981', '#06b6d4', '#3b82f6', '#64748b', '#a855f7'
    ],
    CHIP_MAP: {
        '3xc': 'TC',
        'wildcard': 'WC',
        'freehit': 'FH',
        'bboost': 'BB'
    }
};

// State Management
let state = {
    leagueData: null,
    teams: [],
    historyData: {}, // Map of teamId -> history array
    chipsData: {},   // Map of teamId -> processed chips {gw: label}
    maxGW: 0,
    currentGW: 0,
    isPlaying: false,
    speed: 3000,
    animationTimer: null,
    viewLimit: 20,
    isMobile: false,
    margin: { top: 20, right: 100, bottom: 20, left: 280 },
    lastTickTime: 0
};

// DOM Elements
const elements = {
    leagueIdInput: document.getElementById('league-id'),
    pageStandingSelect: document.getElementById('page-standing'),
    btnFetch: document.getElementById('btn-fetch'),
    btnPlay: document.getElementById('btn-play'),
    btnReset: document.getElementById('btn-reset'),
    speedRange: document.getElementById('speed-range'),
    progressBar: document.getElementById('progress-bar-fill'),
    progressText: document.getElementById('progress-text'),
    progressContainer: document.getElementById('progress-container'),
    statusMessage: document.getElementById('status-message'),
    statusHint: document.getElementById('status-hint'),
    statusPanel: document.getElementById('status-panel'),
    leagueName: document.getElementById('league-name'),
    gwCounter: document.getElementById('gw-counter'),
    chartContainer: document.getElementById('chart-container'),
    emptyState: document.getElementById('empty-state'),
    viewLimitSelect: document.getElementById('view-limit'),
    gwSliderContainer: document.getElementById('gw-slider-container'),
    gwRange: document.getElementById('gw-range'),
    maxGwLabel: document.getElementById('max-gw-label'),
    sidebar: document.getElementById('sidebar'),
    sidebarToggle: document.getElementById('sidebar-toggle'),
    sidebarOverlay: document.getElementById('sidebar-overlay'),
    chartArea: document.querySelector('.chart-area'),
    mainControls: document.getElementById('main-controls')
};

// Initialization
function init() {
    elements.btnFetch.addEventListener('click', fetchData);
    elements.btnPlay.addEventListener('click', togglePlayback);
    elements.btnReset.addEventListener('click', resetRace);
    elements.speedRange.addEventListener('input', (e) => {
        state.speed = 5500 - (e.target.value * 5); // 100 -> 5000ms, 1000 -> 500ms
        if (state.isPlaying) scheduleNext(); // Adjust remaining time without resetting progress
    });

    // Snap to speed: When user lets go of the slider, trigger next GW immediately for snappy response
    elements.speedRange.addEventListener('change', (e) => {
        if (state.isPlaying) {
            state.lastTickTime = Date.now();
            if (state.currentGW < state.maxGW) {
                updateChart(state.currentGW + 1);
            }
            scheduleNext();
        }
    });
    elements.gwRange.addEventListener('input', (e) => {
        pauseRace();
        updateChart(parseInt(e.target.value), true);
    });

    elements.viewLimitSelect.addEventListener('change', (e) => {
        state.viewLimit = parseInt(e.target.value);
        if (state.teams.length > 0) setupChart();
    });

    // Mobile Toggle
    elements.sidebarToggle.addEventListener('click', toggleSidebar);
    elements.sidebarOverlay.addEventListener('click', toggleSidebar);

    window.addEventListener('resize', handleResponsiveLayout);
    handleResponsiveLayout(); // Initial check
}

function handleResponsiveLayout() {
    const wasMobile = state.isMobile;
    state.isMobile = window.innerWidth <= 768;

    // Update Margins based on state
    if (state.isMobile) {
        state.margin = { top: 10, right: 55, bottom: 10, left: 110 }; // Optimized for narrow screens
    } else {
        state.margin = { top: 20, right: 100, bottom: 20, left: 320 }; // Increased margin for badges + long names
    }

    if (state.isMobile) {
        // Move controls to chart area on mobile
        if (elements.mainControls.parentElement !== elements.chartArea) {
            elements.chartArea.appendChild(elements.mainControls);
        }
    } else {
        // Move controls back to sidebar on desktop
        if (elements.mainControls.parentElement !== elements.sidebar) {
            elements.sidebar.appendChild(elements.mainControls);
        }
    }

    // Re-setup chart if orientation changed and we have data
    if (wasMobile !== state.isMobile && state.teams.length > 0) {
        setupChart();
    }
}

function toggleSidebar() {
    elements.sidebar.classList.toggle('active');
}

// Data Fetching Logic
async function fetchData() {
    const leagueId = elements.leagueIdInput.value;
    const targetPage = parseInt(elements.pageStandingSelect.value);

    if (!leagueId) return;

    resetState();
    showLoading(true);
    if (elements.statusHint) elements.statusHint.style.display = 'none';
    if (elements.statusPanel) elements.statusPanel.style.display = 'block';

    try {
        let allTeams = [];
        let leagueName = '';

        elements.btnFetch.disabled = true;
        elements.btnFetch.innerHTML = `Fetching...`;

        // 1. Fetch All Pages up to Target
        for (let p = 1; p <= targetPage; p++) {
            updateStatus(`Fetching Page ${p} of ${targetPage}...`);
            const leagueUrl = `${CONFIG.PROXY_URL}/?leagueId=${leagueId}&page=${p}`;

            const response = await fetch(leagueUrl);
            if (!response.ok) throw new Error(`Could not reach FPL Page ${p}`);

            let data;
            try {
                data = await response.json();
            } catch (e) {
                console.error("Failed to parse JSON. Worker likely returned HTML error page.", e);
                throw new Error(`Worker at ${CONFIG.PROXY_URL} returned an invalid response (HTML instead of JSON). Please ensure you have deployed the worker code.`);
            }
            allTeams = allTeams.concat(data.standings.results);
            leagueName = data.league.name;
        }

        state.teams = allTeams;
        elements.leagueName.textContent = leagueName;

        if (state.teams.length === 0) {
            throw new Error('No teams found in this league.');
        }

        // 2. Fetch Histories in Batches (Faster)
        await fetchAllTeamHistoriesBatched();

        // Filter out teams that failed to load history to prevent "0 point" bars
        const initialCount = state.teams.length;
        state.teams = state.teams.filter(t => state.historyData[t.entry] && state.historyData[t.entry].length > 0);
        
        if (state.teams.length < initialCount) {
            console.warn(`Filtered out ${initialCount - state.teams.length} teams with missing history.`);
        }

        // 3. Prepare Chart
        hideEmptyState();
        setupChart();
        elements.btnPlay.disabled = false;
        elements.btnReset.disabled = false;
        updateStatus(`Success! Loaded ${state.teams.length} teams.`);

    } catch (error) {
        console.error(error);
        updateStatus('Error: ' + error.message);
    } finally {
        showLoading(false);
        elements.btnFetch.disabled = false;
        elements.btnFetch.innerHTML = `Retrieve Data`;

        // Auto-close sidebar on mobile after success
        if (window.innerWidth <= 768 && state.teams.length > 0) {
            toggleSidebar();
        }
    }
}

async function fetchAllTeamHistoriesBatched() {
    const total = state.teams.length;
    let completed = 0;
    // Worker allows max 50 subrequests. Use 25 to leave room for Rate Limiter and Caching.
    const BATCH_SIZE = 25;

    for (let i = 0; i < state.teams.length; i += BATCH_SIZE) {
        const batch = state.teams.slice(i, i + BATCH_SIZE);

        updateStatus(`Fetching: ${completed + 1} - ${Math.min(completed + BATCH_SIZE, total)} of ${total}...`);

        // Extract comma separated list of IDs
        const teamIds = batch.map(t => t.entry).join(',');
        const batchUrl = `${CONFIG.PROXY_URL}/?teamIds=${teamIds}`;

        try {
            const response = await fetch(batchUrl);
            if (!response.ok) throw new Error("Worker responded with an error");

            let batchedData;
            try {
                batchedData = await response.json();
            } catch (e) {
                console.error("Failed to parse batched JSON:", e);
                throw new Error("Worker returned HTML instead of JSON for team histories. Check your Cloudflare Worker deployment.");
            }

            batch.forEach((team) => {
                const history = batchedData[team.entry];
                if (!history) return;

                state.historyData[team.entry] = history.current;
                state.maxGW = Math.max(state.maxGW, history.current.length);

                // Process Chips with GW19 Deadline Rule
                const teamChips = {};
                if (history.chips) {
                    history.chips.forEach(chip => {
                        const type = CONFIG.CHIP_MAP[chip.name] || chip.name;
                        teamChips[chip.event] = type;
                    });
                }
                state.chipsData[team.entry] = teamChips;
            });
        } catch (error) {
            console.error("Batch fetch failed:", error);
            // Optionally could continue or halt. For now we log it.
        }

        completed += batch.length;
        const percent = Math.round((completed / total) * 100);
        elements.progressBar.style.width = `${percent}%`;
        elements.progressText.textContent = `${percent}%`;

        // Small delay between batches to be safe
        await new Promise(resolve => setTimeout(resolve, 300));
    }
}

// Chart Logic (D3.js)
let svg, x, y;
let width, height;

function setupChart() {
    elements.chartContainer.innerHTML = '';

    const containerWidth = elements.chartContainer.clientWidth;
    const containerHeight = elements.chartContainer.clientHeight;

    width = containerWidth - state.margin.left - state.margin.right;
    const availableHeight = containerHeight - state.margin.top - state.margin.bottom;

    // Rule: If teams <= 30, scale to fill. If > 30, use 30-team reference height
    const barHeightRef = availableHeight / 30;
    let requiredHeight;
    if (state.viewLimit <= 30) {
        requiredHeight = availableHeight;
    } else {
        requiredHeight = state.viewLimit * barHeightRef;
    }

    // Sub-pixel adjustment to prevent ghost scrollbars
    height = Math.max(availableHeight, Math.floor(requiredHeight));

    svg = d3.select('#chart-container')
        .append('svg')
        .attr('width', '100%')
        .attr('height', state.viewLimit <= 30 ? '100%' : (height + state.margin.top + state.margin.bottom))
        .attr('viewBox', `0 0 ${width + state.margin.left + state.margin.right} ${height + state.margin.top + state.margin.bottom}`)
        .style('display', 'block')
        .append('g')
        .attr('transform', `translate(${state.margin.left},${state.margin.top})`);

    x = d3.scaleLinear().range([0, width]);
    y = d3.scaleBand()
        .range([0, height])
        .padding(0.15);

    // Initialize Slider
    elements.gwSliderContainer.style.display = 'flex';
    elements.gwRange.min = 0;
    elements.gwRange.max = state.maxGW;
    elements.maxGwLabel.textContent = `GW ${state.maxGW}`;
    updateChart(state.currentGW, true);
}

function updateChart(gw, isInstant = false) {
    state.currentGW = gw;
    elements.gwCounter.textContent = `Game Week: ${gw}`;
    elements.gwRange.value = gw;

    // Helper to get ranked data for any GW
    const getRankedData = (targetGw) => {
        if (targetGw < 1) return [];
        return state.teams.map(team => {
            const history = state.historyData[team.entry] || [];
            const gwData = history.find(h => h.event === targetGw) || { total_points: 0 };
            return { id: team.entry, points: gwData.total_points, name: team.entry_name };
        }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
    };

    const currentRanked = getRankedData(gw);
    const prevRanked = getRankedData(gw - 1);

    // Prepare data & Slice by View Limit
    const data = state.teams.map((team, index) => {
        const history = state.historyData[team.entry] || [];
        const gwData = history.find(h => h.event === gw) || { total_points: 0, event_transfers_cost: 0 };
        const prevGwData = history.find(h => h.event === (gw - 1)) || { total_points: 0 };
        const teamChips = state.chipsData[team.entry] || {};

        // Find used chips, keep latest of each type, and LIMIT to the 3 most recent
        const allUsedUpToNow = Object.keys(teamChips)
            .filter(event => {
                const ev = parseInt(event);
                if (gw <= 18) return ev <= gw;
                return ev >= 19 && ev <= gw;
            })
            .sort((a, b) => a - b);

        const latestByType = {};
        allUsedUpToNow.forEach(event => {
            const chip = teamChips[event];
            const type = chip.substring(0, 2);
            latestByType[type] = { label: chip, event: parseInt(event) };
        });

        const usedChips = Object.values(latestByType)
            .sort((a, b) => b.event - a.event)
            .slice(0, 4)
            .sort((a, b) => a.event - b.event)
            .map(c => c.label);

        // Rank Change
        const curRank = currentRanked.findIndex(r => r.id === team.entry) + 1;
        const prevRank = prevRanked.length > 0 ? prevRanked.findIndex(r => r.id === team.entry) + 1 : curRank;

        let rankType = 'same';
        let arrow = '—';
        if (curRank < prevRank) { rankType = 'up'; arrow = '▲'; }
        else if (curRank > prevRank) { rankType = 'down'; arrow = '▼'; }

        return {
            name: team.entry_name,
            points: gwData.total_points,
            prevPoints: prevGwData.total_points,
            cost: gwData.event_transfers_cost || 0,
            color: CONFIG.COLORS[index % CONFIG.COLORS.length],
            id: team.entry,
            activeChip: teamChips[gw],
            chipHistory: usedChips,
            rankArrow: arrow,
            rankType: rankType
        };
    })
        .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));

    // Update Scales
    const topNCurrent = data.slice(0, state.viewLimit);
    const maxPoints = d3.max(topNCurrent, d => d.points);
    x.domain([0, Math.max(maxPoints * (state.isMobile ? 1.16 : 1.12), 100)]); // Adjusted mobile padding
    
    // Set initial Y domain based on starting (prev) points
    const initialSortData = [...data].sort((a, b) => b.prevPoints - a.prevPoints || a.name.localeCompare(b.name));
    const topNInitial = initialSortData.slice(0, state.viewLimit);
    y.domain(topNInitial.map(d => d.name));

    // D3 Data Join
    const barGroups = svg.selectAll('.bar-group')
        .data(data, d => d.id);

    // EXIT
    barGroups.exit().remove();

    // ENTER
    const barGroupsEnter = barGroups.enter()
        .append('g')
        .attr('class', 'bar-group')
        .attr('transform', d => {
            const rank = topNInitial.findIndex(t => t.id === d.id);
            if (rank >= 0) return `translate(0, ${y(d.name)})`;
            return `translate(0, ${height + 100})`; // Hide off-screen
        });

    barGroupsEnter.append('rect')
        .attr('class', 'bar')
        .attr('fill', d => d.color)
        .attr('rx', 4)
        .attr('height', y.bandwidth()) // Prevent vertical growing
        .attr('width', d => x(d.prevPoints)); // Start from previous points

    // Name Label
    barGroupsEnter.append('text')
        .attr('class', 'bar-label')
        .attr('dy', '0.35em');

    // Rank Arrow
    barGroupsEnter.append('text')
        .attr('class', 'rank-arrow')
        .attr('x', -12) // Standardize arrow position just before bar
        .attr('dy', '0.35em')
        .attr('text-anchor', 'middle');

    // Chip History
    barGroupsEnter.append('foreignObject')
        .attr('class', 'chip-history-container');

    // Indicator Group (Holds points, chips, hits to move together)
    const indicatorGroupEnter = barGroupsEnter.append('g')
        .attr('class', 'indicator-group')
        .attr('transform', d => `translate(${x(d.prevPoints)}, 0)`); // Start from previous points

    // Points Label
    indicatorGroupEnter.append('text')
        .attr('class', 'bar-points')
        .attr('x', 10)
        .attr('dy', '0.35em')
        .text(d => d.prevPoints); // Start text at prevPoints so it tweens properly

    // Active Chip Indicator
    indicatorGroupEnter.append('text')
        .attr('class', 'chip-active-text')
        .attr('text-anchor', 'start')
        .attr('dy', '0.35em');

    // Transfer Hit Label
    indicatorGroupEnter.append('text')
        .attr('class', 'hit-label')
        .attr('text-anchor', 'start')
        .attr('dy', '0.35em');

    // MERGE & UPDATE
    const barGroupsUpdate = barGroups.merge(barGroupsEnter);
    const duration = isInstant ? 0 : state.speed;
    const burstDuration = isInstant ? 0 : (duration * 0.2);
    const tGrow = d3.transition().duration(duration).ease(isInstant ? d3.easeLinear : d3.easeCubicInOut); // Smooth cubic ease for normal play, instant for slider
    const tBurst = d3.transition().duration(burstDuration).ease(d3.easeLinear);

    // Dynamic Sorting Tween for exact-point rank swapping
    svg.transition(tGrow).tween('sort', () => {
        const pointInterpolators = new Map(data.map(d => [d.id, d3.interpolateNumber(d.prevPoints, d.points)]));
        return t => {
            const currentData = data.map(d => ({
                name: d.name,
                id: d.id,
                currentPoints: pointInterpolators.get(d.id)(t)
            }));
            
            // Sort dynamically based on interpolated points at exactly this frame
            currentData.sort((a, b) => b.currentPoints - a.currentPoints || a.name.localeCompare(b.name));
            
            // Slice Top N for Y domain
            const topN = currentData.slice(0, state.viewLimit);
            y.domain(topN.map(d => d.name));
            
            // Snap position: if in Top N, use its Y. Else, slide off-screen smoothly.
            barGroupsUpdate.attr('transform', d => {
                const rank = topN.findIndex(t => t.id === d.id);
                if (rank >= 0) return `translate(0, ${y(d.name)})`;
                return `translate(0, ${height + 100})`; // Hidden below chart
            });
        };
    });

    barGroupsUpdate.select('.bar')
        .transition(tGrow)
        .attr('width', d => x(d.points))
        .attr('height', y.bandwidth());

    barGroupsUpdate.select('.indicator-group')
        .transition(tGrow)
        .attr('transform', d => `translate(${x(d.points)}, 0)`);

    barGroupsUpdate.select('.bar-label')
        .text(d => {
            if (state.isMobile) {
                const limit = Math.max(12, Math.floor(width / 13));
                if (d.name.length > limit + 2) return d.name.substring(0, limit) + '...';
            }
            return d.name;
        })
        .transition(tGrow)
        .attr('x', state.isMobile ? 10 : -25)
        .attr('y', y.bandwidth() / 2)
        .attr('text-anchor', state.isMobile ? 'start' : 'end')
        .style('fill', state.isMobile ? 'white' : 'white')
        .style('opacity', 1);

    barGroupsUpdate.select('.rank-arrow')
        .text(d => d.rankArrow)
        .attr('class', d => `rank-arrow rank-${d.rankType}`)
        .transition(tGrow)
        .attr('x', state.isMobile ? -15 : -12)
        .attr('y', y.bandwidth() / 2);

    barGroupsUpdate.select('.chip-history-container')
        .attr('x', state.isMobile ? -110 : -350) // Desktop: Clear long names
        .attr('y', 0)
        .attr('width', state.isMobile ? 85 : 180)
        .attr('height', y.bandwidth())
        .html(d => {
            const badges = d.chipHistory.map(chip => {
                const type = chip.substring(0, 2);
                let label = chip;
                if (state.isMobile) {
                    label = chip.replace('TC', 'T').replace('BB', 'B').replace('WC', 'W').replace('FH', 'F');
                }
                return `<span class="chip-badge chip-${type}">${label}</span>`;
            }).join('');
            return `<div style="display:flex; justify-content:flex-end; align-items:center; height:100%;">${badges}</div>`;
        });

    barGroupsUpdate.select('.bar-points')
        .attr('y', y.bandwidth() / 2)
        .transition(tGrow)
        .style('opacity', d => (state.isMobile && d.points === 0) ? 0 : 1)
        .tween('text', function(d) {
            const currentVal = parseInt(this.textContent) || 0;
            const targetVal = d.points;
            const i = d3.interpolateRound(currentVal, targetVal);
            return function(t) {
                this.textContent = i(t);
            };
        });

    // Active Chip & Firework Effect
    barGroupsUpdate.each(function (d) {
        const barGroup = d3.select(this);
        const indicatorGroup = barGroup.select('.indicator-group');
        const activeText = indicatorGroup.select('.chip-active-text');
        const hitLabel = indicatorGroup.select('.hit-label');

        // Handle Active Chip
        if (d.activeChip) {
            activeText
                .attr('x', state.isMobile ? 45 : 55) 
                .attr('y', y.bandwidth() / 2)
                .text(`🔥 ${d.activeChip}`)
                .transition(tBurst)
                .style('opacity', 1);

            const burstX = state.isMobile ? 45 : 55; 
            const burstY = y.bandwidth() / 2;
            
            // Chip burst particles
            const chipType = d.activeChip.substring(0, 2);
            const chipColorMap = { 'TC': '#ffd700', 'WC': '#00ff87', 'FH': '#f0f6fc', 'BB': '#05f0ff' };
            const particleColor = chipColorMap[chipType] || '#ffffff';
            
            for (let i = 0; i < 6; i++) {
                const angle = (Math.PI * 2 / 6) * i + (Math.random() * 0.4);
                const velocity = 10 + Math.random() * 15;
                const tx = Math.cos(angle) * velocity;
                const ty = Math.sin(angle) * velocity;

                indicatorGroup.append('text')
                    .attr('class', 'firework-particle')
                    .attr('x', burstX)
                    .attr('y', burstY)
                    .attr('text-anchor', 'middle')
                    .attr('dominant-baseline', 'central')
                    .style('font-size', '10px')
                    .style('font-weight', '900')
                    .style('fill', particleColor)
                    .style('animation-duration', `${burstDuration}ms`)
                    .text(chipType)
                    .transition()
                    .duration(burstDuration)
                    .attr('x', burstX + tx)
                    .attr('y', burstY + ty)
                    .on('end', function () { d3.select(this).remove(); });
            }
        } else {
            activeText.transition(tBurst).style('opacity', 0);
        }

        // Handle Transfer Hits
        if (d.cost > 0) {
            const xOffset = d.activeChip ? (state.isMobile ? 85 : 110) : (state.isMobile ? 45 : 55);
            hitLabel
                .attr('x', xOffset) // Relative to indicator group
                .attr('y', y.bandwidth() / 2)
                .text(state.isMobile ? `-${d.cost}` : `-${d.cost} Hit`)
                .transition(tBurst)
                .style('opacity', 1);
        } else {
            hitLabel.transition(tBurst).style('opacity', 0);
        }
    });
}

// Robust Playback Controls
function togglePlayback() {
    if (state.isPlaying) {
        pauseRace();
    } else {
        playRace();
    }
}

function playRace() {
    state.isPlaying = true;
    elements.btnPlay.querySelector('.icon-play').style.display = 'none';
    elements.btnPlay.querySelector('.icon-pause').style.display = 'block';
    elements.btnPlay.title = 'Pause';

    if (state.currentGW >= state.maxGW) resetRace();

    state.lastTickTime = Date.now();
    updateChart(state.currentGW + 1);
    scheduleNext();
}

function scheduleNext() {
    if (state.animationTimer) clearTimeout(state.animationTimer);

    const elapsed = Date.now() - state.lastTickTime;
    const remaining = Math.max(0, state.speed - elapsed);

    state.animationTimer = setTimeout(() => {
        if (!state.isPlaying) return;

        if (state.currentGW < state.maxGW) {
            state.lastTickTime = Date.now();
            updateChart(state.currentGW + 1);
            scheduleNext();
        } else {
            pauseRace();
        }
    }, remaining);
}

function pauseRace() {
    state.isPlaying = false;
    elements.btnPlay.querySelector('.icon-play').style.display = 'block';
    elements.btnPlay.querySelector('.icon-pause').style.display = 'none';
    elements.btnPlay.title = 'Play';
    if (state.animationTimer) {
        clearTimeout(state.animationTimer);
        state.animationTimer = null;
    }
}

function resetRace() {
    pauseRace();
    updateChart(0, true);
}

// UI Helpers
function resetState() {
    state = {
        ...state,
        leagueData: null,
        teams: [],
        historyData: {},
        maxGW: 0,
        currentGW: 0,
        isPlaying: false,
        lastTickTime: 0
    };
    elements.btnPlay.disabled = true;
    elements.btnReset.disabled = true;
    elements.progressBar.style.width = '0%';
    elements.progressText.textContent = '0%';
}

function showLoading(show) {
    elements.progressContainer.style.display = show ? 'block' : 'none';
}

function updateStatus(msg) {
    elements.statusMessage.textContent = msg;
}

function hideEmptyState() {
    elements.emptyState.style.display = 'none';
}

// Run
init();
