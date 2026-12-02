const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = 900;
const H = 550;
const lanes = [225, 450, 675];

const ui = {
  level: document.getElementById("level"),
  score: document.getElementById("score"),
  spool: document.getElementById("spool"),
  timer: document.getElementById("timer"),
  message: document.getElementById("message"),
  overlay: document.getElementById("overlay"),
  resultIcon: document.getElementById("resultIcon"),
  resultTitle: document.getElementById("resultTitle"),
  resultText: document.getElementById("resultText"),
  nextButton: document.getElementById("nextButton"),
};

const levelSettings = [
  {
    goal: 6,
    duration: 55,
    speed: 175,
    spawnRate: 1.25,
    fog: false,
  },
  {
    goal: 9,
    duration: 60,
    speed: 230,
    spawnRate: 0.9,
    fog: true,
  },
];

let levelIndex = 0;
let settings;
let lane = 1;
let score = 0;
let timeLeft = 55;
let hits = 0;
let objects = [];
let particles = [];
let spawnTimer = 0;
let elapsed = 0;
let state = "playing";
let lastTime = 0;
let shake = 0;
let bobbinTilt = 0;

function random(min, max) {
  return Math.random() * (max - min) + min;
}

function startLevel(index) {
  levelIndex = index;
  settings = levelSettings[index];

  lane = 1;
  score = 0;
  timeLeft = settings.duration;
  hits = 0;
  objects = [];
  particles = [];
  spawnTimer = 0;
  elapsed = 0;
  shake = 0;
  bobbinTilt = 0;
  state = "playing";

  ui.level.textContent = `0${index + 1}`;
  ui.message.textContent =
    index === 0
      ? "🧵 Collect 6 glowing thread crystals!"
      : "🌫️ Fog is coming! Collect 9 thread crystals!";

  ui.overlay.classList.remove("show");
  updateHUD();
}

function updateHUD() {
  ui.score.textContent = `${score} / ${settings.goal}`;
  ui.spool.textContent = `${Math.round((score / settings.goal) * 100)}%`;
  ui.timer.textContent = Math.max(0, Math.ceil(timeLeft));
}

function moveBobbin(direction) {
  if (state !== "playing") return;

  const oldLane = lane;
  lane = Math.max(0, Math.min(2, lane + direction));

  if (lane !== oldLane) {
    bobbinTilt = direction * 0.25;
    createParticles(lanes[lane], 435, "#ffbd78", 5);
  }
}

function spawnObject() {
  const isCrystal = Math.random() < 0.7;

  objects.push({
    lane: Math.floor(Math.random() * 3),
    y: -35,
    type: isCrystal ? "crystal" : "vent",
    phase: random(0, Math.PI * 2),
    collected: false,
    size: isCrystal ? 17 : 22,
  });
}

function createParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = random(0, Math.PI * 2);
    const speed = random(45, 170);

    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color,
      size: random(2, 6),
      life: 1,
    });
  }
}

function showResult(icon, title, description, buttonText, callback) {
  ui.resultIcon.textContent = icon;
  ui.resultTitle.textContent = title;
  ui.resultText.textContent = description;
  ui.nextButton.textContent = buttonText;
  ui.nextButton.onclick = callback;
  ui.overlay.classList.add("show");
}

function winLevel() {
  if (state !== "playing") return;

  state = "won";

  if (levelIndex === 0) {
    showResult(
      "🧵",
      "LEVEL 1 COMPLETE!",
      "Amazing! Your bobbin collected enough thread. The deeper lava tunnel is waiting!",
      "ENTER LEVEL 2",
      () => startLevel(1),
    );
  } else {
    showResult(
      "🏆",
      "VOLCANIC MASTER!",
      "You completed both lava tunnels and collected all the thread crystals!",
      "PLAY AGAIN",
      () => startLevel(0),
    );
  }
}

function loseLevel() {
  if (state !== "playing") return;

  state = "lost";

  showResult(
    "🔥",
    "BOBBIN OVERHEATED!",
    "Too many collisions or too little time! Try the lava tunnel again.",
    "TRY AGAIN",
    () => startLevel(levelIndex),
  );
}

// Background

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#593342");
  sky.addColorStop(0.5, "#352337");
  sky.addColorStop(1, "#201a2c");

  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Distant volcanic mountains
  ctx.fillStyle = "#39283a";
  ctx.beginPath();
  ctx.moveTo(0, 190);
  ctx.lineTo(120, 65);
  ctx.lineTo(245, 190);
  ctx.lineTo(390, 35);
  ctx.lineTo(550, 190);
  ctx.lineTo(700, 75);
  ctx.lineTo(900, 190);
  ctx.lineTo(900, H);
  ctx.lineTo(0, H);
  ctx.fill();

  // Glowing lava cracks
  ctx.strokeStyle = "#d76c42";
  ctx.lineWidth = 5;

  for (let i = 0; i < 7; i++) {
    const x = i * 155 - 20;

    ctx.beginPath();
    ctx.moveTo(x, 205);
    ctx.lineTo(x + 28, 270);
    ctx.lineTo(x - 8, 320);
    ctx.stroke();
  }

  // Three lava paths
  lanes.forEach((x, i) => {
    ctx.fillStyle = i === 1 ? "#513442" : "#49303e";
    ctx.beginPath();
    ctx.roundRect(x - 89, 85, 178, 465, 30);
    ctx.fill();

    ctx.strokeStyle = "#8b554c";
    ctx.lineWidth = 5;
    ctx.stroke();

    // Moving path highlights
    ctx.strokeStyle = "#ffb16a45";
    ctx.lineWidth = 2;

    for (let j = 0; j < 7; j++) {
      const y = (j * 100 + elapsed * 90) % 560;

      ctx.beginPath();
      ctx.moveTo(x - 48, y);
      ctx.lineTo(x + 48, y + 16);
      ctx.stroke();
    }
  });

  // Lava at the bottom
  const lavaGlow = 0.4 + Math.sin(elapsed * 3) * 0.08;
  ctx.fillStyle = `rgba(242, 105, 49, ${lavaGlow})`;
  ctx.fillRect(0, 520, W, 30);

  ctx.fillStyle = "#ffb05d";
  for (let i = 0; i < 25; i++) {
    const x = (i * 43 + elapsed * 45) % W;
    const y = 525 + Math.sin(i + elapsed * 3) * 5;
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Bobbin character

function drawBobbin() {
  const x = lanes[lane];
  const y = 430 + Math.sin(elapsed * 5) * 3;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(bobbinTilt);
  bobbinTilt *= 0.9;

  // Shadow
  ctx.fillStyle = "#100b1680";
  ctx.beginPath();
  ctx.ellipse(0, 31, 45, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bobbin body
  ctx.fillStyle = "#d79b60";
  ctx.beginPath();
  ctx.roundRect(-31, -35, 62, 70, 13);
  ctx.fill();

  ctx.strokeStyle = "#754532";
  ctx.lineWidth = 4;
  ctx.stroke();

  // Thread layers
  for (let i = 0; i < 5; i++) {
    ctx.strokeStyle = i % 2 === 0 ? "#f7d7a0" : "#e9b96f";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-27, -25 + i * 12);
    ctx.lineTo(27, -25 + i * 12);
    ctx.stroke();
  }

  // Top and bottom caps
  ctx.fillStyle = "#f1c98d";
  ctx.beginPath();
  ctx.ellipse(0, -34, 36, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0, 34, 36, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Face
  ctx.fillStyle = "#38252d";
  ctx.beginPath();
  ctx.arc(-10, -3, 3, 0, Math.PI * 2);
  ctx.arc(10, -3, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#38252d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 3, 7, 0.15, Math.PI - 0.15);
  ctx.stroke();

  // Thread tail
  ctx.strokeStyle = "#fff0c1";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(31, 0);
  ctx.quadraticCurveTo(48, -13, 53, -27);
  ctx.stroke();

  ctx.restore();

  // Player label
  ctx.fillStyle = "#fff0d9";
  ctx.font = "bold 12px Nunito";
  ctx.textAlign = "center";
  ctx.fillText("YOUR BOBBIN", x, 492);
}

// Collectibles and hazards

function drawObjects() {
  objects.forEach((obj) => {
    const x = lanes[obj.lane];
    const y = obj.y + Math.sin(elapsed * 4 + obj.phase) * 4;

    ctx.save();
    ctx.translate(x, y);

    if (obj.type === "crystal") {
      ctx.shadowColor = "#ffe08a";
      ctx.shadowBlur = 20;

      ctx.fillStyle = "#ffe08a";
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.lineTo(16, 0);
      ctx.lineTo(0, 21);
      ctx.lineTo(-16, 0);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;

      ctx.strokeStyle = "#fff8ce";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#fff8d7";
      ctx.beginPath();
      ctx.arc(-4, -5, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Volcanic vent
      ctx.fillStyle = "#e45d39";
      ctx.beginPath();
      ctx.roundRect(-24, -15, 48, 30, 9);
      ctx.fill();

      ctx.strokeStyle = "#ffb36c";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = "#ffdf9a";
      ctx.font = "bold 19px Nunito";
      ctx.textAlign = "center";
      ctx.fillText("!", 0, 7);

      ctx.fillStyle = "#ffac57";
      ctx.beginPath();
      ctx.arc(0, -22, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  });
}

function drawFog() {
  if (!settings.fog) return;

  const fog = ctx.createLinearGradient(0, 100, 0, 430);
  fog.addColorStop(0, "rgba(209, 181, 186, 0.04)");
  fog.addColorStop(0.5, "rgba(204, 177, 187, 0.23)");
  fog.addColorStop(1, "rgba(204, 177, 187, 0.04)");

  ctx.fillStyle = fog;
  ctx.fillRect(0, 90, W, 390);

  ctx.fillStyle = "#f4d8dc";
  ctx.font = "bold 13px Nunito";
  ctx.textAlign = "center";
  ctx.fillText("🌫️ FOGGY TUNNEL", 450, 110);
}

function drawParticles() {
  particles.forEach((p) => {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.globalAlpha = 1;
}

function draw() {
  ctx.save();

  if (shake > 0) {
    ctx.translate(random(-shake, shake), random(-shake, shake));
    shake *= 0.85;
    if (shake < 0.3) shake = 0;
  }

  drawBackground();
  drawObjects();
  drawBobbin();
  drawFog();
  drawParticles();

  ctx.restore();
}

// Game logic

function update(dt) {
  if (state === "playing") {
    elapsed += dt;
    timeLeft -= dt;
    spawnTimer += dt;

    if (spawnTimer >= settings.spawnRate) {
      spawnTimer = 0;
      spawnObject();
    }

    objects.forEach((obj) => {
      obj.y += settings.speed * dt;

      if (obj.lane === lane && !obj.collected && obj.y > 395 && obj.y < 470) {
        obj.collected = true;

        if (obj.type === "crystal") {
          score++;
          createParticles(lanes[lane], 430, "#ffe08a", 20);
          ui.message.textContent =
            "✨ THREAD COLLECTED! YOUR BOBBIN IS GROWING!";

          if (score >= settings.goal) {
            winLevel();
          }
        } else {
          hits++;
          shake = 9;
          createParticles(lanes[lane], 430, "#ff895b", 22);

          ui.message.textContent = `🔥 VENT HIT! ${3 - hits} CHANCES LEFT!`;

          if (hits >= 3) {
            loseLevel();
          }
        }
      }
    });

    objects = objects.filter((obj) => obj.y < 600 && !obj.collected);

    if (timeLeft <= 0) {
      loseLevel();
    }

    updateHUD();
  }

  particles.forEach((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * 1.6;
  });

  particles = particles.filter((p) => p.life > 0);
}

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.04);
  lastTime = timestamp;

  update(dt);
  draw();

  requestAnimationFrame(gameLoop);
}

// Controls

document.getElementById("left").addEventListener("click", () => {
  moveBobbin(-1);
});

document.getElementById("right").addEventListener("click", () => {
  moveBobbin(1);
});

document.getElementById("restart").addEventListener("click", () => {
  startLevel(levelIndex);
});

window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
  }

  if (event.repeat) return;

  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
    moveBobbin(-1);
  }

  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
    moveBobbin(1);
  }
});

startLevel(0);
requestAnimationFrame(gameLoop);
