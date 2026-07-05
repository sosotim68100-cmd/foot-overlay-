require("dotenv").config();
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const fetch = require("node-fetch");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Redirige la racine du site vers le dashboard, pour éviter le "Cannot GET /"
app.get("/", (req, res) => {
  res.redirect("/dashboard.html");
});

const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "change_moi";
const AF_BASE = "https://v3.football.api-sports.io";

function afHeaders() {
  return {
    "x-apisports-key": RAPIDAPI_KEY,
  };
}

/* ---------- État du match en cours (une seule "session" à la fois) ---------- */
let currentFixtureId = null;
let pollTimer = null;
let lineupsCache = null; // on garde les compos en mémoire, récupérées une seule fois

/* ---------- Vérification simple du mot de passe admin ---------- */
function checkAdmin(req, res, next) {
  const provided = req.headers["x-admin-password"];
  if (provided !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Mot de passe admin incorrect" });
  }
  next();
}

/* ---------- Recherche de matchs par date (+ filtre équipe optionnel) ---------- */
app.get("/api/search", async (req, res) => {
  const { date, team } = req.query;
  if (!date) return res.status(400).json({ error: "Paramètre 'date' requis (AAAA-MM-JJ)" });

  try {
    const r = await fetch(`${AF_BASE}/fixtures?date=${date}`, { headers: afHeaders() });
    const data = await r.json();
    let results = data.response || [];

    if (team) {
      const t = team.toLowerCase();
      results = results.filter(
        (f) =>
          f.teams.home.name.toLowerCase().includes(t) ||
          f.teams.away.name.toLowerCase().includes(t)
      );
    }

    res.json(
      results.map((f) => ({
        fixtureId: f.fixture.id,
        date: f.fixture.date,
        status: f.fixture.status.short,
        elapsed: f.fixture.status.elapsed,
        home: f.teams.home.name,
        away: f.teams.away.name,
        homeLogo: f.teams.home.logo,
        awayLogo: f.teams.away.logo,
        league: f.league.name,
      }))
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/* ---------- Récupération + diffusion des données du match en cours ---------- */
async function fetchAndBroadcast() {
  if (!currentFixtureId) return;

  try {
    const [fixtureRes, statsRes] = await Promise.all([
      fetch(`${AF_BASE}/fixtures?id=${currentFixtureId}`, { headers: afHeaders() }),
      fetch(`${AF_BASE}/fixtures/statistics?fixture=${currentFixtureId}`, { headers: afHeaders() }),
    ]);

    const fixtureData = await fixtureRes.json();
    const statsData = await statsRes.json();
    const fixture = fixtureData.response?.[0];
    if (!fixture) return;

    // Compos récupérées une seule fois (elles ne changent pas en cours de match,
    // sauf remplacements gérés séparément par l'API dans les events)
    if (!lineupsCache) {
      try {
        const lineupsRes = await fetch(`${AF_BASE}/fixtures/lineups?fixture=${currentFixtureId}`, {
          headers: afHeaders(),
        });
        const lineupsData = await lineupsRes.json();
        if (lineupsData.response?.length >= 2) {
          lineupsCache = lineupsData.response;
        }
      } catch (e) {
        console.error("Erreur récupération compos:", e.message);
      }
    }

    io.emit("match-update", {
      fixture,
      stats: statsData.response,
      lineups: lineupsCache,
    });
  } catch (e) {
    console.error("Erreur poll:", e.message);
    io.emit("match-error", { message: e.message });
  }
}

/* ---------- Démarrer le suivi d'un match ---------- */
app.post("/api/start", checkAdmin, (req, res) => {
  const { fixtureId, intervalSeconds } = req.body;
  if (!fixtureId) return res.status(400).json({ error: "fixtureId manquant" });

  currentFixtureId = fixtureId;
  lineupsCache = null;
  if (pollTimer) clearInterval(pollTimer);

  const interval = (intervalSeconds || 20) * 1000;
  fetchAndBroadcast(); // premier appel immédiat
  pollTimer = setInterval(fetchAndBroadcast, interval);

  res.json({ ok: true, fixtureId, intervalSeconds: interval / 1000 });
});

/* ---------- Arrêter le suivi ---------- */
app.post("/api/stop", checkAdmin, (req, res) => {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  currentFixtureId = null;
  lineupsCache = null;
  io.emit("match-stopped");
  res.json({ ok: true });
});

/* ---------- Statut courant ---------- */
app.get("/api/status", (req, res) => {
  res.json({ running: !!pollTimer, fixtureId: currentFixtureId });
});

io.on("connection", (socket) => {
  console.log("Client connecté:", socket.id);
  // Si un match tourne déjà, on envoie l'état actuel au nouveau client (l'overlay
  // qu'on vient d'ajouter dans OBS par exemple) sans attendre le prochain cycle.
  if (currentFixtureId) {
    fetchAndBroadcast();
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Serveur lancé sur le port ${PORT}`);
  if (!RAPIDAPI_KEY) {
    console.warn("⚠️  RAPIDAPI_KEY n'est pas définie ! Ajoute-la dans les variables d'environnement.");
  }
});
