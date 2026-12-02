
const canvas = document.getElementById("climbCanvas");
const ctx = canvas.getContext("2d");

const overlay = document.getElementById("overlay");
const overlayBtn = document.getElementById("overlayBtn");

const restartBtn = document.getElementById("restartBtn");

const levelValue = document.getElementById("levelValue");
const scoreValue = document.getElementById("scoreValue");
const staminaValue = document.getElementById("staminaValue");
const timerValue = document.getElementById("timerValue");
const fallsValue = document.getElementById("fallsValue");

const staminaBar = document.getElementById("staminaBar");
const staminaLabel = document.getElementById("staminaLabel");

const levelTitle = document.getElementById("levelTitle");
const levelDescription = document.getElementById("levelDescription");
const reachValue = document.getElementById("reachValue");

const gameMessage = document.getElementById("gameMessage");

const overlayIcon = document.getElementById("overlayIcon");
const overlayTitle = document.getElementById("overlayTitle");
const overlayMessage = document.getElementById("overlayMessage");

let width = 0;
let height = 0;

let level = 1;
let score = 0;
let stamina = 100;
let maxStamina = 100;
let falls = 3;
let timer = 55;

let maxReach = 190;

let holds = [];
let blockers = [];

let player = {
    x: 0.5,
    y: 0.93,
    startX: 0.5,
    startY: 0.93,
    targetX: 0.5,
    targetY: 0.93,
    moving: false,
    progress: 0,
    fromX: 0.5,
    fromY: 0.93,
    currentHold: null
};

let playing = false;
let gameStarted = false;

let lastTime = 0;
let animationId = null;
let moveDuration = 0.28;

// Hold colors

const holdColors = {
    easy: "#C7F36B",
    medium: "#FFBC64",
    hard: "#F27878",
    rest: "#70D9C0",
    goal: "#E9E9D8"
};

// Level configurations

const levelData = {
    1: {
        name: "Training Wall",
        description: "No time pressure. Learn to manage your reach and stamina.",
        timer: Infinity,
        holds: [
            { id: 1, x: 0.28, y: 0.79, type: "easy", cost: 12 },
            { id: 2, x: 0.59, y: 0.68, type: "medium", cost: 17 },
            { id: 3, x: 0.36, y: 0.55, type: "rest", cost: -18 },
            { id: 4, x: 0.69, y: 0.43, type: "hard", cost: 21 },
            { id: 5, x: 0.40, y: 0.30, type: "easy", cost: 12 },
            { id: 6, x: 0.63, y: 0.17, type: "rest", cost: -18 },
            { id: 7, x: 0.50, y: 0.075, type: "goal", cost: 12 }
        ],
        blockers: []
    },

    2: {
        name: "Moving Wall",
        description: "Climb carefully! Moving blockers and a 55-second challenge.",
        timer: 55,
        holds: [
            { id: 1, x: 0.27, y: 0.79, type: "easy", cost: 13 },
            { id: 2, x: 0.61, y: 0.68, type: "medium", cost: 18 },
            { id: 3, x: 0.35, y: 0.55, type: "rest", cost: -15 },
            { id: 4, x: 0.70, y: 0.43, type: "hard", cost: 23 },
            { id: 5, x: 0.39, y: 0.30, type: "medium", cost: 17 },
            { id: 6, x: 0.64, y: 0.17, type: "rest", cost: -15 },
            { id: 7, x: 0.50, y: 0.075, type: "goal", cost: 15 }
        ],
        blockers: [
            { y: 0.60, x: 0.20, speed: 0.18, direction: 1 },
            { y: 0.36, x: 0.75, speed: 0.22, direction: -1 }
        ]
    }
};

// Canvas setup

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    width = rect.width;
    height = rect.height;

    canvas.width = width * dpr;
    canvas.height = height * dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener("resize", resizeCanvas);

// Start game

function startGame() {
    cancelAnimationFrame(animationId);

    level = 1;
    score = 0;
    falls = 3;

    gameStarted = true;

    startLevel();
}

function startLevel() {
    const config = levelData[level];

    playing = true;
    stamina = 100;
    maxStamina = 100;

    timer = config.timer;

    holds = config.holds.map(hold => ({
        ...hold,
        collected: false,
        blocked: false
    }));

    blockers = config.blockers.map(blocker => ({
        ...blocker
    }));

    player = {
        x: 0.5,
        y: 0.93,
        startX: 0.5,
        startY: 0.93,
        targetX: 0.5,
        targetY: 0.93,
        moving: false,
        progress: 0,
        fromX: 0.5,
        fromY: 0.93,
        currentHold: null
    };

    levelTitle.textContent = config.name;
    levelDescription.textContent = config.description;

    reachValue.textContent = `${maxReach} px`;

    updateHUD();

    gameMessage.textContent =
        "Select a glowing hold within your reach.";

    overlay.classList.add("hidden");

    lastTime = performance.now();

    cancelAnimationFrame(animationId);

    animationId = requestAnimationFrame(gameLoop);
}

// HUD

function updateHUD() {
    levelValue.textContent = `0${level} / 02`;

    scoreValue.textContent =
        String(score).padStart(4, "0");

    staminaValue.textContent = `${Math.round(stamina)}%`;

    staminaLabel.textContent =
        `${Math.round(stamina)} / ${maxStamina}`;

    staminaBar.style.width =
        `${(stamina / maxStamina) * 100}%`;

    fallsValue.textContent =
        String(falls).padStart(2, "0");

    if (level === 1) {
        timerValue.textContent = "--";
        timerValue.style.color = "#F2F5EE";
    } else {
        timerValue.textContent = `${Math.ceil(timer)}s`;

        timerValue.style.color =
            timer <= 10 ? "#F27878" : "#F2F5EE";
    }

    staminaBar.style.background =
        stamina <= 25 ? "#F27878" : "#C7F36B";
}

// Main loop

function gameLoop(timestamp) {
    if (!playing) return;

    const delta = Math.min(
        (timestamp - lastTime) / 1000,
        0.05
    );

    lastTime = timestamp;

    if (level === 2) {
        timer -= delta;

        if (timer <= 0) {
            timer = 0;
            updateHUD();
            endGame(false, "Time ran out! Try climbing again.");
            return;
        }

        updateBlockers(delta);
    }

    updatePlayer(delta);

    drawScene(timestamp);

    updateHUD();

    animationId = requestAnimationFrame(gameLoop);
}

// Hold positions

function holdPosition(hold) {
    return {
        x: hold.x * width,
        y: hold.y * height
    };
}

function playerPosition() {
    return {
        x: player.x * width,
        y: player.y * height
    };
}

// Distance and reach

function getDistance(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;

    return Math.sqrt(dx * dx + dy * dy);
}

function canReach(hold) {
    const pos = holdPosition(hold);
    const current = playerPosition();

    const distance = getDistance(
        current.x,
        current.y,
        pos.x,
        pos.y
    );

    return distance <= maxReach;
}

// Moving blockers

function updateBlockers(delta) {
    blockers.forEach(blocker => {
        blocker.x += blocker.speed * blocker.direction * delta;

        if (blocker.x > 0.85) {
            blocker.x = 0.85;
            blocker.direction = -1;
        }

        if (blocker.x < 0.15) {
            blocker.x = 0.15;
            blocker.direction = 1;
        }
    });

    holds.forEach(hold => {
        hold.blocked = isHoldBlocked(hold);
    });
}

function isHoldBlocked(hold) {
    if (level !== 2) return false;

    const pos = holdPosition(hold);

    return blockers.some(blocker => {
        const bx = blocker.x * width;
        const by = blocker.y * height;

        return getDistance(
            pos.x,
            pos.y,
            bx,
            by
        ) < 48;
    });
}

// Player movement

function movePlayer(hold) {
    if (!playing || player.moving) return;

    if (hold.collected) return;

    const pos = holdPosition(hold);

    // Check reach
    if (!canReach(hold)) {
        gameMessage.textContent =
            "Too far! Choose a hold within your reach.";

        return;
    }

    // Check moving blocker
    if (isHoldBlocked(hold)) {
        gameMessage.textContent =
            "That hold is blocked! Wait for a clear opening.";

        return;
    }

    // Check stamina
    const cost = Math.max(0, hold.cost);

    if (stamina < cost) {
        gameMessage.textContent =
            "Not enough stamina! Look for a rest hold.";

        return;
    }

    // Save previous position
    player.fromX = player.x;
    player.fromY = player.y;

    player.targetX = hold.x;
    player.targetY = hold.y;

    player.progress = 0;
    player.moving = true;
    player.currentHold = hold;

    // Stamina calculation
    if (hold.type === "rest") {
        stamina = Math.min(
            maxStamina,
            stamina - hold.cost
        );

        gameMessage.textContent =
            "Great! Rest hold reached. Stamina recovered.";
    } else {
        stamina -= cost;

        gameMessage.textContent =
            `${hold.type.toUpperCase()} hold reached! -${cost} stamina.`;
    }

    // Score
    score += hold.type === "goal" ? 200 : 50;

    hold.collected = true;

    updateHUD();
}

// Animate player

function updatePlayer(delta) {
    if (!player.moving) return;

    player.progress += delta / moveDuration;

    const t = Math.min(player.progress, 1);

    // Smooth movement
    const smooth = t * t * (3 - 2 * t);

    player.x =
        player.fromX +
        (player.targetX - player.fromX) * smooth;

    player.y =
        player.fromY +
        (player.targetY - player.fromY) * smooth;

    if (t >= 1) {
        player.moving = false;

        player.x = player.targetX;
        player.y = player.targetY;

        if (player.currentHold?.type === "goal") {
            completeLevel();
        }

        player.currentHold = null;

        if (stamina <= 0 && playing) {
            gameMessage.textContent =
                "You're exhausted! Find a rest hold or continue carefully.";
        }
    }
}

// Canvas background

function drawBackground() {
    ctx.fillStyle = "#35443B";
    ctx.fillRect(0, 0, width, height);

    // Climbing wall texture
    for (let x = 0; x < width; x += 45) {
        for (let y = 0; y < height; y += 45) {
            ctx.fillStyle = "rgba(255,255,255,0.035)";
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Vertical wall panels
    for (let x = 0; x < width; x += 150) {
        ctx.fillStyle = "rgba(0,0,0,0.08)";
        ctx.fillRect(x, 0, 1, height);
    }

    // Wall lighting
    const gradient = ctx.createLinearGradient(
        0, 0, width, height
    );

    gradient.addColorStop(0, "rgba(255,255,255,0.06)");
    gradient.addColorStop(1, "rgba(0,0,0,0.16)");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    // Ground line
    ctx.fillStyle = "#17251D";
    ctx.fillRect(0, height - 12, width, 12);
}

// Draw route lines

function drawRoute() {
    const current = playerPosition();

    holds.forEach(hold => {
        if (hold.collected) return;

        const pos = holdPosition(hold);

        if (getDistance(
            current.x,
            current.y,
            pos.x,
            pos.y
        ) <= maxReach) {

            ctx.beginPath();
            ctx.setLineDash([5, 7]);

            ctx.moveTo(current.x, current.y);
            ctx.lineTo(pos.x, pos.y);

            ctx.strokeStyle =
                hold.blocked
                    ? "rgba(242,120,120,0.2)"
                    : "rgba(199,243,107,0.45)";

            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.setLineDash([]);
        }
    });
}

// Draw climbing holds

function drawHold(hold) {
    const pos = holdPosition(hold);

    const reachable = canReach(hold);
    const blocked = isHoldBlocked(hold);

    const color = blocked
        ? "#777F83"
        : holdColors[hold.type];

    const radius = hold.type === "goal" ? 18 : 13;

    // Reachable glow
    if (reachable && !hold.collected && !blocked) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, radius + 9, 0, Math.PI * 2);

        ctx.fillStyle = "rgba(199,243,107,0.12)";
        ctx.fill();
    }

    // Hold shadow
    ctx.beginPath();
    ctx.ellipse(
        pos.x + 2,
        pos.y + 4,
        radius + 2,
        radius * 0.75,
        0,
        0,
        Math.PI * 2
    );

    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fill();

    // Hold shape
    ctx.beginPath();

    ctx.ellipse(
        pos.x,
        pos.y,
        radius + 1,
        radius * 0.75,
        -0.3,
        0,
        Math.PI * 2
    );

    ctx.fillStyle = hold.collected
        ? "#67766C"
        : color;

    ctx.fill();

    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Hold label
    ctx.fillStyle = "#18251C";
    ctx.font = "900 10px Nunito";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillText(
        hold.type === "rest" ? "+" :
        hold.type === "goal" ? "★" :
        hold.id,
        pos.x,
        pos.y
    );

    // Cost indicator
    if (!hold.collected && hold.type !== "goal") {
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 9px Nunito";

        ctx.fillText(
            hold.type === "rest"
                ? `+${Math.abs(hold.cost)}`
                : `-${hold.cost}`,
            pos.x,
            pos.y + 25
        );
    }

    if (blocked) {
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 9px Nunito";
        ctx.fillText("BLOCKED", pos.x, pos.y - 24);
    }
}

// Draw moving blockers

function drawBlockers() {
    blockers.forEach(blocker => {
        const x = blocker.x * width;
        const y = blocker.y * height;

        ctx.save();

        ctx.shadowBlur = 14;
        ctx.shadowColor = "#F27878";

        ctx.fillStyle = "#B85E5E";

        ctx.beginPath();
        ctx.roundRect(
            x - 32,
            y - 7,
            64,
            14,
            7
        );

        ctx.fill();

        ctx.shadowBlur = 0;

        ctx.strokeStyle = "#FFB2A7";
        ctx.lineWidth = 1;

        ctx.stroke();

        // Warning stripes
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 2;

        for (let i = -20; i <= 20; i += 12) {
            ctx.beginPath();
            ctx.moveTo(x + i - 3, y - 5);
            ctx.lineTo(x + i + 3, y + 5);
            ctx.stroke();
        }

        ctx.restore();
    });
}

// Draw climber character

function drawPlayer(timestamp) {
    const x = player.x * width;
    const y = player.y * height;

    const swing = player.moving
        ? Math.sin(timestamp / 70) * 5
        : Math.sin(timestamp / 300) * 2;

    ctx.save();

    ctx.translate(x, y);

    // Body
    ctx.strokeStyle = "#E9EEE5";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";

    // Torso
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(0, 17);
    ctx.stroke();

    // Arms
    ctx.lineWidth = 5;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-13 - swing, -14);
    ctx.lineTo(-20 - swing, -22);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(13 + swing, -12);
    ctx.lineTo(19 + swing, -20);
    ctx.stroke();

    // Legs
    ctx.strokeStyle = "#C7F36B";

    ctx.beginPath();
    ctx.moveTo(0, 17);
    ctx.lineTo(-12, 29);
    ctx.lineTo(-16 - swing, 37);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 17);
    ctx.lineTo(12, 27);
    ctx.lineTo(17 + swing, 36);
    ctx.stroke();

    // Head
    ctx.fillStyle = "#F2C9A5";

    ctx.beginPath();
    ctx.arc(0, -15, 8, 0, Math.PI * 2);
    ctx.fill();

    // Helmet
    ctx.fillStyle = "#C7F36B";

    ctx.beginPath();
    ctx.arc(0, -18, 8, Math.PI, Math.PI * 2);
    ctx.lineTo(9, -15);
    ctx.lineTo(-9, -15);
    ctx.fill();

    ctx.restore();
}

// Complete drawing

function drawScene(timestamp) {
    ctx.clearRect(0, 0, width, height);

    drawBackground();

    drawRoute();

    if (level === 2) {
        drawBlockers();
    }

    holds.forEach(drawHold);

    drawPlayer(timestamp);
}

// Canvas click interaction

canvas.addEventListener("pointerdown", event => {
    if (!playing || player.moving) return;

    const rect = canvas.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    for (let i = holds.length - 1; i >= 0; i--) {
        const hold = holds[i];

        if (hold.collected) continue;

        const pos = holdPosition(hold);

        const distance = getDistance(
            x,
            y,
            pos.x,
            pos.y
        );

        if (distance < 26) {
            movePlayer(hold);
            return;
        }
    }
});

// Level progression

function completeLevel() {
    playing = false;

    cancelAnimationFrame(animationId);

    score += level === 1 ? 250 : 500;

    updateHUD();

    if (level === 1) {
        showOverlay(
            "🏅",
            "TRAINING COMPLETE!",
            "Excellent climbing! Level 2 introduces moving blockers and a time challenge.",
            "ENTER LEVEL 2",
            () => {
                level = 2;
                startLevel();
            }
        );
    } else {
        endGame(
            true,
            "Amazing performance! You reached the summit and completed both climbing routes."
        );
    }
}

// Falls

function registerFall(message) {
    if (!playing) return;

    falls--;

    // Return to the last safe hold
    player.x = player.fromX;
    player.y = player.fromY;

    player.targetX = player.fromX;
    player.targetY = player.fromY;

    player.moving = false;
    player.currentHold = null;

    stamina = Math.max(0, stamina - 8);

    gameMessage.textContent = message;

    updateHUD();

    if (falls <= 0) {
        endGame(false, "You used all your available attempts.");
    }
}

// Win / lose

function endGame(won, message) {
    playing = false;

    cancelAnimationFrame(animationId);

    if (won) {
        showOverlay(
            "🏆",
            "SUMMIT REACHED!",
            message + " Final score: " + score,
            "PLAY AGAIN",
            startGame
        );
    } else {
        showOverlay(
            "🧗",
            "CLIMB FAILED",
            message + " Final score: " + score,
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
    "🧗",
    "Ready to Climb?",
    "Choose the right holds, conserve your stamina and reach the summit.",
    "START CLIMBING",
    startGame
);
