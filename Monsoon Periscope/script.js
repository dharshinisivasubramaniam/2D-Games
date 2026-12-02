
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = 900;
const H = 550;

const laneX = [225, 450, 675];

const ui = {
  level: document.getElementById("level"),
  score: document.getElementById("score"),
  waterText: document.getElementById("waterText"),
  timer: document.getElementById("timer"),
  message: document.getElementById("levelMessage"),
  overlay: document.getElementById("overlay"),
  resultIcon: document.getElementById("resultIcon"),
  resultTitle: document.getElementById("resultTitle"),
  resultText: document.getElementById("resultText"),
  nextButton: document.getElementById("nextButton")
};

const levelSettings = [
  {
    goal: 5,
    duration: 45,
    speed: 170,
    spawnRate: 1.5,
    gravity: false
  },
  {
    goal: 8,
    duration: 50,
    speed: 225,
    spawnRate: 1.05,
    gravity: true
  }
];

let levelIndex = 0;
let settings;
let boatLane = 1;
let score = 0;
let timeLeft = 45;
let water = 0;
let elapsed = 0;
let spawnTimer = 0;
let moveCount = 0;
let reverseControls = false;
let objects = [];
let particles = [];
let state = "playing";
let lastTime = 0;

function random(min, max) {
  return Math.random() * (max - min) + min;
}

function startLevel(index) {
  levelIndex = index;
  settings = levelSettings[index];

  boatLane = 1;
  score = 0;
  timeLeft = settings.duration;
  water = 0;
  elapsed = 0;
  spawnTimer = 0;
  moveCount = 0;
  reverseControls = false;
  objects = [];
  particles = [];
  state = "playing";

  ui.level.textContent = `0${index + 1}`;
  ui.message.textContent = index === 0
    ? "🌿 Collect 5 glowing lotus tokens!"
    : "🌪️ Monsoon is stronger! Watch the controls!";

  ui.overlay.classList.remove("show");
  updateHUD();
}

function updateHUD() {
  ui.score.textContent = `${score} / ${settings.goal}`;

  const waterPercent = Math.round(water);

  ui.waterText.textContent = waterPercent < 35
    ? "LOW"
    : waterPercent < 70
      ? "RISING"
      : "DANGER";

  ui.waterText.style.color = waterPercent >= 70 ? "#d56d48" : "#244b3a";
  ui.timer.textContent = Math.ceil(timeLeft);
}

function moveBoat(direction) {
  if (state !== "playing") return;

  if (reverseControls) direction *= -1;

  boatLane = Math.max(0, Math.min(2, boatLane + direction));
  moveCount++;

  // Gravity changes the controls after every fifth move in Level 2.
  if (settings.gravity && moveCount % 5 === 0) {
    reverseControls = !reverseControls;
    ui.message.textContent = reverseControls
      ? "🌪️ WIND SHIFT! CONTROLS REVERSED!"
      : "🌿 WIND CALMED! NORMAL CONTROLS!";
  }
}

function spawnObject() {
  const isToken = Math.random() < 0.65;

  const object = {
    lane: Math.floor(Math.random() * 3),
    y: -30,
    type: isToken ? "token" : "sentry",
    size: isToken ? 17 : 20,
    collected: false,
    phase: random(0, Math.PI * 2)
  };

  objects.push(object);
}

function createBurst(x, y, color) {
  for (let i = 0; i < 16; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = random(50, 180);

    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      color,
      size: random(2, 6)
    });
  }
}

function finishLevel() {
  if (state !== "playing") return;

  state = "won";

  if (levelIndex === 0) {
    showResult(
      "🌸",
      "LEVEL 1 COMPLETE!",
      "Great driving! You found all five lotus tokens. Ready for the monsoon challenge?",
      "PLAY LEVEL 2",
      () => startLevel(1)
    );
  } else {
    showResult(
      "🏆",
      "ADVENTURE COMPLETE!",
      "Amazing! You safely navigated both hillside terrace stages.",
      "PLAY AGAIN",
      () => startLevel(0)
    );
  }
}

function loseLevel() {
  if (state !== "playing") return;

  state = "lost";

  showResult(
    "🌊",
    "MONSOON OVERFLOW!",
    "The water rose too high. Give it another try!",
    "TRY AGAIN",
    () => startLevel(levelIndex)
  );
}

function showResult(icon, title, description, buttonText, callback) {
  ui.resultIcon.textContent = icon;
  ui.resultTitle.textContent = title;
  ui.resultText.textContent = description;
  ui.nextButton.textContent = buttonText;
  ui.nextButton.onclick = callback;
  ui.overlay.classList.add("show");
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#a6d9cb");
  sky.addColorStop(1, "#e1efc4");

  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Hills
  ctx.fillStyle = "#7db58a";
  ctx.beginPath();
  ctx.moveTo(0, 160);
  ctx.quadraticCurveTo(180, 20, 390, 155);
  ctx.quadraticCurveTo(620, 5, 900, 155);
  ctx.lineTo(900, H);
  ctx.lineTo(0, H);
  ctx.fill();

  ctx.fillStyle = "#5c9b72";
  ctx.beginPath();
  ctx.moveTo(0, 230);
  ctx.quadraticCurveTo(200, 115, 450, 230);
  ctx.quadraticCurveTo(690, 130, 900, 225);
  ctx.lineTo(900, H);
  ctx.lineTo(0, H);
  ctx.fill();

  // Three water lanes
  for (let i = 0; i < 3; i++) {
    const x = laneX[i];

    ctx.fillStyle = "#6bc7c0";
    ctx.beginPath();
    ctx.roundRect(x - 91, 90, 182, 460, 32);
    ctx.fill();

    ctx.strokeStyle = "#e0f5cf";
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.strokeStyle = "#ffffff70";
    ctx.lineWidth = 2;

    for (let j = 0; j < 9; j++) {
      const y = (j * 85 + elapsed * 115) % 550;

      ctx.beginPath();
      ctx.moveTo(x - 48, y);
      ctx.quadraticCurveTo(x, y + 10, x + 48, y);
      ctx.stroke();
    }
  }

  // Terrace borders
  ctx.strokeStyle = "#a9c68b";
  ctx.lineWidth = 8;

  for (let y = 155; y < H; y += 110) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(450, y - 18, 900, y);
    ctx.stroke();
  }

  // Decorative rain
  ctx.strokeStyle = "#ffffff60";
  ctx.lineWidth = 2;

  for (let i = 0; i < 35; i++) {
    const x = (i * 97 + elapsed * 75) % W;
    const y = (i * 73 + elapsed * 140) % H;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 5, y + 12);
    ctx.stroke();
  }
}

function drawBoat() {
  const x = laneX[boatLane];
  const y = 435;

  ctx.save();
  ctx.translate(x, y);

  // Boat shadow
  ctx.fillStyle = "#286b5d50";
  ctx.beginPath();
  ctx.ellipse(0, 15, 48, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boat
  ctx.fillStyle = "#a76b3d";
  ctx.beginPath();
  ctx.moveTo(-43, -10);
  ctx.lineTo(43, -10);
  ctx.lineTo(29, 19);
  ctx.quadraticCurveTo(0, 32, -29, 19);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#714728";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Boat inside
  ctx.fillStyle = "#e8bb7d";
  ctx.fillRect(-25, -10, 50, 9);

  // Little passenger
  ctx.fillStyle = "#f2bd8d";
  ctx.beginPath();
  ctx.arc(0, -23, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#287456";
  ctx.beginPath();
  ctx.arc(0, -27, 13, Math.PI, 0);
  ctx.fill();

  // Periscope
  ctx.strokeStyle = "#eaf1ce";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, -33);
  ctx.lineTo(0, -49);
  ctx.lineTo(15, -49);
  ctx.stroke();

  ctx.fillStyle = "#f8dc82";
  ctx.beginPath();
  ctx.arc(17, -49, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Lane indicator
  ctx.fillStyle = "#ffffffd9";
  ctx.beginPath();
  ctx.roundRect(x - 36, 481, 72, 24, 12);
  ctx.fill();

  ctx.fillStyle = "#387b5c";
  ctx.font = "bold 11px Nunito";
  ctx.textAlign = "center";
  ctx.fillText("YOUR BOAT", x, 497);
}

function drawObjects() {
  objects.forEach(obj => {
    const x = laneX[obj.lane];
    const y = obj.y;
    const bob = Math.sin(elapsed * 4 + obj.phase) * 4;

    ctx.save();
    ctx.translate(x, y + bob);

    if (obj.type === "token") {
      // Glowing lotus
      ctx.shadowColor = "#fff28a";
      ctx.shadowBlur = 18;

      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 3);

        ctx.fillStyle = "#fff4a2";
        ctx.beginPath();
        ctx.ellipse(0, -8, 7, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#f2a54f";
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Sentry marker
      ctx.fillStyle = "#e47b57";
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff2ce";
      ctx.font = "bold 20px Nunito";
      ctx.textAlign = "center";
      ctx.fillText("!", 0, 7);
    }

    ctx.restore();
  });
}

function drawWaterEffect() {
  const height = water * 1.5;

  ctx.fillStyle = `rgba(42, 137, 180, ${0.06 + water / 900})`;
  ctx.fillRect(0, H - height, W, height);

  if (water > 65) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px Nunito";
    ctx.textAlign = "center";
    ctx.fillText("⚠ MONSOON WATER RISING!", W / 2, 80);
  }
}

function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.globalAlpha = 1;
}

function update(dt) {
  if (state === "playing") {
    elapsed += dt;
    timeLeft -= dt;
    water += levelIndex === 0 ? dt * 0.8 : dt * 1.3;

    spawnTimer += dt;

    if (spawnTimer >= settings.spawnRate) {
      spawnTimer = 0;
      spawnObject();
    }

    objects.forEach(obj => {
      obj.y += settings.speed * dt;

      // Collision with the player's boat
      if (
        !obj.collected &&
        obj.lane === boatLane &&
        obj.y > 405 &&
        obj.y < 468
      ) {
        obj.collected = true;

        if (obj.type === "token") {
          score++;
          createBurst(laneX[boatLane], 435, "#fff1a1");

          ui.message.textContent = "🌸 BEAUTIFUL! LOTUS TOKEN COLLECTED!";

          if (score >= settings.goal) {
            finishLevel();
          }
        } else {
          water += 16;
          createBurst(laneX[boatLane], 435, "#ff9976");
          ui.message.textContent = "⚠ SENTRIES AHEAD! WATCH YOUR BOAT!";
        }
      }
    });

    objects = objects.filter(obj => obj.y < 600 && !obj.collected);

    if (timeLeft <= 0 || water >= 100) {
      loseLevel();
    }

    if (water >= 70 && state === "playing") {
      ui.message.textContent = "🌊 DANGER! THE MONSOON WATER IS RISING!";
    }

    updateHUD();
  }

  particles.forEach(p => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * 1.7;
  });

  particles = particles.filter(p => p.life > 0);
}

function draw() {
  drawBackground();
  drawObjects();
  drawBoat();
  drawWaterEffect();
  drawParticles();
}

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.04);
  lastTime = timestamp;

  update(dt);
  draw();

  requestAnimationFrame(gameLoop);
}

// Input
document.getElementById("left").addEventListener("click", () => moveBoat(-1));
document.getElementById("right").addEventListener("click", () => moveBoat(1));

document.getElementById("restart").addEventListener("click", () => {
  startLevel(levelIndex);
});

window.addEventListener("keydown", event => {
  if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
  }

  if (event.repeat) return;

  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
    moveBoat(-1);
  }

  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
    moveBoat(1);
  }
});

startLevel(0);
requestAnimationFrame(gameLoop);
