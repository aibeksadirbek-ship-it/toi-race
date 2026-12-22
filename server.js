const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, "public")));

let players = new Map();
let finishOrder = [];
let race = { status: "lobby", startedAt: null, winner: null };
const FINISH = 100;

function snapshot() {
  return {
    players: [...players.values()].map(p => ({
      id: p.id,
name: p.name,
color: p.color,
vehicle: p.vehicle,
progress: p.progress
    })),
    race
  };
}
function broadcast() { io.emit("state", snapshot()); }

io.on("connection", socket => {
  socket.emit("state", snapshot());

  socket.on("join", data => {
    if (race.status === "running") return socket.emit("notice", "Жарыс жүріп жатыр. Келесі раундты күтіңіз.");

    const name = String(data?.name || "").trim().slice(0, 20);
    const color = /^#[0-9a-fA-F]{6}$/.test(data?.color) ? data.color : "#29a8ff";
    const vehicle = String(data?.vehicle || "f1");

    const allowedVehicles = ["f1", "zhiguli", "tractor", "bus", "taxi", "jeep", "truck", "lambo", "police", "toy"];

    if (!name) return socket.emit("notice", "Атыңызды жазыңыз.");

    players.set(socket.id, {
        id: socket.id,
        name,
        color,
        vehicle: allowedVehicles.includes(vehicle) ? vehicle : "f1",
        progress: 0
    });

    socket.emit("joined", { id: socket.id });
    broadcast();
});

  socket.on("voice", level => {
    if (race.status !== "running") return;

    const p = players.get(socket.id);
    if (!p) return;

    const strength = Math.max(0, Math.min(1, Number(level) || 0));

    if (strength > 0.12) {
        p.progress = Math.min(
            FINISH,
            p.progress + Math.min(1.5, (strength - 0.12) * 5.0)
        );

        if (
            p.progress >= FINISH &&
            !finishOrder.some(item => item.id === p.id)
        ) {
            finishOrder.push({
                id: p.id,
                name: p.name
            });

            if (finishOrder.length === 1) {
                race.winner = p.name;
                console.log("🏆 WINNER:", p.name);
                io.emit("winner", { name: p.name });
            }

            if (
                finishOrder.length >= 3 ||
                finishOrder.length >= players.size
            ) {
                race.status = "finished";
                io.emit("top3", finishOrder.slice(0, 3));
            }
        }

        broadcast();
    }
});

  socket.on("admin:start", () => {
    if (race.status === "running" || players.size === 0) return;
    race = { status: "running", startedAt: Date.now(), winner: null };
    for (const p of players.values()) p.progress = 0;
    broadcast();
  });

  socket.on("admin:replay", () => {
    race = { status: "lobby", startedAt: null, winner: null };
    players.clear();
    finishOrder = [];
    broadcast();
  });

  socket.on("disconnect", () => {
    players.delete(socket.id);
    broadcast();
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Race game listening on ${port}`));
