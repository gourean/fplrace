const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 3000;
const FPL_BASE_URL = 'https://fantasy.premierleague.com/api';

/**
 * FPL Race Local Server
 * - Serves static files
 * - Proxies FPL API with batching logic
 */
const server = http.createServer(async (req, res) => {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // CORS Headers (Allow all for local use)
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    // --- API Proxy Logic ---
    if (pathname === '/api' || pathname === '/api/') {
        const { leagueId, page, teamIds } = parsedUrl.query;
        const fplHeaders = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'application/json',
            'Referer': 'https://fantasy.premierleague.com/'
        };

        try {
            // Route 1: League Standings
            if (leagueId && page) {
                const fplUrl = `${FPL_BASE_URL}/leagues-classic/${leagueId}/standings/?page_standings=${page}`;
                const response = await fetch(fplUrl, { headers: fplHeaders });
                if (!response.ok) throw new Error(`FPL API Error: ${response.status}`);
                const data = await response.json();
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(data));
            } 
            // Route 2: Batched Team Histories
            else if (teamIds) {
                const ids = teamIds.split(',').filter(id => id);
                
                // Fetch in parallel
                const fetchPromises = ids.map(async (id) => {
                    try {
                        const fplUrl = `${FPL_BASE_URL}/entry/${id}/history/`;
                        const response = await fetch(fplUrl, { headers: fplHeaders });
                        if (!response.ok) return { id, data: null };
                        const data = await response.json();
                        return { id, data };
                    } catch (e) {
                        return { id, data: null };
                    }
                });

                const results = await Promise.all(fetchPromises);
                const responseData = {};
                results.forEach(res => {
                    if (res && res.data) responseData[res.id] = res.data;
                });

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(responseData));
            } else {
                res.writeHead(400);
                res.end(JSON.stringify({ error: 'Missing parameters (leagueId/page or teamIds)' }));
            }
        } catch (error) {
            console.error('Proxy Error:', error.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
        return;
    }

    // --- Static File Serving ---
    let relativePath = pathname === '/' ? 'index.html' : pathname;
    let filePath = path.join(__dirname, relativePath);
    
    // Security check: ensure the file is within the current directory
    if (!filePath.startsWith(__dirname)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
    }

    const extname = path.extname(filePath).toLowerCase();
    const mimeTypes = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon',
    };

    const contentType = mimeTypes[extname] || 'application/octet-stream';

    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code === 'ENOENT') {
                res.writeHead(404);
                res.end('File not found');
            } else {
                res.writeHead(500);
                res.end(`Server Error: ${error.code}`);
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
});

server.listen(PORT, () => {
    console.log('\n----------------------------------------');
    console.log(`🚀 FPL Race Local Server is running!`);
    console.log(`🔗 URL: http://localhost:${PORT}`);
    console.log('----------------------------------------\n');
    console.log('Press Ctrl+C to stop the server.\n');
});
