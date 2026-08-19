import * as THREE from './vendor/three.module.js';

const WIDTH = window.innerWidth;
const HEIGHT = window.innerHeight;
const COURT_SIZE = 12;
const PADDLE_WIDTH = 1.5;
const PADDLE_HEIGHT = 6;
const BALL_RADIUS = 0.3;
const WIN_SCORE = 5;
const PADDLE_SPEED = 0.22;
const BALL_LAUNCH_SPEED = 0.16;
const MAX_BALL_SPEED = 0.35;

let scene, camera, renderer;
let leftPaddle, rightPaddle, ball;
let leftScore = 0, rightScore = 0;
let gameOver = false;
let winOverlay = null;
let gauntlet = null;
let gauntletRunning = false;
let volleys = 0;

export function start() {
  const container = document.getElementById('game');
  container.innerHTML = '';

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, WIDTH / HEIGHT, 0.1, 100);
  camera.position.set(0, 8, 14);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(WIDTH, HEIGHT);
  container.appendChild(renderer.domElement);

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(5, 10, 7);
  scene.add(dirLight);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_SIZE * 2, COURT_SIZE * 2),
    new THREE.MeshStandardMaterial({ color: 0x1a1a2e, roughness: 0.8 })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const leftPaddleMat = new THREE.MeshStandardMaterial({ color: 0x4ecdc4 });
  const rightPaddleMat = new THREE.MeshStandardMaterial({ color: 0xff6b6b });

  leftPaddle = new THREE.Mesh(
    new THREE.BoxGeometry(PADDLE_WIDTH, PADDLE_HEIGHT, 0.5),
    leftPaddleMat
  );
  leftPaddle.position.set(-6, 0, 0);
  scene.add(leftPaddle);

  rightPaddle = new THREE.Mesh(
    new THREE.BoxGeometry(PADDLE_WIDTH, PADDLE_HEIGHT, 0.5),
    rightPaddleMat
  );
  rightPaddle.position.set(6, 0, 0);
  scene.add(rightPaddle);

  ball = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS),
    new THREE.MeshStandardMaterial({ color: 0xffd93d })
  );
  ball.position.set(0, 0, 0);
  scene.add(ball);

  winOverlay = document.getElementById('win-overlay');

  window.addEventListener('resize', onResize);
  document.addEventListener('keydown', onKeyDown);

  resetBall();

  if (gauntlet) {
    gauntlet.start({ ai: true, maxVolleys: 100, maxMs: 45000 });
  }

  animate();
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function onKeyDown(event) {
  if (gameOver && event.code === 'Space') {
    resetGame();
    return;
  }

  const speed = 0.15;
  switch (event.code) {
    case 'KeyW': leftPaddle.position.z -= speed; break;
    case 'KeyS': leftPaddle.position.z += speed; break;
    case 'ArrowUp': rightPaddle.position.z -= speed; break;
    case 'ArrowDown': rightPaddle.position.z += speed; break;
  }

  clampPaddles();
}

function clampPaddles() {
  const halfCourt = COURT_SIZE / 2;
  leftPaddle.position.z = Math.max(-halfCourt + PADDLE_HEIGHT / 2, Math.min(halfCourt - PADDLE_HEIGHT / 2, leftPaddle.position.z));
  rightPaddle.position.z = Math.max(-halfCourt + PADDLE_HEIGHT / 2, Math.min(halfCourt - PADDLE_HEIGHT / 2, rightPaddle.position.z));
}

function resetBall() {
  ball.position.set(0, 0, 0);
  const dir = Math.random() < 0.5 ? 1 : -1;
  ball.velocity = new THREE.Vector3(dir * BALL_LAUNCH_SPEED, (Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.3);
}

function resetGame() {
  leftScore = 0;
  rightScore = 0;
  gameOver = false;
  updateScore();
  resetBall();
  winOverlay.style.opacity = '0';
}

function updateScore() {
  document.getElementById('score-overlay').textContent = `${leftScore} - ${rightScore}`;
}

function checkCollisions() {
  const courtHalf = COURT_SIZE / 2;

  if (ball.position.x <= -courtHalf + BALL_RADIUS) {
    if (ball.velocity.x < 0 && Math.abs(ball.position.z - leftPaddle.position.z) < PADDLE_HEIGHT / 2) {
      ball.velocity.x = Math.abs(ball.velocity.x) * 1.05;
      ball.position.x = -courtHalf + BALL_RADIUS + 0.01;
      if (gauntletRunning) {
        volleys++;
      }
    } else if (ball.velocity.x < 0) {
      rightScore++;
      updateScore();
      checkWin();
    }
  }

  if (ball.position.x >= courtHalf - BALL_RADIUS) {
    if (ball.velocity.x > 0 && Math.abs(ball.position.z - rightPaddle.position.z) < PADDLE_HEIGHT / 2) {
      ball.velocity.x = -Math.abs(ball.velocity.x) * 1.05;
      ball.position.x = courtHalf - BALL_RADIUS - 0.01;
      if (gauntletRunning) {
        volleys++;
      }
    } else if (ball.velocity.x > 0) {
      leftScore++;
      updateScore();
      checkWin();
    }
  }

  ball.position.y += ball.velocity.y;
  if (ball.position.y >= courtHalf - BALL_RADIUS || ball.position.y <= -courtHalf + BALL_RADIUS) {
    ball.position.y = Math.sign(ball.position.y) * (courtHalf - BALL_RADIUS);
    ball.velocity.y *= -0.9;
  }

  const speed = Math.sqrt(ball.velocity.x ** 2 + ball.velocity.y ** 2 + ball.velocity.z ** 2);
  if (speed > MAX_BALL_SPEED) {
    ball.velocity.multiplyScalar(0.98);
  }
}

function checkWin() {
  if (leftScore >= WIN_SCORE || rightScore >= WIN_SCORE) {
    gameOver = true;
    const winner = leftScore >= WIN_SCORE ? 'Left wins!' : 'Right wins!';
    winOverlay.textContent = winner;
    winOverlay.style.opacity = '1';
  }
}

function animate() {
  requestAnimationFrame(animate);

  if (!gameOver) {
    ball.position.add(ball.velocity);
    checkCollisions();

    if (gauntletRunning && gauntlet) {
      gauntlet.targetZ = ball.position.z;
      leftPaddle.position.z += Math.max(-PADDLE_SPEED, Math.min(PADDLE_SPEED, gauntlet.targetZ - leftPaddle.position.z));
      rightPaddle.position.z += Math.max(-PADDLE_SPEED, Math.min(PADDLE_SPEED, gauntlet.targetZ - rightPaddle.position.z));
    }

    clampPaddles();
  }

  renderer.render(scene, camera);
}

window.__pongGauntlet = {
  start(opts = {}) {
    gauntletRunning = true;
    volleys = 0;
    leftScore = 0;
    rightScore = 0;
    gameOver = false;
    winOverlay.style.opacity = '0';
    updateScore();

    if (opts.ai) {
      gauntlet = {
        targetZ: 0,
        start: () => {},
        snapshot: () => window.__pongGauntlet.snapshot(),
        stop: () => window.__pongGauntlet.stop()
      };
      gauntlet.start({ ai: true, maxVolleys: opts.maxVolleys || 100, maxMs: opts.maxMs || 45000 });
    }

    resetBall();
  },
  snapshot() {
    return {
      hook: 'pong-gauntlet-v1',
      running: gauntletRunning,
      volleys: volleys,
      leftScore: leftScore,
      rightScore: rightScore,
      gameOver: gameOver,
      winner: gameOver ? (leftScore >= WIN_SCORE ? 'Left' : 'Right') : null,
      durationMs: 0,
      ballSpeed: 0,
      errors: [],
      reason: null
    };
  },
  stop() {
    gauntletRunning = false;
    gauntlet = null;
    ball.velocity.set(0, 0, 0);
  }
};
