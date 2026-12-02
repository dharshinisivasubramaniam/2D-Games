
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const restartBtn = document.getElementById("restartBtn");
const overlay = document.getElementById("overlay");
const overlayBtn = document.getElementById("overlayBtn");

const levelValue = document.getElementById("levelValue");
const scoreValue = document.getElementById("scoreValue");
const timerValue = document.getElementById("timerValue");
const livesValue = document.getElementById("livesValue");
const targetValue = document.getElementById("targetValue");

const instructionTitle = document.getElementById("instructionTitle");
const instructionText = document.getElementById("instructionText");
const sequenceList = document.getElementById("sequenceList");

const switchPanel = document.getElementById("switchPanel");
const slowSwitch = document.getElementById("slowSwitch");
const barrierSwitch = document.getElementById("barrierSwitch");

const slowCount = document.getElementById("slowCount");
const barrierCount = document.getElementById("barrierCount");

const overlayIcon = document.getElementById("overlayIcon");
const overlayTitle = document.getElementById("overlayTitle");
const overlayMessage = document.getElementById("overlayMessage");

let width = 0;
let height = 0;

let bubbles = [];
let particles = [];

let level = 1;
let score = 0;
let lives = 3;
let timer = 60;
let nextTarget = 1;

let playing = false;
let gameStarted = false;

let lastTime = 0;
let animationId = null;

let slowCharges = 2;
let barrierCharges = 2;

let slowUntil = 0;
let barrierUntil = 0;

let barrierActive = false;

const colors = [
    "#55E5E9",
    "#A68AFF",
    "#FF86C6",
    "#FFD166",
    "#78E6A5",
    "#FF9B70",
    "#79A9FF",
    "#E8A5FF"
];

// Canvas sizing

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();

    const oldWidth = width;
    const oldHeight = height;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    width = rect.width;
    height = rect.height;

    canvas.width = width * dpr;
    canvas.height = height * dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (oldWidth && oldHeight && bubbles.length) {
        bubbles.forEach(bubble => {
            bubble.x = (bubble.x / oldWidth) * width;
            bubble.y = (bubble.y / oldHeight) * height;
        });
    }
}

window.addEventListener("resize", resizeCanvas);

// Bubble creation

function createBubbles(count) {
    bubbles = [];

    for (let i = 1; i <= count; i++) {
        const radius = level === 1 ? 25 : 23;

        bubbles.push({
            id: i,
            x: radius + Math.random() * (width - radius * 2),
            y: radius + Math.random() * (height - radius * 2),
            radius,
            speedX: (Math.random() - 0.5) * 150,
            speedY: (Math.random() - 0.5) * 150,
            color: colors[(i - 1) % colors.length],
            popped: false,
            wobble: Math.random() * Math.PI * 2
        });
    }

    // Ensure bubbles move at a visible speed.
    bubbles.forEach(bubble => {
        if (Math.abs(bubble.speedX) < 35) {
            bubble.speedX = bubble.speedX < 0 ? -50 : 50;
        }

        if (Math.abs(bubble.speedY) < 35) {
            bubble.speedY = bubble.speedY < 0 ? -50 : 50;
        }
    });
}

// Start game

function startGame() {
    cancelAnimationFrame(animationId);

    level = 1;
    score = 0;
    lives = 3;

    gameStarted = true;

    startLevel();
}

function startLevel() {
    playing = true;

    nextTarget = 1;

    timer = level === 1 ? 60 : 75;

    slowCharges = level === 2 ? 2 : 0;
    barrierCharges = level === 2 ? 2 : 0;

    slowUntil = 0;
    barrierUntil = 0;
    barrierActive = false;

    createBubbles(level === 1 ? 5 : 8);

    updateHUD();

    if (level === 1) {
        instructionTitle.textContent = "Pop in the right order!";
        instructionText.textContent =
            "Find bubble 1 first, then continue in ascending order.";

        switchPanel.classList.add("hidden");
    } else {
        instructionTitle.textContent = "Master the bubble field!";
        instructionText.textContent =
            "Use switches wisely. You have only 3 mistakes and limited switch charges.";

        switchPanel.classList.remove("hidden");
    }

    renderSequence();

    overlay.classList.add("hidden");

    lastTime = performance.now();

    cancelAnimationFrame(animationId);
    animationId = requestAnimationFrame(gameLoop);
}

// HUD

function updateHUD() {
    levelValue.textContent = `0${level} / 02`;
    scoreValue.textContent = String(score).padStart(4, "0");
    timerValue.textContent = `${Math.ceil(timer)}s`;
    livesValue.textContent = String(lives).padStart(2, "0");
    targetValue.textContent = String(nextTarget).padStart(2, "0");

    slowCount.textContent = slowCharges;
    barrierCount.textContent = barrierCharges;

    slowSwitch.disabled = slowCharges <= 0 || !playing;
    barrierSwitch.disabled = barrierCharges <= 0 || !playing;

    timerValue.style.color = timer <= 10 ? "#FF8585" : "#F4F6FF";
    livesValue.style.color = lives === 1 ? "#FF8585" : "#F4F6FF";
}

function renderSequence() {
    sequenceList.innerHTML = "";

    const count = level === 1 ? 5 : 8;

    for (let i = 1; i <= count; i++) {
        const item = document.createElement("div");

        item.className = "sequence-item";
        item.textContent = i;

        if (i < nextTarget) {
            item.classList.add("completed");
        }

        if (i === nextTarget) {
            item.classList.add("current");
        }

        sequenceList.appendChild(item);
    }
}

// Main game loop

function gameLoop(timestamp) {
    if (!playing) return;

    const delta = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    timer -= delta;

    if (timer <= 0) {
        timer = 0;
        updateHUD();
        endGame(false, "Time is up! Try again.");
        return;
    }

    if (slowUntil && timestamp > slowUntil) {
        slowUntil = 0;
    }

    if (barrierUntil && timestamp > barrierUntil) {
        barrierUntil = 0;
        barrierActive = false;
    }

    updateBubbles(delta, timestamp);
    updateParticles(delta);
    drawScene(timestamp);

    updateHUD();

    animationId = requestAnimationFrame(gameLoop);
}

// Bubble movement

function updateBubbles(delta, timestamp) {
    const slowActive = timestamp < slowUntil;
    const speedMultiplier = slowActive ? 0.35 : 1;

    const barrierY = height / 2;

    bubbles.forEach(bubble => {
        if (bubble.popped) return;

        bubble.x += bubble.speedX * delta * speedMultiplier;
        bubble.y += bubble.speedY * delta * speedMultiplier;

        bubble.wobble += delta * 2;

        // Wall collision
        if (bubble.x - bubble.radius < 0) {
            bubble.x = bubble.radius;
            bubble.speedX *= -1;
        }

        if (bubble.x + bubble.radius > width) {
            bubble.x = width - bubble.radius;
            bubble.speedX *= -1;
        }

        if (bubble.y - bubble.radius < 0) {
            bubble.y = bubble.radius;
            bubble.speedY *= -1;
        }

        if (bubble.y + bubble.radius > height) {
            bubble.y = height - bubble.radius;
            bubble.speedY *= -1;
        }

        // Level 2 barrier collision
        if (level === 2 && barrierActive) {
            const distance = Math.abs(bubble.y - barrierY);

            if (
                distance < bubble.radius + 3 &&
                bubble.x > width * 0.12 &&
                bubble.x < width * 0.88
            ) {
                bubble.speedY *= -1;

                bubble.y = barrierY +
                    Math.sign(bubble.y - barrierY || 1) *
                    (bubble.radius + 5);
            }
        }
    });
}

// Drawing

function drawScene(timestamp) {
    ctx.clearRect(0, 0, width, height);

    drawBackground();

    if (level === 2 && barrierActive) {
        drawBarrier(timestamp);
    }

    if (timestamp < slowUntil) {
        drawSlowEffect();
    }

    bubbles.forEach(bubble => {
        if (!bubble.popped) {
            drawBubble(bubble);
        }
    });

    particles.forEach(particle => {
        ctx.globalAlpha = particle.life / particle.maxLife;

        ctx.beginPath();
        ctx.arc(
            particle.x,
            particle.y,
            particle.radius,
            0,
            Math.PI * 2
        );

        ctx.fillStyle = particle.color;
        ctx.fill();
    });

    ctx.globalAlpha = 1;
}

function drawBackground() {
    ctx.fillStyle = "#0c1428";
    ctx.fillRect(0, 0, width, height);

    // Background dots
    ctx.fillStyle = "rgba(130,160,220,0.12)";

    for (let x = 20; x < width; x += 35) {
        for (let y = 20; y < height; y += 35) {
            ctx.beginPath();
            ctx.arc(x, y, 1, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Decorative corner lights
    const gradient = ctx.createRadialGradient(
        width / 2,
        height / 2,
        10,
        width / 2,
        height / 2,
        height
    );

    gradient.addColorStop(0, "rgba(90,120,210,0.04)");
    gradient.addColorStop(1, "rgba(10,15,30,0.2)");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
}

function drawBubble(bubble) {
    const pulse = Math.sin(bubble.wobble) * 1.5;
    const radius = bubble.radius + pulse;

    // Outer glow
    ctx.shadowBlur = 18;
    ctx.shadowColor = bubble.color;

    // Bubble body
    const gradient = ctx.createRadialGradient(
        bubble.x - radius * 0.35,
        bubble.y - radius * 0.4,
        2,
        bubble.x,
        bubble.y,
        radius
    );

    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.18, bubble.color);
    gradient.addColorStop(1, bubble.color + "88");

    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.shadowBlur = 0;

    // Bubble outline
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Shine
    ctx.beginPath();
    ctx.arc(
        bubble.x - radius * 0.3,
        bubble.y - radius * 0.35,
        radius * 0.18,
        0,
        Math.PI * 2
    );

    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fill();

    // Number
    ctx.fillStyle = "#10182e";
    ctx.font = "900 18px Nunito";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bubble.id, bubble.x, bubble.y + 1);
}

function drawBarrier(timestamp) {
    const y = height / 2;

    ctx.save();

    ctx.shadowBlur = 15;
    ctx.shadowColor = "#A68AFF";

    ctx.strokeStyle = "rgba(166,138,255,0.9)";
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 9]);

    ctx.beginPath();
    ctx.moveTo(width * 0.12, y);
    ctx.lineTo(width * 0.88, y);
    ctx.stroke();

    ctx.setLineDash([]);

    ctx.fillStyle = "#C9B9FF";
    ctx.font = "bold 10px Nunito";
    ctx.textAlign = "center";

    ctx.fillText(
        "BARRIER ACTIVE",
        width / 2,
        y - 12
    );

    ctx.restore();
}

function drawSlowEffect() {
    ctx.fillStyle = "rgba(84,228,232,0.07)";
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#54E4E8";
    ctx.font = "bold 12px Nunito";
    ctx.textAlign = "center";

    ctx.fillText("SLOW FIELD ACTIVE", width / 2, 24);
}

// Mouse and touch interaction

function handlePointer(event) {
    if (!playing) return;

    event.preventDefault();

    const rect = canvas.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    for (let i = bubbles.length - 1; i >= 0; i--) {
        const bubble = bubbles[i];

        if (bubble.popped) continue;

        const dx = x - bubble.x;
        const dy = y - bubble.y;

        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance <= bubble.radius + 7) {
            popBubble(bubble);
            return;
        }
    }
}

canvas.addEventListener("pointerdown", handlePointer);

// Bubble popping rules

function popBubble(bubble) {
    if (!playing || bubble.popped) return;

    if (bubble.id === nextTarget) {
        bubble.popped = true;

        score += 100;
        nextTarget++;

        createPopParticles(
            bubble.x,
            bubble.y,
            bubble.color
        );

        renderSequence();
        updateHUD();

        const total = level === 1 ? 5 : 8;

        if (nextTarget > total) {
            completeLevel();
        }

    } else {
        // Incorrect order
        lives--;

        createPopParticles(
            bubble.x,
            bubble.y,
            "#FF6B82",
            8
        );

        updateHUD();

        if (lives <= 0) {
            endGame(false, "Too many mistakes! Give it another try.");
        }
    }
}

// Particle effects

function createPopParticles(x, y, color, amount = 15) {
    for (let i = 0; i < amount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 160;

        particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius: 2 + Math.random() * 4,
            color,
            life: 0.5,
            maxLife: 0.5
        });
    }
}

function updateParticles(delta) {
    particles.forEach(particle => {
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;

        particle.life -= delta;
    });

    particles = particles.filter(
        particle => particle.life > 0
    );
}

// Level progression

function completeLevel() {
    playing = false;

    score += Math.ceil(timer) * 10;

    cancelAnimationFrame(animationId);

    if (level === 1) {
        showOverlay(
            "🎉",
            "Level 1 Complete!",
            "Great job! Level 2 introduces environmental switches and limited resources.",
            "START LEVEL 2",
            () => {
                level = 2;
                startLevel();
            }
        );
    } else {
        endGame(
            true,
            "Excellent! You mastered both Bubble Burst levels."
        );
    }
}

// Switch mechanics

slowSwitch.addEventListener("click", () => {
    if (!playing || level !== 2 || slowCharges <= 0) return;

    slowCharges--;

    slowUntil = performance.now() + 5000;

    updateHUD();
});

barrierSwitch.addEventListener("click", () => {
    if (!playing || level !== 2 || barrierCharges <= 0) return;

    barrierCharges--;

    barrierActive = true;
    barrierUntil = performance.now() + 6000;

    updateHUD();
});

// End game

function endGame(won, message) {
    playing = false;

    cancelAnimationFrame(animationId);

    if (won) {
        score += 500;

        showOverlay(
            "🏆",
            "YOU WON!",
            message + " Final score: " + score,
            "PLAY AGAIN",
            startGame
        );
    } else {
        showOverlay(
            "💫",
            "GAME OVER",
            message + " Your score: " + score,
            "TRY AGAIN",
            startGame
        );
    }

    updateHUD();
}

// Overlay

function showOverlay(icon, title, message, buttonText, callback) {
    overlayIcon.textContent = icon;
    overlayTitle.textContent = title;
    overlayMessage.textContent = message;
    overlayBtn.textContent = buttonText;

    overlay.classList.remove("hidden");

    overlayBtn.onclick = callback;
}

// Restart

restartBtn.addEventListener("click", () => {
    startGame();
});

// Initial screen

resizeCanvas();

drawScene(0);

showOverlay(
    "🫧",
    "Ready to burst?",
    "Pop every bubble in the correct order. Can you clear both levels?",
    "START GAME",
    startGame
);
