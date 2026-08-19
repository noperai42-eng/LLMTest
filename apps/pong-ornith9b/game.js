import * as THREE from './vendor/three.module.js';

const WIN_SCORE = 5;
const PADDLE_X = 6;
const PADDLE_Z_MIN = -5.5;
const PADDLE_Z_MAX = 5.5;
const PADDLE_SPEED = 0.22;
const BALL_SPEED = 0.16;
const WALL_Z = 6;
const MISS_X = 7;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 10, 14);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dir = new THREE.DirectionalLight(0xffffff, 0.8);
dir.position.set(5, 10, 5);
scene.add(dir);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(20, 20),
  new THREE.MeshStandardMaterial({ color: 0x222222 })
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

const paddleGeo = new THREE.BoxGeometry(1, 4, 0.6);
const paddleMat = new THREE.MeshStandardMaterial({ color: 0xffffff });

const leftPaddle = new THREE.Mesh(paddleGeo, paddleMat);
leftPaddle.position.x = -PADDLE_X;
scene.add(leftPaddle);

const rightPaddle = new THREE.Mesh(paddleGeo, paddleMat.clone());
rightPaddle.position.x = PADDLE_X;
scene.add(rightPaddle);

const ball = new THREE.Mesh(
  new THREE.SphereGeometry(0.5, 16, 16),
  new THREE.MeshStandardMaterial({ color: 0xff0000 })
);
scene.add(ball);

const keys = {};
document.addEventListener('keydown', (e) => {
  keys[e.key] = true;
  if (e.key === ' ' && leftScore === rightScore && gameRunning) resetBall();
});
document.addEventListener('keyup', (e) => { keys[e.key] = false; });

let leftScore = 0;
let rightScore = 0;
let volleys = 0;
let gameRunning = false;
const overlay = document.getElementById('overlay');

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function resetBall() {
  ball.position.set(0, 0, 0);
  const vz = (Math.random() * 2 - 1) * 0.5;
  ball.userData.velocity = new THREE.Vector3(
    (Math.random() - 0.5) * 0.2,
    0,
    vz
  ).normalize().multiplyScalar(BALL_SPEED);
}

function resetMatch() {
  leftScore = 0;
  rightScore = 0;
  volleys = 0;
  gameRunning = true;
  resetBall();
  updateOverlay();
}

function updateOverlay() {
  overlay.textContent = `L-${rightScore} ${leftScore}-R   volleys:${volleys}`;
}

function update() {
  if (!gameRunning) return;

  if (keys['w']) leftPaddle.position.z -= PADDLE_SPEED;
  if (keys['s']) leftPaddle.position.z += PADDLE_SPEED;
  if (keys['ArrowUp']) rightPaddle.position.z -= PADDLE_SPEED;
  if (keys['ArrowDown']) rightPaddle.position.z += PADDLE_SPEED;

  leftPaddle.position.z = clamp(leftPaddle.position.z, PADDLE_Z_MIN, PADDLE_Z_MAX);
  rightPaddle.position.z = clamp(rightPaddle.position.z, PADDLE_Z_MIN, PADDLE_Z_MAX);

  if (gauntletRunning && aiEnabled) {
    leftPaddle.position.z = clamp(ball.position.z, PADDLE_Z_MIN, PADDLE_Z_MAX);
    rightPaddle.position.z = clamp(ball.position.z, PADDLE_Z_MIN, PADDLE_Z_MAX);
  }

  ball.position.addScaledVector(ball.userData.velocity, 1);

  if (ball.position.z > WALL_Z) {
    ball.position.z = WALL_Z;
    ball.userData.velocity.z *= -1;
  }
  if (ball.position.z < -WALL_Z) {
    ball.position.z = -WALL_Z;
    ball.userData.velocity.z *= -1;
  }

  if (ball.position.x < -MISS_X) {
    rightScore++;
    handleScore('right');
  }
  if (ball.position.x > MISS_X) {
    leftScore++;
    handleScore('left');
  }

  if (ball.position.x <= leftPaddle.position.x && ball.userData.velocity.x < 0) {
    if (ball.position.distanceTo(leftPaddle.position) < 1.2) {
      ball.userData.velocity.x *= -1;
      ball.userData.velocity.multiplyScalar(1.02);
      const speed = ball.userData.velocity.length();
      if (speed > 0.35) ball.userData.velocity.setLength(0.35);
      volleys++;
    }
  }
  if (ball.position.x >= rightPaddle.position.x && ball.userData.velocity.x > 0) {
    if (ball.position.distanceTo(rightPaddle.position) < 1.2) {
      ball.userData.velocity.x *= -1;
      ball.userData.velocity.multiplyScalar(1.02);
      const speed = ball.userData.velocity.length();
      if (speed > 0.35) ball.userData.velocity.setLength(0.35);
      volleys++;
    }
  }

  if (gauntletRunning) {
    checkGauntletEnd();
  } else if (leftScore >= WIN_SCORE || rightScore >= WIN_SCORE) {
    gameRunning = false;
    overlay.textContent = leftScore >= WIN_SCORE ? 'Left wins' : 'Right wins';
  }

  updateOverlay();
}

function handleScore(side) {
  if (gauntletRunning) {
    endGauntlet('score');
    return;
  }
  gameRunning = false;
  overlay.textContent = side === 'left' ? 'Left wins' : 'Right wins';
}

function checkGauntletEnd() {
  if (volleys >= maxVolleys) {
    endGauntlet('max_volleys');
  } else if (leftScore >= WIN_SCORE || rightScore >= WIN_SCORE) {
    endGauntlet('score');
  }
}

function endGauntlet(reason) {
  gauntletRunning = false;
  gameRunning = false;
  ball.userData.velocity.set(0, 0, 0);
  overlay.textContent = `Done: ${reason}`;
}

let gauntletRunning = false;
let gauntletElapsed = 0;
let maxVolleys = 100;
let maxMs = 45000;
let aiEnabled = false;
let gauntletStart = 0;

function startGauntlet(opts = {}) {
  gauntletRunning = true;
  gameRunning = true;
  maxVolleys = opts.maxVolleys || 100;
  maxMs = opts.maxMs || 45000;
  aiEnabled = opts.ai !== false;
  leftScore = 0;
  rightScore = 0;
  volleys = 0;
  gauntletStart = performance.now();
  gauntletElapsed = 0;
  resetBall();
  updateOverlay();
}

export function start(opts = {}) {
  startGauntlet(opts);
}

window.__pongGauntlet = {
  start(opts = {}) {
    startGauntlet(opts);
  },
  snapshot() {
    return {
      hook: 'pong-gauntlet-v1',
      running: gauntletRunning,
      volleys: volleys,
      leftScore: leftScore,
      rightScore: rightScore,
      gameOver: !gauntletRunning,
      winner: null,
      durationMs: Math.floor(gauntletElapsed),
      ballSpeed: ball.userData.velocity ? ball.userData.velocity.length() : 0,
      errors: [],
      reason: null,
    };
  },
  stop() {
    gauntletRunning = false;
    gameRunning = false;
    ball.userData.velocity.set(0, 0, 0);
    updateOverlay();
  },
};

function animate() {
  requestAnimationFrame(animate);
  if (gauntletRunning) {
    gauntletElapsed = performance.now() - gauntletStart;
    if (gauntletElapsed >= maxMs) {
      endGauntlet('timeout');
    }
  }
  update();
  renderer.render(scene, camera);
}

startGauntlet();
gameRunning = true;
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
