import * as THREE from './vendor/three.module.js';

const PADDLE_SPEED = 0.22;
const BALL_SPEED_CAP = 0.35;
const PADDLE_X = 6;
const PADDLE_Z_LIMIT = 5.5;
const WALL_Z = 6;
const MISS_X = 7;
const WIN_SCORE = 5;

let scene, camera, renderer, ball, leftPaddle, rightPaddle;
let ballVelocity = new THREE.Vector3();
let leftScore = 0, rightScore = 0;
let volleys = 0;
let running = false;
let gameOver = false;
let winner = null;
let gauntletRunning = false;
let gauntletStart = 0;
let gauntletEnd = 0;
let gauntletMaxVolleys = 100;
let gauntletMaxMs = 45000;
let gauntletReason = null;
let errors = [];
let keys = {};

function resetBall() {
  ball.position.set(0, 0, 0);
  const angle = (Math.random() - 0.5) * 0.6;
  const speed = 0.16;
  ballVelocity.set(Math.cos(angle) * speed, 0, Math.sin(angle) * speed);
  ball.userData.velocity = ballVelocity;
}

function updateHUD() {
  const overlay = document.getElementById('score-overlay');
  if (overlay) {
    overlay.textContent = `${leftScore}-${rightScore}   volleys:${volleys}`;
  }
}

function scorePoint(side) {
  if (side === 'left') rightScore++;
  else leftScore++;
  updateHUD();
  if (!gauntletRunning) {
    if (leftScore >= WIN_SCORE || rightScore >= WIN_SCORE) {
      gameOver = true;
      winner = leftScore >= WIN_SCORE ? 'Left' : 'Right';
      const winOverlay = document.getElementById('win-overlay');
      if (winOverlay) {
        winOverlay.textContent = `${winner} wins`;
        winOverlay.style.opacity = '1';
      }
    }
  }
}

function checkMiss() {
  if (Math.abs(ball.position.x) > MISS_X) {
    if (ball.position.x < 0) scorePoint('left');
    else scorePoint('right');
    if (!gauntletRunning) {
      gauntletReason = 'score';
    }
    resetBall();
  }
}

function updatePaddles() {
  if (gauntletRunning) {
    const target = ball.position.z;
    const dz = Math.max(-PADDLE_SPEED, Math.min(PADDLE_SPEED, target - leftPaddle.position.z));
    leftPaddle.position.z += dz;
    leftPaddle.position.z = Math.max(-PADDLE_Z_LIMIT, Math.min(PADDLE_Z_LIMIT, leftPaddle.position.z));

    const dz2 = Math.max(-PADDLE_SPEED, Math.min(PADDLE_SPEED, target - rightPaddle.position.z));
    rightPaddle.position.z += dz2;
    rightPaddle.position.z = Math.max(-PADDLE_Z_LIMIT, Math.min(PADDLE_Z_LIMIT, rightPaddle.position.z));
  } else {
    if (keys['KeyW']) leftPaddle.position.z -= PADDLE_SPEED;
    if (keys['KeyS']) leftPaddle.position.z += PADDLE_SPEED;
    leftPaddle.position.z = Math.max(-PADDLE_Z_LIMIT, Math.min(PADDLE_Z_LIMIT, leftPaddle.position.z));

    if (keys['ArrowUp']) rightPaddle.position.z -= PADDLE_SPEED;
    if (keys['ArrowDown']) rightPaddle.position.z += PADDLE_SPEED;
    rightPaddle.position.z = Math.max(-PADDLE_Z_LIMIT, Math.min(PADDLE_Z_LIMIT, rightPaddle.position.z));
  }
}

function updateBall() {
  ball.position.add(ballVelocity);

  if (ball.position.z > WALL_Z || ball.position.z < -WALL_Z) {
    ballVelocity.z *= -1;
    ball.position.z = Math.max(-WALL_Z, Math.min(WALL_Z, ball.position.z));
  }

  const paddleZ = 0.5;
  const paddleHalf = 1.0;
  const ballRadius = 0.3;

  // Left paddle hit
  if (ball.position.x < -PADDLE_X + paddleHalf + ballRadius && ball.position.x > -PADDLE_X - paddleHalf - ballRadius) {
    if (ball.position.z > leftPaddle.position.z - paddleHalf - ballRadius && ball.position.z < leftPaddle.position.z + paddleHalf + ballRadius) {
      if (ballVelocity.x < 0) {
        ballVelocity.x *= -1;
        ballVelocity.multiplyScalar(1.02);
        if (ballVelocity.length() > BALL_SPEED_CAP) ballVelocity.setLength(BALL_SPEED_CAP);
        volleys++;
        updateHUD();
      }
    }
  }

  // Right paddle hit
  if (ball.position.x > PADDLE_X - paddleHalf - ballRadius && ball.position.x < PADDLE_X + paddleHalf + ballRadius) {
    if (ball.position.z > rightPaddle.position.z - paddleHalf - ballRadius && ball.position.z < rightPaddle.position.z + paddleHalf + ballRadius) {
      if (ballVelocity.x > 0) {
        ballVelocity.x *= -1;
        ballVelocity.multiplyScalar(1.02);
        if (ballVelocity.length() > BALL_SPEED_CAP) ballVelocity.setLength(BALL_SPEED_CAP);
        volleys++;
        updateHUD();
      }
    }
  }
}

function animate() {
  if (!running) return;
  requestAnimationFrame(animate);

  if (gameOver && !gauntletRunning) {
    return;
  }

  updatePaddles();
  updateBall();
  checkMiss();

  if (gauntletRunning) {
    const elapsed = performance.now() - gauntletStart;
    if (volleys >= gauntletMaxVolleys) {
      gauntletReason = 'max_volleys';
      gauntletRunning = false;
      gauntletEnd = performance.now();
    } else if (elapsed >= gauntletMaxMs) {
      gauntletReason = 'timeout';
      gauntletRunning = false;
      gauntletEnd = performance.now();
    }
  }

  renderer.render(scene, camera);
}

export function start() {
  const container = document.getElementById('game');
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 10, 14);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.appendChild(renderer.domElement);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const paddleGeo = new THREE.BoxGeometry(0.5, 2, 2);
  const paddleMat = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
  leftPaddle = new THREE.Mesh(paddleGeo, paddleMat);
  leftPaddle.position.set(-PADDLE_X, 0, 0);
  scene.add(leftPaddle);

  rightPaddle = new THREE.Mesh(paddleGeo, paddleMat);
  rightPaddle.position.set(PADDLE_X, 0, 0);
  scene.add(rightPaddle);

  const ballGeo = new THREE.SphereGeometry(0.3, 16, 16);
  const ballMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  ball = new THREE.Mesh(ballGeo, ballMat);
  scene.add(ball);

  resetBall();

  window.addEventListener('keydown', (e) => { keys[e.code] = true; });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !gauntletRunning) {
      leftScore = 0; rightScore = 0; volleys = 0;
      gameOver = false; winner = null;
      const winOverlay = document.getElementById('win-overlay');
      if (winOverlay) winOverlay.style.opacity = '0';
      resetBall();
      updateHUD();
    }
  });

  running = true;
  animate();
}

window.__pongGauntlet = {
  start(opts = {}) {
    const ai = opts.ai !== false;
    gauntletMaxVolleys = opts.maxVolleys || 100;
    gauntletMaxMs = opts.maxMs || 45000;
    leftScore = 0; rightScore = 0; volleys = 0;
    gameOver = false; winner = null;
    gauntletReason = null;
    errors = [];
    resetBall();
    gauntletRunning = true;
    gauntletStart = performance.now();
    gauntletEnd = 0;
    updateHUD();
  },
  snapshot() {
    let durationMs = 0;
    if (gauntletRunning) {
      durationMs = performance.now() - gauntletStart;
    } else if (gauntletEnd > 0) {
      durationMs = gauntletEnd - gauntletStart;
    }
    return {
      hook: 'pong-gauntlet-v1',
      running: gauntletRunning,
      volleys,
      leftScore,
      rightScore,
      gameOver,
      winner,
      durationMs,
      ballSpeed: ballVelocity.length(),
      errors,
      reason: gauntletReason,
    };
  },
  stop() {
    gauntletRunning = false;
    gauntletEnd = performance.now();
    ballVelocity.set(0, 0, 0);
  },
};
