// ── Global State ──────────────────────────────────────────────
let scene, camera, renderer, controls;
const cubies = [];
let activeColor = 'red';

let solutionMoves   = [];
let currentMoveIndex = -1;
let isAnimating      = false;

// ── Colour maps ───────────────────────────────────────────────
const COLOR_HEX = {
    red:    0xC62828,
    blue:   0x1565C0,
    yellow: 0xFBC02D,
    green:  0x2E7D32,
    white:  0xffffff,
    orange: 0xEF6C00
};

const COLOR_TO_FACE = {
    white:  'U',
    orange: 'L',
    green:  'F',
    red:    'R',
    yellow: 'D',
    blue:   'B'
};

const MOVE_NAMES = {
    U: 'Top layer',
    D: 'Bottom layer',
    R: 'Right layer',
    L: 'Left layer',
    F: 'Front layer',
    B: 'Back layer'
};

// ── Init ──────────────────────────────────────────────────────
function init() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd0d0d0);

    camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 100);
    camera.position.set(6, 6, 8);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.6);
    d1.position.set(10, 15, 10);
    scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.25);
    d2.position.set(-10, -10, -10);
    scene.add(d2);

    // Orbit controls bound to the drag pad only
    const dragPad = document.getElementById('drag-pad');
    controls = new THREE.OrbitControls(camera, dragPad);
    controls.enableDamping  = true;
    controls.dampingFactor  = 0.07;
    controls.minDistance    = 4;
    controls.maxDistance    = 18;

    buildCube();
    setupUI();
    renderer.domElement.addEventListener('click', onCubeClick);

    animate();
}

// ── Build 3×3×3 grid ─────────────────────────────────────────
function buildCube() {
    const sp = 1.05;
    for (let x = -1; x <= 1; x++) {
        for (let y = -1; y <= 1; y++) {
            for (let z = -1; z <= 1; z++) {
                const geo  = new THREE.BoxGeometry(1, 1, 1);
                const mats = Array(6).fill(null).map(() =>
                    new THREE.MeshLambertMaterial({ color: 0xffffff })
                );
                const cubie = new THREE.Mesh(geo, mats);
                cubie.position.set(x * sp, y * sp, z * sp);
                cubie.userData = { gx: x, gy: y, gz: z };

                // Black border edges
                cubie.add(new THREE.LineSegments(
                    new THREE.EdgesGeometry(geo),
                    new THREE.LineBasicMaterial({ color: 0x111111, linewidth: 2 })
                ));

                scene.add(cubie);
                cubies.push(cubie);
            }
        }
    }
}

// ── Render loop ───────────────────────────────────────────────
function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}

// ── UI wiring ─────────────────────────────────────────────────
function setupUI() {
    // Colour palette
    document.querySelectorAll('.color-btn').forEach(btn => {
        btn.addEventListener('click', e => {
            document.querySelector('.color-btn.active')?.classList.remove('active');
            e.currentTarget.classList.add('active');
            activeColor = e.currentTarget.dataset.color;
        });
    });

    // Arrow rotation
    document.querySelectorAll('.rot-btn').forEach(btn => {
        btn.addEventListener('click', () => rotateView(btn.dataset.dir));
    });

    document.getElementById('reset-camera-btn').addEventListener('click', resetCamera);
    document.getElementById('reset-btn').addEventListener('click', resetColors);
    document.getElementById('solve-btn').addEventListener('click', startSolve);
    document.getElementById('next-step-btn').addEventListener('click', advanceNext);
    document.getElementById('prev-step-btn').addEventListener('click', reversePrev);

    window.addEventListener('resize', onResize);
}

function onResize() {
    const c = document.getElementById('canvas-container');
    camera.aspect = c.clientWidth / c.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(c.clientWidth, c.clientHeight);
}

function resetCamera() {
    camera.position.set(6, 6, 8);
    camera.lookAt(0, 0, 0);
    controls.update();
}

// ── Camera orbit helpers ──────────────────────────────────────
function rotateView(dir) {
    const a = Math.PI / 8;
    const { x, y, z } = camera.position;

    if (dir === 'left') {
        camera.position.x = x * Math.cos(a)  - z * Math.sin(a);
        camera.position.z = x * Math.sin(a)  + z * Math.cos(a);
    } else if (dir === 'right') {
        camera.position.x = x * Math.cos(-a) - z * Math.sin(-a);
        camera.position.z = x * Math.sin(-a) + z * Math.cos(-a);
    } else {
        rotateVertically(dir === 'up' ? a : -a);
    }
    camera.lookAt(0, 0, 0);
}

function rotateVertically(angle) {
    const { x, y, z } = camera.position;
    const r   = Math.sqrt(x*x + y*y + z*z);
    const nY  = y * Math.cos(angle) + Math.sqrt(x*x + z*z) * Math.sin(angle);
    if (nY < r * 0.95 && nY > -r * 0.95) {
        const sc = Math.sqrt((r*r - nY*nY) / (x*x + z*z));
        camera.position.x = x * sc;
        camera.position.y = nY;
        camera.position.z = z * sc;
    }
}

// ── Raycasting: click to paint ────────────────────────────────
function onCubeClick(event) {
    const rect  = renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width)  *  2 - 1,
        -((event.clientY - rect.top)  / rect.height) *  2 + 1
    );

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(cubies);

    if (hits.length > 0) {
        const obj = hits[0].object;
        const fi  = hits[0].face.materialIndex;
        if (Array.isArray(obj.material) && fi >= 0 && fi < 6) {
            obj.material[fi] = new THREE.MeshLambertMaterial({ color: COLOR_HEX[activeColor] });
            obj.material[fi].needsUpdate = true;
        }
    }
}

// ── Reset all faces to white ──────────────────────────────────
function resetColors() {
    cubies.forEach(c => {
        for (let i = 0; i < 6; i++) {
            c.material[i] = new THREE.MeshLambertMaterial({ color: 0xffffff });
            c.material[i].needsUpdate = true;
        }
    });
    solutionMoves    = [];
    currentMoveIndex = -1;
    document.getElementById('solution-playback-container').style.display = 'none';
    document.getElementById('controls-container').style.display = 'flex';
}

// ── Cube state helpers ────────────────────────────────────────
function materialToLetter(mat) {
    if (!mat) return '?';
    const h = mat.color.getHex();
    for (const [name, val] of Object.entries(COLOR_HEX))
        if (val === h) return COLOR_TO_FACE[name];
    return '?';
}

// Maps Three.js BoxGeometry face indices to solver string positions
// BoxGeometry order: 0=+X(R), 1=−X(L), 2=+Y(U), 3=−Y(D), 4=+Z(F), 5=−Z(B)
function mapToSolverIndex(fi, x, y, z) {
    if (fi === 2) return       (z + 1) * 3 + (x + 1);           // U
    if (fi === 0) return  9 + (2 - (y + 1)) * 3 + (z + 1);      // R
    if (fi === 4) return 18 + (2 - (y + 1)) * 3 + (x + 1);      // F
    if (fi === 3) return 27 + (2 - (z + 1)) * 3 + (x + 1);      // D
    if (fi === 1) return 36 + (2 - (y + 1)) * 3 + (2 - (z + 1));// L
    if (fi === 5) return 45 + (2 - (y + 1)) * 3 + (2 - (x + 1));// B
    return 0;
}

function getCubeState() {
    const state = new Array(54).fill('?');
    cubies.forEach(c => {
        const { gx, gy, gz } = c.userData;
        for (let i = 0; i < 6; i++) {
            const outside =
                (gy ===  1 && i === 2) || (gy === -1 && i === 3) ||
                (gx ===  1 && i === 0) || (gx === -1 && i === 1) ||
                (gz ===  1 && i === 4) || (gz === -1 && i === 5);
            if (outside)
                state[mapToSolverIndex(i, gx, gy, gz)] = materialToLetter(c.material[i]);
        }
    });
    return state.join('');
}

function isCubeValid(s) {
    if (s.length !== 54) {
        alert(`Error: expected 54 stickers, got ${s.length}.`); return false;
    }
    if (s.includes('?')) {
        alert('Some faces are unpainted! Paint every visible face before solving.'); return false;
    }
    const cnt = {};
    for (const ch of s) cnt[ch] = (cnt[ch] || 0) + 1;
    for (const [l, n] of Object.entries(cnt)) {
        if (!'URFDLB'.includes(l)) { alert(`Invalid colour "${l}" detected.`); return false; }
        if (n !== 9) { alert(`"${l}" appears ${n} times — need exactly 9.`); return false; }
    }
    return true;
}

// ── Solver ────────────────────────────────────────────────────
function startSolve() {
    const s = getCubeState();
    if (!isCubeValid(s)) return;

    try {
        const sol = window.Cube.solve(s);
        if (sol && sol.trim()) {
            solutionMoves    = sol.trim().split(' ').filter(m => m !== '');
            currentMoveIndex = -1;

            document.getElementById('controls-container').style.display = 'none';
            const pb = document.getElementById('solution-playback-container');
            pb.style.display = 'flex';
            document.getElementById('step-counter-display').innerText =
                `Ready — ${solutionMoves.length} moves. Press Next →`;
        } else {
            alert('Cube is already solved!');
        }
    } catch (err) {
        console.error('Solver error:', err);
        alert('Solver error. Double-check all 54 faces are painted correctly.');
    }
}

// ── Playback ──────────────────────────────────────────────────
function moveName(mv) {
    const face    = mv[0];
    const isPrime = mv.includes("'");
    const isDouble= mv.includes('2');
    const dir     = isDouble ? '180°' : isPrime ? 'counter-clockwise' : 'clockwise';
    return `${MOVE_NAMES[face] || face} — ${dir}`;
}

function showMoveLabel(text) {
    const lbl = document.getElementById('move-label');
    lbl.innerText = text;
    lbl.style.opacity = '1';
    clearTimeout(lbl._t);
    lbl._t = setTimeout(() => { lbl.style.opacity = '0'; }, 1400);
}

function advanceNext() {
    if (isAnimating || currentMoveIndex >= solutionMoves.length - 1) return;
    currentMoveIndex++;
    const mv = solutionMoves[currentMoveIndex];
    document.getElementById('step-counter-display').innerText =
        `Move ${currentMoveIndex + 1} / ${solutionMoves.length}: ${mv}`;
    showMoveLabel(moveName(mv));
    animateMove(mv, false);
}

function reversePrev() {
    if (isAnimating || currentMoveIndex < 0) return;
    const mv = solutionMoves[currentMoveIndex];
    showMoveLabel('Undo: ' + mv);
    animateMove(mv, true, () => {
        currentMoveIndex--;
        const disp = document.getElementById('step-counter-display');
        disp.innerText = currentMoveIndex < 0
            ? `Ready — ${solutionMoves.length} moves`
            : `Move ${currentMoveIndex + 1} / ${solutionMoves.length}: ${solutionMoves[currentMoveIndex]}`;
    });
}

// ── Smooth animated layer rotation ───────────────────────────
function getLayerCubies(face) {
    const sp = 1.05;
    return cubies.filter(c => {
        const rx = Math.round(c.position.x / sp);
        const ry = Math.round(c.position.y / sp);
        const rz = Math.round(c.position.z / sp);
        if (face === 'U') return ry ===  1;
        if (face === 'D') return ry === -1;
        if (face === 'R') return rx ===  1;
        if (face === 'L') return rx === -1;
        if (face === 'F') return rz ===  1;
        if (face === 'B') return rz === -1;
    });
}

function animateMove(mv, inverse, onDone) {
    isAnimating = true;

    const face     = mv[0];
    const isPrime  = mv.includes("'");
    const isDouble = mv.includes('2');

    // Base quarter-turn angle, modified by prime / double / inverse
    let totalAngle = Math.PI / 2;
    if (isPrime)  totalAngle = -totalAngle;
    if (isDouble) totalAngle *= 2;
    if (inverse)  totalAngle = -totalAngle;

    // Sign convention to match solver's face orientation
    const sign = (face === 'U' || face === 'R' || face === 'F') ? -1 : 1;
    const finalAngle = totalAngle * sign;

    // Axis of rotation
    const axisVec =
        (face === 'U' || face === 'D') ? new THREE.Vector3(0, 1, 0) :
        (face === 'R' || face === 'L') ? new THREE.Vector3(1, 0, 0) :
                                          new THREE.Vector3(0, 0, 1);

    // Temporarily attach layer cubies to a pivot for group rotation
    const layer = getLayerCubies(face);
    const pivot = new THREE.Object3D();
    scene.add(pivot);
    layer.forEach(c => pivot.attach(c));

    // Eased tween over DURATION ms
    const DURATION = 320;
    const start    = performance.now();

    function tick(now) {
        const t    = Math.min((now - start) / DURATION, 1);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOutQuad
        pivot.rotation.setFromVector3(axisVec.clone().multiplyScalar(finalAngle * ease));

        if (t < 1) { requestAnimationFrame(tick); return; }

        // Snap to final angle, detach from pivot, snap positions to grid
        pivot.rotation.setFromVector3(axisVec.clone().multiplyScalar(finalAngle));
        const sp = 1.05;
        layer.forEach(c => {
            scene.attach(c);
            c.position.x = Math.round(c.position.x / sp) * sp;
            c.position.y = Math.round(c.position.y / sp) * sp;
            c.position.z = Math.round(c.position.z / sp) * sp;
            c.userData.gx = Math.round(c.position.x / sp);
            c.userData.gy = Math.round(c.position.y / sp);
            c.userData.gz = Math.round(c.position.z / sp);
        });
        scene.remove(pivot);
        isAnimating = false;
        if (onDone) onDone();
    }
    requestAnimationFrame(tick);
}

// ── Boot ──────────────────────────────────────────────────────
window.addEventListener('load', init);
