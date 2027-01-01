
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import playerCarUrl from './assets/cars/player-car.glb?url';
import trafficSedanUrl from './assets/cars/traffic-sedan.glb?url';
import trafficSuvUrl from './assets/cars/traffic-suv.glb?url';
import pineTreeUrl from './assets/trees/pine-tree.glb?url';
import oakTreeUrl from './assets/trees/oak-tree.glb?url';
import { getViewportSize } from './viewport.js';

// ==========================================
// 1. SCENE
// ==========================================

const scene = new THREE.Scene();
let sceneNeedsRender = true;
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 100, 350);
const MOBILE_PIXEL_RATIO_LIMIT = 1.25;
const compactViewportQuery = window.matchMedia('(max-width: 700px)');
const coarsePointerQuery = window.matchMedia('(pointer: coarse)');
const isMobilePerformanceMode = () => compactViewportQuery.matches || coarsePointerQuery.matches;
const environmentColors = {
    day: new THREE.Color(0x88c4e8),
    night: new THREE.Color(0x111a2c),
    sunset: new THREE.Color(0xf0a06a),
    current: new THREE.Color(0x88c4e8)
};

// ==========================================
// 2. CAMERA
// ==========================================

const gameContainer = document.getElementById('game-container');
const initialPortrait = window.innerHeight > window.innerWidth;
let viewportIsPortrait = initialPortrait;
const camera = new THREE.PerspectiveCamera(
    initialPortrait ? 82 : 65,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
);
camera.position.set(0, initialPortrait ? 7.7 : 5, initialPortrait ? 20 : 15);

// ==========================================
// 3. RENDERER
// ==========================================

const renderer = new THREE.WebGLRenderer({
    antialias: !isMobilePerformanceMode() && window.innerWidth > 700
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(
    window.devicePixelRatio || 1,
    isMobilePerformanceMode() ? MOBILE_PIXEL_RATIO_LIMIT : 2
));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

gameContainer.appendChild(renderer.domElement);

// ==========================================
// 4. LIGHTING
// ==========================================

const sunlight = new THREE.DirectionalLight(0xffffff, 2.5);

sunlight.position.set(-30, 50, 20);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(1024, 1024);

sunlight.shadow.camera.left = -40;
sunlight.shadow.camera.right = 40;
sunlight.shadow.camera.top = 40;
sunlight.shadow.camera.bottom = -40;

scene.add(sunlight);

const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
scene.add(ambientLight);

// ==========================================
// 5. GROUND
// ==========================================

const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600),
    new THREE.MeshStandardMaterial({
        color: 0x367d35,
        roughness: 1
    })
);

ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.15;
ground.receiveShadow = true;

scene.add(ground);

// ==========================================
// 6. HIGHWAY
// ==========================================

const road = new THREE.Mesh(
    new THREE.BoxGeometry(12, 0.2, 550),
    new THREE.MeshStandardMaterial({
        color: 0x303238,
        roughness: 0.9
    })
);

road.receiveShadow = true;
scene.add(road);
const roadEdgeLines = [];

// ==========================================
// 7. ROAD MARKINGS
// ==========================================

const laneMarkMeshes = [];

const laneMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff
});

const laneMarkGeometry = new THREE.BoxGeometry(0.14, 0.03, 5);
const laneMarkTransform = new THREE.Object3D();
const laneMarkCount = 46;
for (const x of [-2, 2]) {
    const marks = new THREE.InstancedMesh(laneMarkGeometry, laneMaterial, laneMarkCount);
    for (let index = 0; index < laneMarkCount; index += 1) {
        laneMarkTransform.position.set(x, 0.13, -270 + index * 12);
        laneMarkTransform.updateMatrix();
        marks.setMatrixAt(index, laneMarkTransform.matrix);
    }
    marks.instanceMatrix.needsUpdate = true;
    scene.add(marks);
    laneMarkMeshes.push(marks);
}

// Road edge lines

for (const x of [-5.7, 5.7]) {

    const line = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.03, 550),
        laneMaterial
    );

    line.position.set(x, 0.13, 0);
    scene.add(line);
    roadEdgeLines.push(line);
}

// ==========================================
// 8. GLB LOADER
// ==========================================

const assetLoadingElement = document.getElementById('asset-loading');
const assetLoadingLabel = document.getElementById('asset-loading-label');
const assetLoadingProgress = document.getElementById('asset-loading-progress');
let assetLoadFailures = 0;
let assetLoadingHideTimer = null;
const loadingManager = new THREE.LoadingManager();
loadingManager.onStart = () => {
    if (assetLoadingHideTimer !== null) window.clearTimeout(assetLoadingHideTimer);
    assetLoadingProgress.value = 0;
    assetLoadingLabel.textContent = 'LOADING VEHICLES AND SCENERY';
    assetLoadingElement.hidden = false;
};
loadingManager.onProgress = (_url, loaded, total) => {
    assetLoadingProgress.value = total ? loaded / total * 100 : 0;
};
loadingManager.onError = () => {
    assetLoadFailures += 1;
};
loadingManager.onLoad = () => {
    sceneNeedsRender = true;
    assetLoadingProgress.value = 100;
    assetLoadingLabel.textContent = assetLoadFailures
        ? 'SOME ASSETS FAILED · USING FALLBACKS'
        : 'ASSETS READY';
    assetLoadingHideTimer = window.setTimeout(() => {
        assetLoadingElement.hidden = true;
        assetLoadingHideTimer = null;
    }, 900);
};
const loader = new GLTFLoader(loadingManager);
const carModelTemplates = {};
let activeWheelMeshes = [];
let activeBrakeMaterials = [];
let brakeLightsActive = false;

function prepareCarModel(model, targetLength = 4.4) {

    const paintCandidates = [];
    let hasPaintable = false;
    model.traverse((object) => {

        if (object.isMesh) {
            object.castShadow = true;
            object.receiveShadow = true;
            const names = `${object.name} ${Array.isArray(object.material) ? object.material.map((material) => material.name).join(' ') : object.material?.name || ''}`.toLowerCase();
            const excluded = /glass|window|wheel|tire|tyre|rubber|light|lamp|chrome|grill|interior|seat|mirror|trim|brake/.test(names);
            if (!excluded && /body|paint|car|vehicle|shell|exterior|chassis/.test(names)) {
                object.userData.paintable = true;
                hasPaintable = true;
            } else if (!excluded) {
                const bounds = new THREE.Box3().setFromObject(object);
                const size = bounds.getSize(new THREE.Vector3());
                paintCandidates.push({ object, volume: size.x * size.y * size.z });
            }
        }

    });
    if (!hasPaintable) {
        paintCandidates.sort((a, b) => b.volume - a.volume);
        paintCandidates.slice(0, 2).forEach(({ object }) => { object.userData.paintable = true; });
    }

    let box = new THREE.Box3().setFromObject(model);
    let size = box.getSize(new THREE.Vector3());

    // Put the longer dimension along the road

    if (size.x > size.z) {
        model.rotation.y = Math.PI / 2;
    }

    box.setFromObject(model);
    size = box.getSize(new THREE.Vector3());

    const scale = targetLength / Math.max(size.x, size.z);

    model.scale.setScalar(scale);

    box.setFromObject(model);

    const center = box.getCenter(new THREE.Vector3());

    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;

    return model;
}

function createProceduralVehicle(vehicle) {
    const root = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({
        color: 0xd52f25,
        metalness: 0.68,
        roughness: 0.24
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x171b20, roughness: 0.32, metalness: 0.45 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x72a8bc, roughness: 0.16, metalness: 0.18, transparent: true, opacity: 0.82 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.95 });
    const rimMaterial = new THREE.MeshStandardMaterial({ color: 0xb5bbc2, metalness: 0.85, roughness: 0.25 });
    const lamp = new THREE.MeshStandardMaterial({ color: 0xffe7b5, emissive: 0xffcf70, emissiveIntensity: 0.55 });
    const brakeLamp = new THREE.MeshStandardMaterial({ color: 0xe82322, emissive: 0x9b0a08, emissiveIntensity: 0.4 });
    const shell = (width, height, length, y, z, material = paint) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
        mesh.position.set(0, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (material === paint) mesh.userData.paintable = true;
        root.add(mesh);
        return mesh;
    };
    const width = vehicle.width;
    const length = vehicle.length;
    shell(width, vehicle.bodyHeight, length, vehicle.bodyY, 0);
    const cabinZ = vehicle.style === 'muscle' ? 0.35 : vehicle.style === 'hyper' ? -0.05 : 0.1;
    const cabin = shell(width * vehicle.cabinWidth, vehicle.cabinHeight, length * vehicle.cabinLength, vehicle.bodyY + vehicle.bodyHeight * 0.66, cabinZ, paint);
    cabin.scale.x = 1;
    const windscreen = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.38, 0.08), glass);
    windscreen.position.set(0, vehicle.bodyY + vehicle.bodyHeight * 0.66 + vehicle.cabinHeight * 0.42, -length * 0.2);
    windscreen.rotation.x = -0.34;
    root.add(windscreen);
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.32, 0.08), glass);
    rearGlass.position.set(0, vehicle.bodyY + vehicle.bodyHeight * 0.66 + vehicle.cabinHeight * 0.36, length * 0.24);
    rearGlass.rotation.x = 0.42;
    root.add(rearGlass);
    shell(width * 0.92, 0.12, 0.38, vehicle.bodyY - 0.2, -length * 0.47, dark);
    for (const side of [-1, 1]) {
        for (const z of [-length * 0.31, length * 0.32]) {
            const wheel = new THREE.Group();
            wheel.name = 'vehicle-wheel';
            const tire = new THREE.Mesh(new THREE.CylinderGeometry(vehicle.wheelRadius, vehicle.wheelRadius, 0.26, 18), rubber);
            tire.rotation.z = Math.PI / 2;
            wheel.add(tire);
            const rim = new THREE.Mesh(new THREE.CylinderGeometry(vehicle.wheelRadius * 0.58, vehicle.wheelRadius * 0.58, 0.275, 12), rimMaterial);
            rim.rotation.z = Math.PI / 2;
            wheel.add(rim);
            wheel.position.set(side * width * 0.49, vehicle.wheelRadius, z);
            root.add(wheel);
        }
        const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), lamp);
        headlamp.position.set(side * width * 0.32, vehicle.bodyY + 0.02, -length * 0.5);
        root.add(headlamp);
        const taillamp = new THREE.Mesh(
            new THREE.BoxGeometry(0.32, 0.12, 0.08),
            brakeLamp
        );
        taillamp.name = 'brake-light';
        taillamp.position.set(side * width * 0.32, vehicle.bodyY + 0.02, length * 0.5);
        root.add(taillamp);
    }
    if (vehicle.style === 'racing' || vehicle.style === 'hyper') {
        shell(width * 1.08, 0.08, 0.5, vehicle.bodyY - 0.21, -length * 0.52, paint);
        const wing = shell(width * 0.82, 0.1, 0.28, vehicle.bodyY + vehicle.bodyHeight + 0.45, length * 0.43, paint);
        wing.position.y += 0.1;
        for (const side of [-1, 1]) {
            shell(0.08, 0.46, 0.1, vehicle.bodyY + vehicle.bodyHeight + 0.2, length * 0.43, dark).position.x = side * width * 0.28;
        }
    }
    if (vehicle.style === 'muscle') {
        shell(width * 0.7, 0.08, 0.68, vehicle.bodyY + vehicle.bodyHeight * 0.55, -length * 0.24, dark);
    }
    if (vehicle.style === 'luxury') {
        const chrome = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.06, 0.07), rimMaterial);
        chrome.position.set(0, vehicle.bodyY - 0.03, -length * 0.51);
        root.add(chrome);
    }
    return root;
}

const PAINT_COLORS = [
    { name: 'Red', value: '#d52f25' },
    { name: 'Blue', value: '#2876d2' },
    { name: 'Black', value: '#17191d' },
    { name: 'White', value: '#f0f1ed' },
    { name: 'Yellow', value: '#f1bf2a' },
    { name: 'Green', value: '#26834b' },
    { name: 'Orange', value: '#ec712b' },
    { name: 'Purple', value: '#7b4cc2' },
    { name: 'Silver', value: '#9ba6b0' }
];

function normalizeVehicleId(id) {
    return ({ sedan: 'supercar', suv: 'racer' })[id] || id;
}

function applyPaintToModel(model, vehicleId = progress.selectedCar) {
    const color = progress.paint[vehicleId] || '#d52f25';
    const finish = progress.paintFinish[vehicleId] || 'glossy';
    const paintMaterials = [];
    model.traverse((object) => {
        if (!object.isMesh || !object.userData.paintable) return;
        object.material = Array.isArray(object.material)
            ? object.material.map((material) => material.clone())
            : object.material.clone();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
            paintMaterials.push(material);
            material.color.set(color);
            material.metalness = finish === 'matte' ? 0.08 : finish === 'metallic' ? 0.9 : finish === 'pearl' ? 0.78 : 0.62;
            material.roughness = finish === 'matte' ? 0.72 : finish === 'pearl' ? 0.18 : finish === 'metallic' ? 0.22 : 0.28;
        });
    });
    model.userData.paintMaterials = paintMaterials;
}

function disposePaintMaterials(model) {
    if (!model?.userData.paintMaterials) return;
    model.userData.paintMaterials.forEach((material) => material.dispose());
    delete model.userData.paintMaterials;
}

function createFallbackCar(color) {
    const fallback = new THREE.Group();
    const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.65, 4.1),
        new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.35 })
    );
    body.position.y = 0.72;
    body.userData.paintable = true;
    body.castShadow = true;
    fallback.add(body);
    const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.58, 1.8),
        new THREE.MeshStandardMaterial({ color: 0x92c7df, metalness: 0.25, roughness: 0.2 })
    );
    cabin.position.set(0, 1.28, -0.25);
    cabin.castShadow = true;
    fallback.add(cabin);
    for (const x of [-0.95, 0.95]) {
        for (const z of [-1.25, 1.25]) {
            const tire = new THREE.Mesh(
                new THREE.CylinderGeometry(0.38, 0.38, 0.22, 16),
                new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.95 })
            );
            tire.rotation.z = Math.PI / 2;
            tire.position.set(x, 0.42, z);
            tire.castShadow = true;
            fallback.add(tire);
        }
    }
    return fallback;
}

let progressSaveTimer = null;

function flushProgress() {
    if (progressSaveTimer !== null) {
        window.clearTimeout(progressSaveTimer);
        progressSaveTimer = null;
    }
    try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch (error) {
        console.error('Game progress could not be saved.', error);
    }
}

function persistProgress() {
    if (progressSaveTimer !== null) window.clearTimeout(progressSaveTimer);
    progressSaveTimer = window.setTimeout(flushProgress, 300);
}

window.addEventListener('pagehide', flushProgress);
document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushProgress();
});

function selectedVehicle() {
    return vehicleCatalog.find((vehicle) => vehicle.id === progress.selectedCar) || vehicleCatalog[0];
}

function applySelectedVehicle() {
    const oldModel = car.getObjectByName('active-vehicle-model');
    if (oldModel) {
        car.remove(oldModel);
        disposePaintMaterials(oldModel);
    }
    const template = carModelTemplates[progress.selectedCar] || carModelTemplates.sport;
    const model = template ? template.clone(true) : createFallbackCar(0xd52f25);
    model.name = 'active-vehicle-model';
    applyPaintToModel(model, progress.selectedCar);
    car.add(model);
    car.userData.activeModel = model;
    const brakeMaterialSet = new Set();
    const wheelMeshSet = new Set();
    activeWheelMeshes = [];
    model.traverse((object) => {
        if (/wheel|tire|tyre/i.test(object.name)) {
            object.userData.rotatingWheel = true;
            object.traverse((child) => {
                if (child.isMesh) wheelMeshSet.add(child);
            });
        }
        if (/brake-light/i.test(object.name)) {
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material) => {
                if (material.emissive) brakeMaterialSet.add(material);
            });
        }
    });
    activeWheelMeshes = [...wheelMeshSet];
    activeBrakeMaterials = [...brakeMaterialSet];
    brakeLightsActive = false;
    playerLoaded = true;
    sceneNeedsRender = true;
}

const paintSwatches = PAINT_COLORS;
let previewRenderer = null;
let previewScene = null;
let previewCamera = null;
let previewModel = null;
let previewRotation = -0.48;
let previewPointer = null;
let garageMessage = '';

function initializeGaragePreview() {
    const container = document.getElementById('garage-preview');
    if (previewRenderer) {
        if (!previewRenderer.domElement.width && container.clientWidth && container.clientHeight) {
            previewRenderer.setSize(container.clientWidth, container.clientHeight, false);
            previewCamera.aspect = container.clientWidth / container.clientHeight;
            previewCamera.updateProjectionMatrix();
        }
        return previewRenderer.domElement.width > 0;
    }
    if (!container.clientWidth || !container.clientHeight) return false;
    previewRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' });
    previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    previewRenderer.setSize(container.clientWidth, container.clientHeight, false);
    previewRenderer.outputColorSpace = THREE.SRGBColorSpace;
    previewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    previewRenderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(previewRenderer.domElement);
    previewScene = new THREE.Scene();
    previewScene.add(new THREE.HemisphereLight(0xffffff, 0x283342, 2.1));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(-4, 7, 5);
    previewScene.add(keyLight);
    previewCamera = new THREE.PerspectiveCamera(34, container.clientWidth / container.clientHeight, 0.1, 80);
    previewCamera.position.set(0, 2.15, 7.1);
    previewCamera.lookAt(0, 0.55, 0);
    container.addEventListener('pointerdown', (event) => {
        previewPointer = event.pointerId;
        container.setPointerCapture(event.pointerId);
    });
    container.addEventListener('pointermove', (event) => {
        if (previewPointer !== event.pointerId) return;
        previewRotation += event.movementX * 0.012;
        if (previewModel) previewModel.rotation.y = previewRotation;
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => {
        container.addEventListener(type, () => { previewPointer = null; });
    });
    return true;
}

function updateGaragePreview() {
    if (!initializeGaragePreview()) return;
    const vehicle = selectedVehicle();
    const template = carModelTemplates[vehicle.id] || carModelTemplates.sport;
    if (previewModel) {
        previewScene.remove(previewModel);
        disposePaintMaterials(previewModel);
    }
    previewModel = template ? template.clone(true) : createProceduralVehicle(vehicle);
    applyPaintToModel(previewModel, vehicle.id);
    previewModel.rotation.y = previewRotation;
    previewModel.scale.setScalar(1.5);
    previewScene.add(previewModel);
    const container = document.getElementById('garage-preview');
    previewRenderer.setSize(container.clientWidth, container.clientHeight, false);
    previewCamera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
    previewCamera.updateProjectionMatrix();
}

function renderGarage() {
    const vehiclesElement = document.getElementById('garage-vehicles');
    const upgradesElement = document.getElementById('garage-upgrades');
    if (!vehiclesElement || !upgradesElement) return;
    document.querySelectorAll('.garage-coins').forEach((element) => {
        element.textContent = `🪙 ${progress.coins}`;
    });
    const selected = selectedVehicle();
    const specs = document.getElementById('selected-vehicle-specs');
    specs.innerHTML = `<span>${selected.type}</span><span>TOP ${selected.maxSpeed} KM/H</span><span>0–100 ${(100 / selected.acceleration).toFixed(1)}s</span><span>GRIP ${Math.round(selected.handling * 100)}%</span>`;
    const finishSelect = document.getElementById('paint-finish-select');
    finishSelect.value = progress.paintFinish[selected.id] || 'glossy';
    document.getElementById('custom-paint-input').value = progress.paint[selected.id] || '#d52f25';
    document.getElementById('paint-swatches').innerHTML = paintSwatches.map((swatch) =>
        `<button class="paint-swatch" type="button" title="${swatch.name}" aria-label="${swatch.name} paint" aria-pressed="${(progress.paint[selected.id] || '#d52f25').toLowerCase() === swatch.value}" data-paint="${swatch.value}" style="background:${swatch.value}"></button>`
    ).join('');
    document.querySelectorAll('[data-paint]').forEach((button) => {
        button.addEventListener('click', () => setVehiclePaint(selected.id, button.dataset.paint));
    });
    document.getElementById('custom-paint-input').oninput = (event) => setVehiclePaint(selected.id, event.target.value);
    finishSelect.onchange = () => {
        progress.paintFinish[selected.id] = finishSelect.value;
        persistProgress();
        applySelectedVehicle();
        updateGaragePreview();
    };
    const messageElement = document.getElementById('garage-message');
    if (messageElement) messageElement.textContent = garageMessage;
    updateGaragePreview();
    vehiclesElement.innerHTML = vehicleCatalog.map((vehicle) => {
        const unlocked = progress.unlockedCars.includes(vehicle.id);
        const selected = progress.selectedCar === vehicle.id;
        const action = unlocked
            ? `<button class="garage-action" data-select-car="${vehicle.id}" ${selected ? 'disabled' : ''}>${selected ? 'SELECTED' : 'SELECT'}</button>`
            : `<button class="garage-action" data-buy-car="${vehicle.id}">BUY · 🪙 ${vehicle.cost.toLocaleString()}</button>`;
        return `<article class="vehicle-card ${selected ? 'is-selected' : ''}">
            <div class="vehicle-swatch vehicle-${vehicle.id}" aria-hidden="true"></div>
            <div class="vehicle-info"><span>${vehicle.type}</span><strong>${vehicle.name}</strong><small>TOP ${vehicle.maxSpeed} · 0–100 ${(100 / vehicle.acceleration).toFixed(1)}s · BRAKE ${vehicle.braking}</small><small>${unlocked ? 'OWNED' : `LOCKED · ${vehicle.cost.toLocaleString()} CREDITS`}</small></div>
            ${action}
        </article>`;
    }).join('');
    vehiclesElement.querySelectorAll('[data-buy-car]').forEach((button) => {
        button.addEventListener('click', () => {
            const vehicle = vehicleCatalog.find((item) => item.id === button.dataset.buyCar);
            if (!vehicle) return;
            if (progress.coins < vehicle.cost) {
                garageMessage = `Not enough credits. Earn ${(vehicle.cost - progress.coins).toLocaleString()} more to buy ${vehicle.name}.`;
                renderGarage();
                return;
            }
            progress.coins -= vehicle.cost;
            progress.unlockedCars.push(vehicle.id);
            progress.selectedCar = vehicle.id;
            garageMessage = `${vehicle.name} purchased and selected.`;
            persistProgress();
            applySelectedVehicle();
            renderGarage();
            updateHUD();
        });
    });
    vehiclesElement.querySelectorAll('[data-select-car]').forEach((button) => {
        button.addEventListener('click', () => {
            progress.selectedCar = button.dataset.selectCar;
            garageMessage = `${selectedVehicle().name} selected.`;
            persistProgress();
            applySelectedVehicle();
            renderGarage();
        });
    });
    const upgradeLabels = { engine: 'Engine', brakes: 'Brakes', handling: 'Handling', turbo: 'Nitro capacity' };
    upgradesElement.innerHTML = Object.entries(upgradeLabels).map(([key, label]) => {
        const level = progress.upgrades[key] || 0;
        const cost = 180 + level * 170;
        return `<div class="upgrade-row"><span><strong>${label}</strong><small>LEVEL ${level} / 5</small></span><button class="garage-action" data-upgrade="${key}" ${level >= 5 || progress.coins < cost ? 'disabled' : ''}>UPGRADE · 🪙 ${cost}</button></div>`;
    }).join('');
    upgradesElement.querySelectorAll('[data-upgrade]').forEach((button) => {
        button.addEventListener('click', () => {
            const key = button.dataset.upgrade;
            const level = progress.upgrades[key] || 0;
            const cost = 180 + level * 170;
            if (level >= 5 || progress.coins < cost) return;
            progress.coins -= cost;
            progress.upgrades[key] = level + 1;
            persistProgress();
            renderGarage();
            updateHUD();
        });
    });
}

function setVehiclePaint(vehicleId, color) {
    if (!/^#[\da-f]{6}$/i.test(color) || !progress.unlockedCars.includes(vehicleId)) return;
    progress.paint[vehicleId] = color;
    persistProgress();
    if (progress.selectedCar === vehicleId) applySelectedVehicle();
    renderGarage();
}

function renderMissions() {
    const list = document.getElementById('mission-list');
    if (!list) return;
    list.innerHTML = missionDefinitions.map((mission) => {
        const complete = progress.completedMissions.includes(mission.id);
        return `<article class="mission-row ${complete ? 'is-complete' : ''}"><span class="mission-check">${complete ? '✓' : '◇'}</span><div><strong>${mission.title}</strong><small>${mission.detail}</small></div><b>${complete ? 'COMPLETE' : `+${mission.reward} COINS`}</b></article>`;
    }).join('');
    const best = document.getElementById('menu-best-score');
    const lifetime = document.getElementById('lifetime-distance');
    if (best) best.textContent = Math.floor(progress.bestScore).toLocaleString();
    if (lifetime) lifetime.textContent = `${(progress.lifetimeDistance / 1000).toFixed(1)} km`;
    const achievementLine = document.getElementById('achievement-line');
    if (achievementLine) {
        const achievementLabels = {
            'first-drive': 'FIRST DRIVE',
            'road-warrior': 'ROAD WARRIOR',
            'overtake-ace': 'OVERTAKE ACE',
            afterburner: 'AFTERBURNER'
        };
        const earned = progress.achievements.map((id) => achievementLabels[id]).filter(Boolean);
        achievementLine.textContent = earned.length
            ? `ACHIEVEMENTS · ${earned.join(' · ')}`
            : 'ACHIEVEMENTS · COMPLETE RUNS TO UNLOCK BADGES';
    }
}

function renderAchievements() {
    const element = document.getElementById('achievement-list');
    if (!element) return;
    const badges = [
        { id: 'first-drive', title: 'First Drive', detail: 'Finish your first run.' },
        { id: 'road-warrior', title: 'Road Warrior', detail: 'Travel at least 1 km in a run.' },
        { id: 'overtake-ace', title: 'Overtake Ace', detail: 'Pass 10 traffic cars in one run.' },
        { id: 'afterburner', title: 'Afterburner', detail: 'Use nitro in a completed run.' }
    ];
    element.innerHTML = badges.map((badge) => {
        const earned = progress.achievements.includes(badge.id);
        return `<article class="mission-row ${earned ? 'is-complete' : ''}"><span class="mission-check">${earned ? '✓' : '◇'}</span><div><strong>${badge.title}</strong><small>${badge.detail}</small></div><b>${earned ? 'UNLOCKED' : 'LOCKED'}</b></article>`;
    }).join('');
}

function completeMission(mission) {
    if (progress.completedMissions.includes(mission.id)) return;
    const value = runStats[mission.metric] ?? distanceTravelled;
    if (value < mission.target) return;
    progress.completedMissions.push(mission.id);
    progress.coins += mission.reward;
    coins += mission.reward;
    persistProgress();
    renderMissions();
}

// ==========================================
// 9. PLAYER CAR
// ==========================================

const car = new THREE.Group();

car.position.set(0, 0, 5);
scene.add(car);
const headlights = [];
const headlightRig = new THREE.Group();
car.add(headlightRig);
for (const side of [-1, 1]) {
    const headlight = new THREE.SpotLight(0xddeeff, 0, 65, Math.PI / 7, 0.6, 1.2);
    headlight.position.set(side * 0.62, 0.7, -1.9);
    headlight.target.position.set(side * 0.9, 0.25, -28);
    headlight.castShadow = false;
    headlightRig.add(headlight, headlight.target);
    headlights.push(headlight);
}
const exhaustEffects = new THREE.Group();
for (const side of [-1, 1]) {
    const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 1.1, 8),
        new THREE.MeshBasicMaterial({ color: 0x38c9ff, transparent: true, opacity: 0.82 })
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side * 0.42, 0.48, 2.55);
    flame.visible = false;
    exhaustEffects.add(flame);
}
car.add(exhaustEffects);

let playerLoaded = false;

loader.load(
    playerCarUrl,

    (gltf) => {

        const playerModel = prepareCarModel(gltf.scene, 4.4);

        carModelTemplates.sport = playerModel;
        playerLoaded = true;
        applySelectedVehicle();

        console.log('Player car loaded successfully!');

    },

    undefined,

    (error) => {
        console.error('Player car loading failed; using a procedural fallback:', error);
        carModelTemplates.sport = createFallbackCar(0xd52f25);
        applySelectedVehicle();
        playerLoaded = true;

    }
);


// ==========================================
// 9.5 PROCEDURAL FLATBED TRUCK
// ==========================================

const truck = new THREE.Group();

function truckBox(width, height, length, color, x, y, z) {

    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, length),
        new THREE.MeshStandardMaterial({
            color,
            roughness: 0.7
        })
    );

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    truck.add(mesh);

    return mesh;
}

// Truck chassis
truckBox(3.2, 0.5, 11, 0x252525, 0, 1, 0);

// Front cabin
truckBox(3.1, 2.2, 2.8, 0xd62828, 0, 2.25, -4);

// Cabin roof
truckBox(3.1, 0.18, 2.8, 0xb51f1f, 0, 3.4, -4);

// Windshield
truckBox(2.65, 1.0, 0.08, 0x8ed8ef, 0, 2.65, -5.42);

// Front bumper
truckBox(3.3, 0.35, 0.3, 0xcccccc, 0, 1.35, -5.5);

// Flatbed platform
truckBox(3.15, 0.25, 7.2, 0x777777, 0, 1.55, 1.5);

// Platform side rails
truckBox(0.12, 0.45, 7.2, 0x333333, -1.55, 1.9, 1.5);
truckBox(0.12, 0.45, 7.2, 0x333333, 1.55, 1.9, 1.5);

// Rear lights
truckBox(0.3, 0.35, 0.12, 0xff0000, -1.2, 1.4, 5.55);
truckBox(0.3, 0.35, 0.12, 0xff0000, 1.2, 1.4, 5.55);

// Wheels
const truckWheels = [];

const wheelMaterial = new THREE.MeshStandardMaterial({
    color: 0x111111,
    roughness: 1
});

for (const x of [-1.55, 1.55]) {

    for (const z of [-4, -1, 3.8]) {

        const wheel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.65, 0.65, 0.35, 20),
            wheelMaterial
        );

        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.65, z);

        wheel.castShadow = true;

        truck.add(wheel);
        truckWheels.push(wheel);

    }
}

const truckMaterialDefaults = [];
const truckMaterials = new Set();
truck.traverse((object) => {
    if (!object.isMesh || !object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
        if (truckMaterials.has(material)) return;
        truckMaterials.add(material);
        truckMaterialDefaults.push({
            material,
            transparent: material.transparent,
            opacity: material.opacity,
            depthWrite: material.depthWrite
        });
    });
});

// Truck position
truck.position.set(0, 0, -35);

scene.add(truck);
truck.visible = false;

console.log('Procedural truck created!');

// ==========================================
// TRUCK SPAWN SYSTEM
// ==========================================

let nextTruckScore = 500;
const TRUCK_RAMPAGE_DURATION_SECONDS = 120;
const TRUCK_COOLDOWN_SECONDS = 35;
const TRUCK_SCORE_INTERVAL = 500;
const TRUCK_BOARDING_MIN_SPEED = 25;
const TRUCK_BOARDING_MIN_DISTANCE = 12;
const TRUCK_BOARDING_MAX_DISTANCE = 30;
const TRUCK_AUTO_BOARDING_DISTANCE = 20;
const TRUCK_BOARDING_X_TOLERANCE = 2.45;
const TRUCK_PLATFORM_Y = 1.82;
let truckState = 'hidden';
let truckSpeed = 80;
let truckJumpElapsed = 0;
let truckBoardingDelay = 0;
let truckExitProgress = 0;
let truckExitStartXOffset = 0;
let truckExitStartZOffset = 2.5;
let truckRampageTimeRemaining = 0;
let truckRampageScore = 0;
let truckLaunchElapsed = 0;
let truckFlightElapsed = 0;
let truckFlightVelocityY = 0;
let truckCooldownRemaining = 0;
let truckAshElapsed = 0;
let truckAshNextBurstAt = 0;
let truckFinishRemaining = 0;
let truckWarnedAt30Seconds = false;
let truckWarnedAt10Seconds = false;
let truckStatusTimeRemaining = 0;
let truckLandingFeedback = 0;
let truckImpactShake = 0;
let truckLaunchShake = 0;
let lastTruckCountdownDisplay = -1;
let lastTruckSpeedDisplay = -1;
const truckJumpStart = new THREE.Vector3();

const truckLaunchRamp = new THREE.Group();
const truckLaunchRampDeck = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.42, 9),
    new THREE.MeshStandardMaterial({ color: 0x50545a, roughness: 0.88 })
);
truckLaunchRampDeck.rotation.x = 0.2;
truckLaunchRampDeck.position.y = 0.34;
truckLaunchRamp.add(truckLaunchRampDeck);
for (const side of [-1, 1]) {
    const rampStripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.12, 8.4),
        new THREE.MeshBasicMaterial({ color: 0xffc261 })
    );
    rampStripe.position.set(side * 2.2, 0.58, 0);
    truckLaunchRamp.add(rampStripe);
}
truckLaunchRamp.visible = false;
scene.add(truckLaunchRamp);

const RAMPAGE_PARTICLE_COUNT = 24;
const rampageParticleCapacity = isMobilePerformanceMode() ? 10 : RAMPAGE_PARTICLE_COUNT;
const rampageParticleGeometry = new THREE.OctahedronGeometry(0.15, 0);
const rampageParticleMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false
});
const rampageImpactParticles = new THREE.InstancedMesh(
    rampageParticleGeometry,
    rampageParticleMaterial,
    rampageParticleCapacity
);
rampageImpactParticles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
rampageImpactParticles.frustumCulled = false;
rampageImpactParticles.visible = false;
scene.add(rampageImpactParticles);
const rampageParticlePool = Array.from({ length: rampageParticleCapacity }, (_, index) => ({
    index,
    active: false,
    life: 0,
    maxLife: 0,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    rotation: new THREE.Vector3(),
    scale: 0
}));
let activeRampageParticleCount = 0;
const rampageParticleTransform = new THREE.Object3D();
const rampageParticleColor = new THREE.Color();
for (const particle of rampageParticlePool) {
    rampageParticleTransform.scale.setScalar(0);
    rampageParticleTransform.updateMatrix();
    rampageImpactParticles.setMatrixAt(particle.index, rampageParticleTransform.matrix);
}

function createTruckParticleBatch(count, geometry, material, kind) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    const particles = Array.from({ length: count }, (_, index) => ({
        index,
        active: false,
        life: 0,
        maxLife: 0,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        rotation: new THREE.Vector3(),
        scale: 0
    }));
    for (const particle of particles) {
        rampageParticleTransform.scale.setScalar(0);
        rampageParticleTransform.updateMatrix();
        mesh.setMatrixAt(particle.index, rampageParticleTransform.matrix);
    }
    return { mesh, particles, kind, activeCount: 0 };
}

const truckAshParticleGeometry = rampageParticleGeometry;
const truckFireParticleGeometry = new THREE.TetrahedronGeometry(0.15, 0);
const truckSmokeParticleGeometry = new THREE.SphereGeometry(0.22, 6, 5);
const truckAshParticleMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: false
});
const truckFireParticleMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending
});
const truckSmokeParticleMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.4,
    depthWrite: false
});
const truckAshParticleCapacity = isMobilePerformanceMode() ? 32 : 96;
const truckFireParticleCapacity = isMobilePerformanceMode() ? 18 : 48;
const truckSmokeParticleCapacity = isMobilePerformanceMode() ? 10 : 28;
const truckAshParticles = createTruckParticleBatch(
    truckAshParticleCapacity,
    truckAshParticleGeometry,
    truckAshParticleMaterial,
    'ash'
);
const truckFireParticles = createTruckParticleBatch(
    truckFireParticleCapacity,
    truckFireParticleGeometry,
    truckFireParticleMaterial,
    'fire'
);
const truckSmokeParticles = createTruckParticleBatch(
    truckSmokeParticleCapacity,
    truckSmokeParticleGeometry,
    truckSmokeParticleMaterial,
    'smoke'
);
const truckAshEffectBatches = [truckAshParticles, truckFireParticles, truckSmokeParticles];
const truckAshParticleColors = [0x393a3d, 0x66686c, 0xb5a99a, 0xe4c88e];
const truckFireParticleColors = [0xff3b18, 0xff8a28, 0xffd166];
const truckSmokeParticleColors = [0x42474d, 0x656a70, 0x85878a];
const truckAshFlash = new THREE.PointLight(0xff7b32, 0, 34, 2);
truckAshFlash.castShadow = false;
scene.add(truckAshFlash);

const truckLandingEffectMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc261,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false
});
const truckLandingEffect = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 1.15, 32),
    truckLandingEffectMaterial
);
truckLandingEffect.rotation.x = -Math.PI / 2;
truckLandingEffect.visible = false;
scene.add(truckLandingEffect);

// ==========================================
// 10. REAL TREES
// ==========================================

const roadsideTrees = [];
const treeRenderBatches = [];
const treePlacementMatrix = new THREE.Matrix4();
const treeInstanceMatrix = new THREE.Matrix4();

function prepareTreeModel(model) {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    if (size.y > 0) model.scale.setScalar(8 / size.y);
    box.setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -box.min.y, -center.z);
    model.traverse((object) => {
        if (object.isMesh) {
            object.castShadow = false;
            object.receiveShadow = false;
        }
    });
    return model;
}

const treePlacements = [];
let treesCreated = false;

function createTrees() {
    if (treesCreated) return;
    for (let z = -250; z <= 250; z += 28) {
        const leftTree = Math.random() > 0.5
            ? pineTreeModel
            : oakTreeModel;
        const rightTree = Math.random() > 0.5
            ? pineTreeModel
            : oakTreeModel;
        treePlacements.push({ model: leftTree, x: -11 - Math.random() * 4, z });
        treePlacements.push({ model: rightTree, x: 11 + Math.random() * 4, z });
    }

    const placementsByModel = new Map();
    treePlacements.forEach((placement) => {
        if (!placementsByModel.has(placement.model)) placementsByModel.set(placement.model, []);
        placementsByModel.get(placement.model).push(placement);
    });

    placementsByModel.forEach((placements, model) => {
        model.updateMatrixWorld(true);
        model.traverse((object) => {
            if (!object.isMesh) return;
            const instances = new THREE.InstancedMesh(object.geometry, object.material, placements.length);
            const meshLocalMatrix = object.matrixWorld.clone();
            const instancePlacements = placements.map(({ x, z }) => ({ x, z }));
            for (let index = 0; index < placements.length; index += 1) {
                const placement = placements[index];
                treePlacementMatrix.makeTranslation(placement.x, 0, placement.z);
                treeInstanceMatrix.multiplyMatrices(treePlacementMatrix, meshLocalMatrix);
                instances.setMatrixAt(index, treeInstanceMatrix);
            }
            instances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            instances.instanceMatrix.needsUpdate = true;
            instances.computeBoundingSphere();
            instances.frustumCulled = true;
            instances.castShadow = false;
            instances.receiveShadow = false;
            scene.add(instances);
            treeRenderBatches.push({ instances, meshLocalMatrix, placements: instancePlacements });
        });
    });
    roadsideTrees.push(...treePlacements);
    treesCreated = true;
}

function updateTreeInstances(movement) {
    for (const batch of treeRenderBatches) {
        batch.instances.position.z += movement;
        let changed = false;
        for (let index = 0; index < batch.placements.length; index += 1) {
            const placement = batch.placements[index];
            if (placement.z + batch.instances.position.z <= 270) continue;
            placement.z -= 520;
            treePlacementMatrix.makeTranslation(placement.x, 0, placement.z);
            treeInstanceMatrix.multiplyMatrices(treePlacementMatrix, batch.meshLocalMatrix);
            batch.instances.setMatrixAt(index, treeInstanceMatrix);
            changed = true;
        }
        if (batch.instances.position.z >= 520) {
            batch.instances.position.z -= 520;
            for (let index = 0; index < batch.placements.length; index += 1) {
                const placement = batch.placements[index];
                placement.z += 520;
                treePlacementMatrix.makeTranslation(placement.x, 0, placement.z);
                treeInstanceMatrix.multiplyMatrices(treePlacementMatrix, batch.meshLocalMatrix);
                batch.instances.setMatrixAt(index, treeInstanceMatrix);
            }
            changed = true;
        }
        if (changed) batch.instances.instanceMatrix.needsUpdate = true;
    }
}

let pineTreeModel = null;
let oakTreeModel = null;

function checkTreesLoaded() {

    if (pineTreeModel && oakTreeModel && !treesCreated) {
        pineTreeModel = prepareTreeModel(pineTreeModel);
        oakTreeModel = prepareTreeModel(oakTreeModel);
        createTrees();
        console.log('Real trees loaded!');
    }
}

function createFallbackTree(type) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.55, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0x60442e, roughness: 1 })
    );
    trunk.position.y = 2;
    trunk.castShadow = true;
    tree.add(trunk);
    const crown = new THREE.Mesh(
        type === 'pine'
            ? new THREE.ConeGeometry(2.6, 7, 8)
            : new THREE.SphereGeometry(3.2, 10, 8),
        new THREE.MeshStandardMaterial({ color: type === 'pine' ? 0x245b39 : 0x3b7a42, roughness: 1 })
    );
    crown.position.y = type === 'pine' ? 6 : 6.2;
    crown.castShadow = true;
    tree.add(crown);
    return tree;
}

loader.load(
    pineTreeUrl,
    (gltf) => {
        pineTreeModel = gltf.scene;
        checkTreesLoaded();
    },
    undefined,
    (error) => {
        console.error('Pine tree model unavailable; using procedural trees:', error);
        pineTreeModel = createFallbackTree('pine');
        checkTreesLoaded();
    }
);

loader.load(
    oakTreeUrl,
    (gltf) => {
        oakTreeModel = gltf.scene;
        checkTreesLoaded();
    },
    undefined,
    (error) => {
        console.error('Oak tree model unavailable; using procedural trees:', error);
        oakTreeModel = createFallbackTree('oak');
        checkTreesLoaded();
    }
);

// ==========================================
// 11. GUARDRAILS
// ==========================================

const railMaterial = new THREE.MeshStandardMaterial({
    color: 0x999999,
    metalness: 0.8,
    roughness: 0.35
});

const railGeometry = new THREE.BoxGeometry(0.18, 0.18, 500);
for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeometry, railMaterial);
    rail.position.set(side * 6.5, 0.85, 0);
    rail.castShadow = false;

    scene.add(rail);
}

const railPostCount = 100;
const railPosts = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.15, 1.1, 0.15),
    railMaterial,
    railPostCount
);
const railPostTransform = new THREE.Object3D();
let railPostIndex = 0;
for (const side of [-1, 1]) {
    for (let z = -245; z <= 245; z += 10) {
        railPostTransform.position.set(side * 6.5, 0.45, z);
        railPostTransform.updateMatrix();
        railPosts.setMatrixAt(railPostIndex, railPostTransform.matrix);
        railPostIndex += 1;
    }
}
railPosts.instanceMatrix.needsUpdate = true;
railPosts.castShadow = false;
scene.add(railPosts);

// Recycled roadside props add scale and depth without growing the scene during a run.
const roadsideProps = [];
const lampPostMaterial = new THREE.MeshStandardMaterial({ color: 0x39424b, metalness: 0.6, roughness: 0.45 });
const lampGlowMaterial = new THREE.MeshStandardMaterial({ color: 0xffe4a4, emissive: 0xffc45c, emissiveIntensity: 1.2 });
const buildingMaterials = [0x8a8070, 0x7e8990, 0xa8957b, 0x707d75].map((color) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.95 })
);

function addRoadsideProps() {
    for (let z = -240; z <= 240; z += 60) {
        for (const side of [-1, 1]) {
            const lamp = new THREE.Group();
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 6.5, 8), lampPostMaterial);
            pole.position.y = 3.25;
            const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), lampPostMaterial);
            arm.position.set(-side * 0.7, 6.3, 0);
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), lampGlowMaterial);
            bulb.position.set(-side * 1.35, 6.1, 0);
            lamp.add(pole, arm, bulb);
            lamp.position.set(side * 8.4, 0, z);
            scene.add(lamp);
            roadsideProps.push(lamp);
        }
    }

    for (let z = -230; z <= 230; z += 110) {
        for (const side of [-1, 1]) {
            const building = new THREE.Group();
            const height = 8 + Math.random() * 10;
            const body = new THREE.Mesh(
                new THREE.BoxGeometry(8 + Math.random() * 5, height, 10 + Math.random() * 8),
                buildingMaterials[Math.floor(Math.random() * buildingMaterials.length)]
            );
            body.position.y = height / 2;
            body.castShadow = false;
            const roof = new THREE.Mesh(
                new THREE.ConeGeometry(6, 4, 4),
                new THREE.MeshStandardMaterial({ color: 0x51443c, roughness: 1 })
            );
            roof.position.y = height + 2;
            roof.rotation.y = Math.PI / 4;
            building.add(body, roof);
            building.position.set(side * (20 + Math.random() * 10), 0, z);
            scene.add(building);
            roadsideProps.push(building);
        }
    }

    for (const z of [-180, 180]) {
        const bridge = new THREE.Group();
        const pierMaterial = new THREE.MeshStandardMaterial({ color: 0x777c80, roughness: 0.85 });
        const beam = new THREE.Mesh(new THREE.BoxGeometry(15, 0.9, 1.2), pierMaterial);
        beam.position.y = 7;
        bridge.add(beam);
        for (const side of [-1, 1]) {
            const support = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7, 1.2), pierMaterial);
            support.position.set(side * 7.1, 3.5, 0);
            bridge.add(support);
        }
        const panel = new THREE.Mesh(
            new THREE.BoxGeometry(7, 1.8, 0.2),
            new THREE.MeshStandardMaterial({ color: 0x17604f, roughness: 0.75 })
        );
        panel.position.set(0, 5.7, -0.8);
        bridge.add(panel);
        bridge.position.z = z;
        scene.add(bridge);
        roadsideProps.push(bridge);
    }
}

addRoadsideProps();

// ==========================================
// 12. TRAFFIC CARS
// ==========================================

const trafficCars = [];
const trafficModels = [];

const trafficLanes = [-4, 0, 4];

let trafficReady = false;
let trafficPreparationStarted = false;

// IMPORTANT:
// Rotate traffic models 180 degrees to align
// their front with the player's forward direction.
// If the rear of a traffic car is still not visible,
// check the model's original orientation.

const TRAFFIC_YAW_OFFSET = Math.PI;

function prepareTrafficModel(source, targetLength = 4.2) {

    const model = source.clone(true);

    prepareCarModel(model, targetLength);
    const trafficModel = source.userData.mergeTrafficMeshes
        ? mergeTrafficMeshes(model)
        : model;
    trafficModel.rotation.y += TRAFFIC_YAW_OFFSET;
    trafficModel.traverse((object) => {
        if (object.isMesh) {
            object.castShadow = false;
            object.receiveShadow = false;
        }
    });

    return trafficModel;
}

function mergeTrafficMeshes(model) {
    model.updateMatrixWorld(true);
    const geometriesByMaterial = new Map();
    const unmergedMeshes = [];
    model.traverse((object) => {
        if (!object.isMesh) return;
        if (Array.isArray(object.material)) {
            unmergedMeshes.push(object);
            return;
        }
        let geometry = object.geometry.clone();
        geometry.applyMatrix4(object.matrixWorld);
        if (geometry.index) {
            const nonIndexedGeometry = geometry.toNonIndexed();
            geometry.dispose();
            geometry = nonIndexedGeometry;
        }
        geometry.clearGroups();
        Object.keys(geometry.attributes).forEach((name) => {
            if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
        });
        if (!geometry.attributes.normal) geometry.computeVertexNormals();
        if (!geometry.attributes.uv) {
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(
                new Float32Array(geometry.attributes.position.count * 2),
                2
            ));
        }
        const group = geometriesByMaterial.get(object.material) || [];
        group.push(geometry);
        geometriesByMaterial.set(object.material, group);
    });

    const mergedModel = new THREE.Group();
    geometriesByMaterial.forEach((geometries, material) => {
        const mergedGeometry = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'uv']) {
            const attributes = geometries.map((geometry) => geometry.getAttribute(name));
            const itemSize = attributes[0].itemSize;
            const values = new Float32Array(attributes.reduce((total, attribute) => total + attribute.array.length, 0));
            let offset = 0;
            attributes.forEach((attribute) => {
                values.set(attribute.array, offset);
                offset += attribute.array.length;
            });
            mergedGeometry.setAttribute(name, new THREE.Float32BufferAttribute(values, itemSize));
        }
        mergedGeometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(mergedGeometry, material);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mergedModel.add(mesh);
        geometries.forEach((geometry) => geometry.dispose());
    });
    unmergedMeshes.forEach((object) => {
        const geometry = object.geometry.clone();
        geometry.applyMatrix4(object.matrixWorld);
        const mesh = new THREE.Mesh(geometry, object.material);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mergedModel.add(mesh);
    });
    return mergedModel;
}

function createHeavyTrafficModel(type) {
    const group = new THREE.Group();
    const bodyMaterial = new THREE.MeshStandardMaterial({
        color: type === 'bus' ? 0xc3c9cb : type === 'truck' ? 0x3476a9 : 0xb98a43,
        roughness: 0.6,
        metalness: 0.18
    });
    const glass = new THREE.MeshStandardMaterial({ color: 0x638699, roughness: 0.22, metalness: 0.12 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.8 });
    const length = type === 'bus' ? 9 : type === 'truck' ? 8 : 6.2;
    const height = type === 'bus' ? 2.5 : type === 'truck' ? 1.8 : 1.45;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, height, length), bodyMaterial);
    body.position.y = 1.55;
    body.castShadow = true;
    group.add(body);
    const cab = new THREE.Mesh(
        new THREE.BoxGeometry(2.35, type === 'truck' ? 2 : 1.25, type === 'truck' ? 2.1 : 1.8),
        bodyMaterial
    );
    cab.position.set(0, type === 'truck' ? 2.35 : 1.8, -length * 0.34);
    cab.castShadow = true;
    group.add(cab);
    const windscreen = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 0.08), glass);
    windscreen.position.set(0, type === 'truck' ? 2.65 : 2.05, -length * 0.49);
    group.add(windscreen);
    const wheelPositions = type === 'truck' ? [-3.1, -1.3, 2.5] : [-length * 0.32, length * 0.32];
    for (const side of [-1, 1]) {
        for (const z of wheelPositions) {
            const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.32, 14), dark);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(side * 1.27, 0.56, z);
            group.add(wheel);
        }
    }
    return group;
}

function createTrafficCar(index) {

    const model = trafficModels[
        Math.floor(Math.random() * trafficModels.length)
    ].clone(true);

    const traffic = new THREE.Group();

    traffic.add(model);

    const lane = trafficLanes[index % trafficLanes.length];

    traffic.position.set(
        lane,
        0,
        -85 - index * 55
    );

    scene.add(traffic);

    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    trafficCars.push({
        group: traffic,
        halfWidth: Math.max(0.8, size.x * 0.5 - 0.15),
        halfLength: Math.max(1.8, size.z * 0.5 - 0.15),
        baseSpeed: 24 + Math.random() * 18,
        passed: false,
        nearMissAwarded: false,
        laneTimer: 8 + Math.random() * 10,
        targetLane: lane,
        isFlying: false,
        flightTime: 0,
        flightVelocity: new THREE.Vector3(),
        flightSpin: new THREE.Vector3()
    });
}

function createTraffic() {

    if (!trafficReady) return;

    for (let i = 0; i < 6; i++) {
        createTrafficCar(i);
    }

}

function checkTrafficReady() {
    if (trafficModels.length !== 2 || trafficReady || trafficPreparationStarted) return;
    trafficPreparationStarted = true;
    const preparationSteps = vehicleCatalog
        .filter((vehicle) => vehicle.id !== 'sport')
        .map((vehicle) => () => {
            const template = carModelTemplates[vehicle.id];
            if (template) trafficModels.push(prepareTrafficModel(template));
        });
    preparationSteps.push(
        () => trafficModels.push(prepareTrafficModel(createHeavyTrafficModel('van'), 6.2)),
        () => trafficModels.push(prepareTrafficModel(createHeavyTrafficModel('bus'), 9)),
        () => trafficModels.push(prepareTrafficModel(createHeavyTrafficModel('truck'), 8))
    );
    let preparationIndex = 0;
    const prepareNextTrafficModel = () => {
        preparationSteps[preparationIndex]();
        preparationIndex += 1;
        if (preparationIndex < preparationSteps.length) {
            window.setTimeout(prepareNextTrafficModel, 0);
            return;
        }
        trafficReady = true;
        createTraffic();
        console.log('Traffic cars ready!');
    };
    prepareNextTrafficModel();

}

loader.load(
    trafficSedanUrl,

    (gltf) => {

        carModelTemplates.sedan = prepareCarModel(gltf.scene.clone(true), 4.4);
        if (progress.selectedCar === 'sedan') applySelectedVehicle();
        trafficModels.push(
            prepareTrafficModel(gltf.scene)
        );

        console.log('Sedan loaded!');
        checkTrafficReady();

    },

    undefined,

    (error) => {
        console.error('Sedan loading failed; using a procedural fallback:', error);
        carModelTemplates.sedan = createFallbackCar(0x3479c5);
        if (progress.selectedCar === 'sedan') applySelectedVehicle();
        trafficModels.push(prepareTrafficModel(createFallbackCar(0x3479c5)));
        checkTrafficReady();
    }
);

loader.load(
    trafficSuvUrl,

    (gltf) => {

        carModelTemplates.suv = prepareCarModel(gltf.scene.clone(true), 4.4);
        if (progress.selectedCar === 'suv') applySelectedVehicle();
        trafficModels.push(
            prepareTrafficModel(gltf.scene)
        );

        console.log('SUV loaded!');
        checkTrafficReady();

    },

    undefined,

    (error) => {
        console.error('SUV loading failed; using a procedural fallback:', error);
        carModelTemplates.suv = createFallbackCar(0x426b46);
        if (progress.selectedCar === 'suv') applySelectedVehicle();
        trafficModels.push(prepareTrafficModel(createFallbackCar(0x426b46)));
        checkTrafficReady();
    }
);

// ==========================================
// 13. GAME VARIABLES
// ==========================================

let speed = 0;
let score = 0;
let coins = 0;

const keys = {};
const keyboardKeys = Object.create(null);
const pointerKeys = new Map();

function syncInputKey(key) {
    const pointers = pointerKeys.get(key);
    keys[key] = Boolean(keyboardKeys[key] || (pointers && pointers.size));
}

function setKeyboardKey(key, active) {
    keyboardKeys[key] = active;
    syncInputKey(key);
}

function setPointerKey(key, pointerId, active) {
    let pointers = pointerKeys.get(key);
    if (!pointers) {
        pointers = new Set();
        pointerKeys.set(key, pointers);
    }
    if (active) pointers.add(pointerId);
    else pointers.delete(pointerId);
    if (!pointers.size) pointerKeys.delete(key);
    syncInputKey(key);
}

function clearControlInputs() {
    Object.keys(keys).forEach((key) => { keys[key] = false; });
    Object.keys(keyboardKeys).forEach((key) => { keyboardKeys[key] = false; });
    pointerKeys.clear();
    wheelActive = false;
    steeringPointerId = null;
    wheelSteering = 0;
    tiltSteering = 0;
    steering = 0;
    nitroActive = false;
    if (brakeLightsActive) {
        activeBrakeMaterials.forEach((material) => { material.emissiveIntensity = 0.4; });
        brakeLightsActive = false;
    }
    if (exhaustVisualsActive) {
        document.body.classList.remove('turbo-visuals');
        exhaustVisualsActive = false;
    }
    document.querySelectorAll('.pressed').forEach((button) => button.classList.remove('pressed'));
    if (typeof holdNitro === 'function') holdNitro(false);
}

let gameOver = false;
let steering = 0;
let wheelSteering = 0;
let wheelActive = false;
let nitro = 100;
let nitroActive = false;
let distanceTravelled = 0;
let modeTimeRemaining = 60;
let currentMode = 'endless';
let frameCount = 0;
let fps = 0;
let frameTimeAverageMs = 0;
let frameUpdateTimeMs = 0;
let frameRenderTimeMs = 0;
let adaptivePixelScale = 1;
let lastPerformanceUpdate = 0;
let lastAdaptiveCheck = 0;
let slowFrameSeconds = 0;
let stableFrameSeconds = 0;
let lastHudUpdate = 0;
let lastAudioUpdate = 0;
let distanceRewardBucket = 0;
let highSpeedRewardTime = 0;
let truckEventId = 0;
let warnedTruckId = -1;
let audioWarningPlayedFor = -1;
let previewClock = 0;
let truckExitHintElement = null;
let lastTruckInteractMode = null;
let lastTruckModeLabel = null;
const truckWarningElement = document.getElementById('truck-warning');
const truckWarningArrowElement = document.getElementById('truck-warning-arrow');
const truckWarningDistanceElement = document.getElementById('truck-warning-distance');
const truckModeHudElement = document.getElementById('truck-mode-hud');
const truckModeLabelElement = document.getElementById('truck-mode-label');
const truckModeSpeedElement = document.getElementById('truck-mode-speed');
const truckModeCountdownElement = document.getElementById('truck-mode-countdown');
const truckRampageScoreElement = document.getElementById('truck-rampage-score');
const truckEventStatusElement = document.getElementById('truck-event-status');
let lastTruckWarningDistance = -1;

const performanceMonitor = import.meta.env.DEV
    ? document.createElement('output')
    : null;
if (performanceMonitor) {
    performanceMonitor.id = 'development-performance-monitor';
    Object.assign(performanceMonitor.style, {
        position: 'fixed',
        left: '8px',
        bottom: '8px',
        zIndex: '1200',
        padding: '7px 9px',
        border: '1px solid #ffffff40',
        borderRadius: '6px',
        background: '#071019dd',
        color: '#b9f4cf',
        font: '11px/1.45 monospace',
        whiteSpace: 'pre',
        pointerEvents: 'none'
    });
    document.body.appendChild(performanceMonitor);
}

function updatePerformanceMonitor(now) {
    if (performanceMonitor && now - lastPerformanceUpdate >= 500) {
        lastPerformanceUpdate = now;
        const heap = performance.memory?.usedJSHeapSize;
        let visibleTrafficCount = 0;
        for (const traffic of trafficCars) {
            if (traffic.group.visible) visibleTrafficCount += 1;
        }
        performanceMonitor.textContent = [
            `FPS ${fps} · ${frameTimeAverageMs.toFixed(1)} ms`,
            `Update ${frameUpdateTimeMs.toFixed(1)} · Render ${frameRenderTimeMs.toFixed(1)} ms`,
            `Traffic ${visibleTrafficCount} · Scenery ${roadsideTrees.length + roadsideProps.length}`,
            `Draw calls ${renderer.info.render.calls}`,
            `GPU objects ${renderer.info.memory.geometries} geo / ${renderer.info.memory.textures} tex`,
            heap ? `JS heap ${(heap / 1048576).toFixed(1)} MB` : 'JS heap unavailable'
        ].join('\n');
    }

    if (now - lastAdaptiveCheck < 2000) return;
    const elapsed = lastAdaptiveCheck ? Math.min((now - lastAdaptiveCheck) / 1000, 2) : 0;
    lastAdaptiveCheck = now;
    if (document.hidden || gameState !== 'playing' || gameOver) {
        slowFrameSeconds = 0;
        stableFrameSeconds = 0;
        return;
    }
    if (frameTimeAverageMs > 18) {
        slowFrameSeconds += elapsed;
        stableFrameSeconds = 0;
    } else if (frameTimeAverageMs < 15) {
        stableFrameSeconds += elapsed;
        slowFrameSeconds = 0;
    } else {
        slowFrameSeconds = 0;
        stableFrameSeconds = 0;
    }
    if (slowFrameSeconds >= 4 && adaptivePixelScale > 0.65) {
        adaptivePixelScale = Math.max(0.65, adaptivePixelScale - 0.1);
        slowFrameSeconds = 0;
        applyGraphicsSettings();
    } else if (stableFrameSeconds >= 10 && adaptivePixelScale < 1) {
        adaptivePixelScale = Math.min(1, adaptivePixelScale + 0.05);
        stableFrameSeconds = 0;
        applyGraphicsSettings();
    }
}

const PROGRESS_KEY = 'highway-rush-3d-progress';
const vehicleCatalog = [
    { id: 'sport', name: 'Apex RS', type: 'STARTER SPORTS', style: 'starter', source: playerCarUrl, cost: 0, maxSpeed: 220, acceleration: 55, braking: 125, handling: 1, width: 1.9, length: 4.2, bodyHeight: 0.64, bodyY: 0.68, cabinWidth: 0.72, cabinLength: 0.42, cabinHeight: 0.55, wheelRadius: 0.36, enginePitch: 1 },
    { id: 'supercar', name: 'Vortex R', type: 'SUPERCAR', style: 'supercar', cost: 5000, maxSpeed: 258, acceleration: 72, braking: 150, handling: 1.14, width: 2.06, length: 4.65, bodyHeight: 0.52, bodyY: 0.63, cabinWidth: 0.67, cabinLength: 0.42, cabinHeight: 0.46, wheelRadius: 0.38, enginePitch: 1.12 },
    { id: 'racer', name: 'Formula XR', type: 'MODERN RACING', style: 'racing', cost: 10000, maxSpeed: 270, acceleration: 78, braking: 168, handling: 1.22, width: 2.12, length: 4.8, bodyHeight: 0.44, bodyY: 0.57, cabinWidth: 0.52, cabinLength: 0.34, cabinHeight: 0.4, wheelRadius: 0.4, enginePitch: 1.28 },
    { id: 'muscle', name: 'Ironclad 68', type: 'MUSCLE', style: 'muscle', cost: 15000, maxSpeed: 238, acceleration: 76, braking: 138, handling: 0.94, width: 2.08, length: 4.95, bodyHeight: 0.76, bodyY: 0.76, cabinWidth: 0.7, cabinLength: 0.38, cabinHeight: 0.59, wheelRadius: 0.39, enginePitch: 0.78 },
    { id: 'luxury', name: 'Aurelia GT', type: 'LUXURY SPORTS', style: 'luxury', cost: 25000, maxSpeed: 250, acceleration: 65, braking: 158, handling: 1.12, width: 1.98, length: 4.9, bodyHeight: 0.62, bodyY: 0.72, cabinWidth: 0.73, cabinLength: 0.47, cabinHeight: 0.52, wheelRadius: 0.37, enginePitch: 0.92 },
    { id: 'hypercar', name: 'Tempest X', type: 'HYPERCAR', style: 'hyper', cost: 50000, maxSpeed: 305, acceleration: 88, braking: 182, handling: 1.26, width: 2.16, length: 4.85, bodyHeight: 0.48, bodyY: 0.6, cabinWidth: 0.62, cabinLength: 0.39, cabinHeight: 0.43, wheelRadius: 0.41, enginePitch: 1.4 }
];
vehicleCatalog.forEach((vehicle) => {
    if (vehicle.id !== 'sport') {
        carModelTemplates[vehicle.id] = createProceduralVehicle(vehicle);
        carModelTemplates[vehicle.id].userData.mergeTrafficMeshes = true;
    }
});

const defaultProgress = {
    coins: 250,
    bestScore: 0,
    lifetimeDistance: 0,
    selectedCar: 'sport',
    unlockedCars: ['sport'],
    upgrades: { engine: 0, brakes: 0, handling: 0, turbo: 0 },
    paint: { sport: '#d52f25' },
    paintFinish: { sport: 'glossy' },
    completedMissions: [],
    achievements: []
};

function loadProgress() {
    try {
        const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
        if (!saved || typeof saved !== 'object') return structuredClone(defaultProgress);
        const unlockedCars = Array.isArray(saved.unlockedCars)
            ? [...new Set(['sport', ...saved.unlockedCars.map(normalizeVehicleId).filter((id) => vehicleCatalog.some((vehicle) => vehicle.id === id))])]
            : ['sport'];
        const paint = { ...defaultProgress.paint };
        const paintFinish = { ...defaultProgress.paintFinish };
        vehicleCatalog.forEach((vehicle) => {
            const color = saved.paint?.[vehicle.id];
            if (typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) paint[vehicle.id] = color;
            const finish = saved.paintFinish?.[vehicle.id];
            if (['glossy', 'metallic', 'matte', 'pearl'].includes(finish)) paintFinish[vehicle.id] = finish;
        });
        const selectedCar = normalizeVehicleId(saved.selectedCar);
        return {
            ...defaultProgress,
            ...saved,
            coins: Number.isFinite(saved.coins) ? Math.max(0, saved.coins) : defaultProgress.coins,
            bestScore: Number.isFinite(saved.bestScore) ? Math.max(0, saved.bestScore) : 0,
            lifetimeDistance: Number.isFinite(saved.lifetimeDistance) ? Math.max(0, saved.lifetimeDistance) : 0,
            selectedCar: vehicleCatalog.some((vehicle) => vehicle.id === selectedCar) && unlockedCars.includes(selectedCar) ? selectedCar : 'sport',
            unlockedCars,
            upgrades: { ...defaultProgress.upgrades, ...(saved.upgrades || {}) },
            paint,
            paintFinish,
            completedMissions: Array.isArray(saved.completedMissions) ? saved.completedMissions : [],
            achievements: Array.isArray(saved.achievements) ? saved.achievements : []
        };
    } catch (error) {
        console.warn('Saved game progress could not be read; using defaults.', error);
        return structuredClone(defaultProgress);
    }
}

const progress = loadProgress();
applySelectedVehicle();
const modeDefinitions = {
    endless: { label: 'ENDLESS HIGHWAY' },
    traffic: { label: 'TRAFFIC RACING' },
    'time-trial': { label: 'TIME TRIAL' },
    survival: { label: 'SURVIVAL' },
    'free-drive': { label: 'FREE DRIVE' },
    mission: { label: 'MISSION RUN' }
};
const missionDefinitions = [
    { id: 'distance-5', title: 'Open Road', detail: 'Travel 5 km in a single run.', target: 5000, metric: 'distance', reward: 150 },
    { id: 'overtake-10', title: 'Clean Passes', detail: 'Overtake 10 traffic cars in a single run.', target: 10, metric: 'overtakes', reward: 120 },
    { id: 'nitro-3', title: 'Afterburner', detail: 'Use nitro 3 times in a single run.', target: 3, metric: 'boosts', reward: 100 },
    { id: 'truck-ride', title: 'Freight Rider', detail: 'Board and ride a flatbed truck.', target: 1, metric: 'truckRides', reward: 180 }
];
const runStats = { overtakes: 0, boosts: 0, truckRides: 0, rampageSmashes: 0, collisions: 0, survivalRewardBucket: 0 };
let audioContext = null;
let engineOscillator = null;
let engineGain = null;
let musicOscillator = null;
let musicGain = null;
let lastRampageImpactAudioTime = -Infinity;

function initializeAudio() {
    if (!window.AudioContext || audioContext) {
        if (audioContext) audioContext.resume().catch((error) => console.warn('Audio context could not resume:', error));
        return;
    }
    audioContext = new window.AudioContext();
    engineOscillator = audioContext.createOscillator();
    engineOscillator.type = 'sawtooth';
    engineGain = audioContext.createGain();
    const engineFilter = audioContext.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineOscillator.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(audioContext.destination);
    engineGain.gain.value = 0;
    engineOscillator.start();

    musicOscillator = audioContext.createOscillator();
    musicOscillator.type = 'triangle';
    musicGain = audioContext.createGain();
    musicOscillator.connect(musicGain);
    musicGain.connect(audioContext.destination);
    musicGain.gain.value = 0;
    musicOscillator.frequency.value = 110;
    musicOscillator.start();
    audioContext.resume().catch((error) => console.warn('Audio context could not resume:', error));
}

function updateAudio(force = false) {
    if (!audioContext) return;
    const wallClock = performance.now();
    if (!force && wallClock - lastAudioUpdate < 50) return;
    lastAudioUpdate = wallClock;
    const now = audioContext.currentTime;
    const truckEngine = truckState === 'rampage' || truckState === 'preparingLaunch';
    const soundLevel = settings.sound
        ? (0.018 + speed / 220 * 0.055 + (truckEngine ? 0.025 : 0))
        : 0;
    engineGain.gain.setTargetAtTime(
        gameState === 'playing' && !gameOver && !document.hidden ? soundLevel : 0,
        now,
        0.08
    );
    const engineFrequency = truckEngine
        ? 48 + speed * 0.58 + (truckState === 'preparingLaunch' ? 35 : 0)
        : 42 + speed * 0.9 + (nitroActive ? 28 : 0);
    engineOscillator.frequency.setTargetAtTime(engineFrequency * (selectedVehicle().enginePitch || 1), now, 0.08);
    musicGain.gain.setTargetAtTime(
        settings.music && gameState !== 'settings' && !document.hidden ? 0.012 : 0,
        now,
        0.3
    );
}

const SETTINGS_KEY = 'highway-rush-3d-settings';
const defaultSettings = {
    graphics: 'high',
    steering: 'wheel',
    tiltSensitivity: 1,
    cameraSensitivity: 1,
    steeringSensitivity: 1,
    sound: true,
    music: true,
    showFps: false
};

function loadSettings() {

    const saved = localStorage.getItem(SETTINGS_KEY);

    if (!saved) return { ...defaultSettings };

    try {

        const parsed = JSON.parse(saved);

        return {
            graphics: ['low', 'medium', 'high', 'ultra'].includes(parsed.graphics)
                ? parsed.graphics
                : defaultSettings.graphics,
            steering: ['wheel', 'buttons', 'tilt', 'two-button'].includes(parsed.steering)
                ? parsed.steering
                : defaultSettings.steering,
            tiltSensitivity: Number.isFinite(parsed.tiltSensitivity)
                ? THREE.MathUtils.clamp(parsed.tiltSensitivity, 0.5, 2)
                : defaultSettings.tiltSensitivity,
            cameraSensitivity: Number.isFinite(parsed.cameraSensitivity)
                ? THREE.MathUtils.clamp(parsed.cameraSensitivity, 0.6, 1.6)
                : defaultSettings.cameraSensitivity,
            steeringSensitivity: Number.isFinite(parsed.steeringSensitivity)
                ? THREE.MathUtils.clamp(parsed.steeringSensitivity, 0.6, 1.6)
                : defaultSettings.steeringSensitivity,
            sound: typeof parsed.sound === 'boolean'
                ? parsed.sound
                : defaultSettings.sound,
            music: typeof parsed.music === 'boolean'
                ? parsed.music
                : defaultSettings.music,
            showFps: typeof parsed.showFps === 'boolean'
                ? parsed.showFps
                : defaultSettings.showFps
        };

    } catch (error) {
        console.warn('Saved settings could not be read; using defaults.', error);
        return { ...defaultSettings };
    }

}

const settings = loadSettings();
let gameState = 'main-menu';
let settingsReturnState = 'main-menu';

// ==========================================
// 14. HUD
// ==========================================

function createHudElement(id, text, position) {

    let element = document.getElementById(id);
    const created = !element;

    if (!element) {

        element = document.createElement('div');
        element.id = id;

        Object.assign(element.style, {
            position: 'fixed',
            top: position,
            right: '20px',
            zIndex: '100',
            color: 'white',
            fontSize: '20px',
            fontWeight: 'bold',
            fontFamily: 'Arial',
            textShadow: '2px 2px 4px black',
            pointerEvents: 'none'
        });

        document.body.appendChild(element);

    }

    if (created) element.textContent = text;

    return element;
}

const speedElement = createHudElement(
    'speed', '0', '20px'
);

const scoreElement = createHudElement(
    'score', '0', '55px'
);

const gearElement = createHudElement(
    'gear', 'N', '90px'
);

const creditsHudElement = document.getElementById('credits');
const vehicleNameHudElement = document.getElementById('vehicle-name-tag');
const hudCarNameElement = document.getElementById('hud-car-name');
const distanceHudElement = document.getElementById('distance');
const nitroFillElement = document.getElementById('nitro-fill');
const modeHudElement = document.getElementById('mode-display');
const fpsHudElement = document.getElementById('fps-display');
const objectiveHudElement = document.getElementById('current-objective');

function updateHUD(force = true) {
    const now = performance.now();
    if (!force && now - lastHudUpdate < 80) return;
    lastHudUpdate = now;

    speedElement.textContent = Math.round(speed);

    scoreElement.textContent = String(Math.floor(score));

    gearElement.textContent = String(
        speed < 1
            ? 'N'
            : Math.min(6, Math.ceil(speed / 35))
    );

    const vehicleName = selectedVehicle().name.toUpperCase();
    if (creditsHudElement) creditsHudElement.textContent = progress.coins.toLocaleString();
    if (vehicleNameHudElement) vehicleNameHudElement.textContent = vehicleName;
    if (hudCarNameElement) hudCarNameElement.textContent = vehicleName;
    if (distanceHudElement) distanceHudElement.textContent = `${(distanceTravelled / 1000).toFixed(1)} km`;
    if (nitroFillElement) nitroFillElement.style.width = `${nitro}%`;
    if (modeHudElement) {
        modeHudElement.textContent = currentMode === 'time-trial'
            ? `TIME TRIAL · ${Math.max(0, Math.ceil(modeTimeRemaining))}s`
            : modeDefinitions[currentMode].label;
    }
    if (fpsHudElement) {
        fpsHudElement.textContent = `FPS ${fps || '--'}`;
        fpsHudElement.style.display = settings.showFps ? 'inline-flex' : 'none';
    }
    if (objectiveHudElement) {
        if (currentMode === 'endless') {
            objectiveHudElement.textContent = 'OBJECTIVE · DRIVE AS FAR AS YOU CAN';
        } else if (currentMode === 'traffic') {
            objectiveHudElement.textContent = `OBJECTIVE · OVERTAKES ${runStats.overtakes}`;
        } else if (currentMode === 'time-trial') {
            objectiveHudElement.textContent = 'OBJECTIVE · SCORE BEFORE TIME RUNS OUT';
        } else if (currentMode === 'survival') {
            objectiveHudElement.textContent = 'OBJECTIVE · AVOID ALL COLLISIONS';
        } else if (currentMode === 'free-drive') {
            objectiveHudElement.textContent = 'FREE DRIVE · EXPLORE AT YOUR OWN PACE';
        } else {
            let activeMission = null;
            for (const mission of missionDefinitions) {
                if (!progress.completedMissions.includes(mission.id)) {
                    activeMission = mission;
                    break;
                }
            }
            if (!activeMission) {
                objectiveHudElement.textContent = 'ALL MISSIONS COMPLETE · KEEP DRIVING';
            } else {
                const missionValue = runStats[activeMission.metric] ?? distanceTravelled;
                objectiveHudElement.textContent =
                    `MISSION · ${activeMission.title.toUpperCase()} · ${Math.min(missionValue, activeMission.target)} / ${activeMission.target}`;
            }
        }
    }
    document.body.classList.toggle('nitro-active', nitroActive);

}

// ==========================================
// 15. GAME CONTROLS UI
// ==========================================

const controlsStyle = document.createElement('style');

controlsStyle.textContent = `
#game-controls {
    position: fixed;
    bottom: 22px;
    left: 0;
    right: 0;
    z-index: 500;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    padding: 0 24px;
    pointer-events: none;
    user-select: none;
    touch-action: none;
}

#action-buttons {
    position: absolute;
    right: 24px;
    bottom: 112px;
    display: flex;
    gap: 10px;
    pointer-events: auto;
}

.game-action-button {
    min-width: 72px;
    min-height: 54px;
    padding: 8px 12px;
    border: 1px solid #ffffff75;
    border-radius: 12px;
    background: linear-gradient(145deg, #26384bed, #111a26f2);
    color: white;
    font: 800 11px/1.25 Inter, "Segoe UI", sans-serif;
    letter-spacing: .06em;
    touch-action: none;
}

.game-action-button.pressed,
.game-action-button.is-active {
    background: linear-gradient(145deg, #ff6842, #d9341e);
}

#truck-interact-button[hidden] {
    display: none;
}

#steering-wheel {
    width: 124px;
    height: 124px;
    border: 12px solid #262d36;
    border-radius: 50%;
    background:
        radial-gradient(circle, #1b222b 0 20%, transparent 21%),
        conic-gradient(from 0deg, #88929d 0deg 8deg, #343c47 8deg 172deg, #88929d 172deg 188deg, #343c47 188deg 352deg, #88929d 352deg);
    box-shadow: 0 8px 22px #000b, inset 0 0 0 3px #626c77, inset 0 0 0 8px #181d24;
    position: relative;
    pointer-events: auto;
    touch-action: none;
    cursor: grab;
}

#steering-wheel:active {
    cursor: grabbing;
}

#steering-wheel::before {
    content: "";
    position: absolute;
    width: 12px;
    height: 76px;
    background: linear-gradient(90deg, #8b96a2, #4e5965);
    left: 50%;
    top: 47%;
    transform: translate(-50%, 0);
    border-radius: 3px;
}

#steering-wheel::after {
    content: "";
    position: absolute;
    width: 76px;
    height: 12px;
    background: linear-gradient(0deg, #4e5965, #8b96a2);
    left: 50%;
    top: 47%;
    transform: translate(-50%, -50%);
    border-radius: 3px;
}

#direction-buttons {
    display: none;
    gap: 14px;
    pointer-events: auto;
}

.direction-button {
    width: 76px;
    height: 76px;
    border: 1px solid #ffffff88;
    border-radius: 18px;
    background: linear-gradient(145deg, #313a47ee, #121820f2);
    color: white;
    font-size: 32px;
    box-shadow: 0 6px 16px #0009, inset 0 1px #ffffff30;
    touch-action: none;
    user-select: none;
    cursor: pointer;
}

.direction-button.pressed {
    background: linear-gradient(145deg, #ff6842, #d9341e);
    transform: scale(.94);
}

#pedals {
    display: flex;
    gap: 14px;
    pointer-events: auto;
}

.pedal {
    width: 82px;
    height: 88px;
    border: 1px solid #ffffffa8;
    border-radius: 18px;
    color: white;
    font-size: 27px;
    font-weight: bold;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 5px;
    touch-action: none;
    user-select: none;
    box-shadow: 0 6px 16px #0009, inset 0 1px #ffffff40;
    cursor: pointer;
}

.pedal span {
    font-size: 11px;
    letter-spacing: .12em;
}

#gas-button {
    background: linear-gradient(145deg, #21a65f, #126a3c);
}

#brake-button {
    background: linear-gradient(145deg, #df4b4b, #922d36);
}

#race-button {
    background: linear-gradient(145deg, #21a65f, #126a3c);
}

#tilt-hint {
    display: none;
    position: fixed;
    left: 50%;
    top: 82px;
    bottom: auto;
    width: max-content;
    max-width: calc(100% - 24px);
    padding: 9px 14px;
    border: 1px solid #ffffff30;
    border-radius: 8px;
    background: #101722e8;
    color: #f4f6f8;
    font-size: 12px;
    text-align: center;
    transform: translateX(-50%);
    z-index: 2;
    pointer-events: none;
}

.pedal.pressed {
    transform: scale(.93);
    filter: brightness(1.3);
}

#game-over-screen {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: none;
    align-items: center;
    justify-content: center;
    background: #000c;
    color: white;
    font-family: Arial, sans-serif;
}

.game-over-card {
    text-align: center;
    background: #171b23;
    padding: 35px;
    border-radius: 18px;
    width: min(85%, 350px);
}

.game-over-card h1 {
    color: #ff3838;
    font-size: 38px;
}

#restart-button {
    border: none;
    padding: 14px 35px;
    border-radius: 8px;
    background: #16a34a;
    color: white;
    font-size: 18px;
    font-weight: bold;
    cursor: pointer;
}

#game-over-menu-button {
    margin-left: 8px;
    border: 1px solid #ffffff55;
    padding: 14px 22px;
    border-radius: 8px;
    background: transparent;
    color: white;
    font-size: 14px;
    font-weight: bold;
    cursor: pointer;
}

@media(max-width:600px) {
    #game-controls {
        padding: 0 12px;
        bottom: 15px;
    }

    #steering-wheel {
        width: 104px;
        height: 104px;
    }

    .direction-button {
        width: 68px;
        height: 68px;
    }

    .pedal {
        width: 74px;
        height: 78px;
    }

    #game-controls {
        padding: 0 16px;
        bottom: max(18px, env(safe-area-inset-bottom));
    }

    #tilt-hint {
        top: calc(66px + env(safe-area-inset-top));
        font-size: 11px;
    }

    #action-buttons {
        right: 12px;
        bottom: 105px;
        gap: 7px;
    }

    .game-action-button {
        min-width: 62px;
        min-height: 48px;
        padding: 6px 8px;
        font-size: 10px;
    }
}
`;

document.head.appendChild(controlsStyle);

const controlsContainer = document.createElement('div');

controlsContainer.id = 'game-controls';

controlsContainer.innerHTML = `
    <div id="tilt-hint" role="status" aria-live="polite"></div>
    <div id="steering-wheel" aria-label="Drag steering wheel"></div>
    <div id="action-buttons">
        <button class="game-action-button" id="nitro-button" type="button" aria-label="Use nitro">NITRO</button>
        <button class="game-action-button" id="truck-interact-button" type="button" aria-label="Jump onto truck" hidden>JUMP<br>TO TRUCK</button>
    </div>

    <div id="direction-buttons" aria-label="Steering buttons">
        <button class="direction-button" data-direction="left" aria-label="Steer left">◀</button>
        <button class="direction-button" data-direction="right" aria-label="Steer right">▶</button>
    </div>

    <div id="pedals">

        <button class="pedal" id="brake-button" data-key="s">
            ▼
            <span>BRAKE</span>
        </button>

        <button class="pedal" id="gas-button" data-key="w">
            ▲
            <span>RACE</span>
        </button>

        <button class="pedal" id="race-button" data-key="w">
            ▲
            <span>RACE</span>
        </button>

    </div>
`;

document.body.appendChild(controlsContainer);
truckExitHintElement = document.getElementById('truck-exit-hint');

// ==========================================
// 16. STEERING WHEEL INPUT
// ==========================================

const steeringWheel = document.getElementById('steering-wheel');
const directionButtons = document.getElementById('direction-buttons');

const graphicsSetting = document.getElementById('graphics-setting');
const steeringSetting = document.getElementById('steering-setting');
const soundSetting = document.getElementById('sound-setting');
const musicSetting = document.getElementById('music-setting');
const fpsSetting = document.getElementById('fps-setting');
const cameraSensitivityInput = document.getElementById('camera-sensitivity');
const steeringSensitivityInput = document.getElementById('steering-sensitivity');
const settingsStatus = document.getElementById('settings-status');
const controlModeDescription = document.getElementById('control-mode-description');
const tiltSettings = document.getElementById('tilt-settings');
const tiltSensitivityInput = document.getElementById('tilt-sensitivity');
const tiltSensitivityValue = document.getElementById('tilt-sensitivity-value');
const tiltHint = document.getElementById('tilt-hint');
const pedals = document.getElementById('pedals');
const gasButton = document.getElementById('gas-button');
const brakeButton = document.getElementById('brake-button');
const raceButton = document.getElementById('race-button');
let tiltSteering = 0;
let tiltEnabled = false;
let tiltUnavailable = false;
let tiltBaseline = null;
let latestTiltGamma = null;
let calibratingTilt = false;

function saveSettings() {

    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    settingsStatus.textContent = 'Settings saved on this device.';

}

function syncSettingsUI() {

    graphicsSetting.value = settings.graphics;
    steeringSetting.value = settings.steering;
    soundSetting.checked = settings.sound;
    musicSetting.checked = settings.music;
    fpsSetting.checked = settings.showFps;
    cameraSensitivityInput.value = String(settings.cameraSensitivity);
    steeringSensitivityInput.value = String(settings.steeringSensitivity);
    tiltSensitivityInput.value = String(settings.tiltSensitivity);
    tiltSensitivityValue.textContent = `${Math.round(settings.tiltSensitivity * 100)}%`;

}

function applyGraphicsSettings() {

    const graphics = {
        low: { pixelRatio: 0.85, shadows: false, shadowMapSize: 512 },
        medium: { pixelRatio: 1.1, shadows: true, shadowMapSize: 512 },
        high: { pixelRatio: 1.5, shadows: true, shadowMapSize: 1024 },
        ultra: { pixelRatio: 1.8, shadows: true, shadowMapSize: 1536 }
    }[settings.graphics];

    const mobilePerformanceMode = isMobilePerformanceMode();
    const pixelRatioLimit = mobilePerformanceMode ? MOBILE_PIXEL_RATIO_LIMIT : Infinity;
    renderer.setPixelRatio(Math.min(
        window.devicePixelRatio || 1,
        graphics.pixelRatio * adaptivePixelScale,
        pixelRatioLimit
    ));
    renderer.shadowMap.enabled = graphics.shadows && !mobilePerformanceMode;
    sunlight.castShadow = graphics.shadows && !mobilePerformanceMode;
    if (sunlight.shadow.mapSize.width !== graphics.shadowMapSize) {
        sunlight.shadow.map?.dispose();
        sunlight.shadow.map = null;
        sunlight.shadow.mapSize.set(graphics.shadowMapSize, graphics.shadowMapSize);
        sunlight.shadow.needsUpdate = true;
    }

}

function applyControlMode() {

    const portraitButtons = gameContainer.clientWidth <= 700 && viewportIsPortrait;
    steeringWheel.style.display = settings.steering === 'wheel' && !portraitButtons
        ? 'block'
        : 'none';
    directionButtons.style.display = settings.steering === 'buttons' || portraitButtons
        ? 'flex'
        : 'none';
    const twoButtonMode = settings.steering === 'two-button';
    const usesTilt = settings.steering === 'tilt' || twoButtonMode;
    pedals.style.display = 'flex';
    gasButton.style.display = twoButtonMode ? 'none' : 'flex';
    raceButton.style.display = twoButtonMode ? 'flex' : 'none';
    brakeButton.style.display = 'flex';
    tiltSettings.hidden = !usesTilt;

    const descriptions = {
        wheel: 'Drag the wheel to steer. Use the Race and Brake pedals; keyboard controls also work.',
        buttons: 'Hold the left or right arrow to steer. Use the Race and Brake pedals; keyboard controls also work.',
        tilt: 'Tilt to steer; drag steering is replaced by motion. Use Race and Brake pedals. Keyboard steering is the fallback.',
        'two-button': 'Race accelerates and Brake slows down. Tilt steers when available; use A/D or the arrow keys to steer without motion access.'
    };

    controlModeDescription.textContent = descriptions[settings.steering];
    if (portraitButtons && settings.steering !== 'buttons') {
        controlModeDescription.textContent = 'Portrait touch layout uses the left/right buttons. Accelerate and brake with the pedals.';
    }
    updateTiltHint();

}

function updateTiltHint() {

    const tiltMode = settings.steering === 'tilt' || settings.steering === 'two-button';
    const showHint = tiltMode && !tiltEnabled;

    tiltHint.textContent = tiltUnavailable || typeof DeviceOrientationEvent === 'undefined'
        ? 'Tilt unavailable — steer with A/D or the arrow keys.'
        : 'Tilt not enabled — steer with A/D or the arrow keys.';
    tiltHint.style.display = showHint ? 'block' : 'none';

}

function setGameState(nextState) {

    gameState = nextState;
    sceneNeedsRender = true;
    document.body.dataset.gameState = gameState;

    document.querySelectorAll('.menu-screen').forEach((screen) => {

        const screenId = {
            'main-menu': 'main-menu',
            paused: 'pause-menu',
            settings: 'settings-menu',
            garage: 'garage-menu',
            modes: 'modes-menu',
            missions: 'missions-menu',
            achievements: 'achievements-menu',
            about: 'about-menu'
        }[gameState];
        const visible = screen.id === screenId;

        screen.classList.toggle('is-visible', visible);
        screen.setAttribute('aria-hidden', String(!visible));

    });

    document.querySelector('.hud').classList.toggle(
        'is-hidden',
        gameState === 'main-menu' || gameState === 'settings' ||
        gameState === 'garage' || gameState === 'modes' ||
        gameState === 'missions' || gameState === 'achievements' || gameState === 'about'
    );
    updateAudio(true);

    if (gameState !== 'playing') {
        clearControlInputs();
    }

}

function openSettings() {

    settingsReturnState = gameState;
    settingsStatus.textContent = '';
    setGameState('settings');

}

function returnFromSettings() {

    setGameState(settingsReturnState);

}

async function requestTiltPermission() {

    tiltEnabled = false;
    tiltUnavailable = false;
    tiltSteering = 0;
    updateTiltHint();

    if (typeof DeviceOrientationEvent === 'undefined') {
        tiltUnavailable = true;
        settingsStatus.textContent = 'Device tilt is not available on this device.';
        updateTiltHint();
        return;
    }

    latestTiltGamma = null;

    if (typeof DeviceOrientationEvent.requestPermission === 'function') {

        try {

            const permission = await DeviceOrientationEvent.requestPermission();

            if (permission !== 'granted') {
                tiltEnabled = false;
                tiltUnavailable = true;
                settingsStatus.textContent = 'Motion access was not granted. Use keyboard steering instead.';
                updateTiltHint();
                return;
            }

        } catch (error) {
            tiltEnabled = false;
            tiltUnavailable = true;
            settingsStatus.textContent = 'Motion access could not be enabled on this device.';
            console.error('Tilt steering permission failed:', error);
            updateTiltHint();
            return;

        }

    }

    if (latestTiltGamma === null) {

        settingsStatus.textContent = 'Waiting for device motion…';

        await new Promise((resolve) => {

            let finished = false;

            function finish() {

                if (finished) return;

                finished = true;
                window.removeEventListener('deviceorientation', checkTiltAvailability);
                clearTimeout(timeout);
                resolve();

            }

            function checkTiltAvailability(event) {

                if (event.gamma !== null) {
                    latestTiltGamma = event.gamma;
                    finish();
                }

            }

            const timeout = window.setTimeout(finish, 1200);
            window.addEventListener('deviceorientation', checkTiltAvailability);

        });

    }

    if (latestTiltGamma === null) {
        tiltEnabled = false;
        tiltUnavailable = true;
        settingsStatus.textContent = 'No tilt sensor response. Use A/D or the arrow keys to steer.';
        updateTiltHint();
        return;
    }

    if (settings.steering !== 'tilt' && settings.steering !== 'two-button') {
        updateTiltHint();
        return;
    }

    tiltEnabled = true;
    tiltUnavailable = false;
    settingsStatus.textContent = 'Tilt steering is ready.';
    updateTiltHint();

}

window.addEventListener('deviceorientation', (event) => {

    if (event.gamma === null) return;

    latestTiltGamma = event.gamma;

    if (calibratingTilt) {
        tiltBaseline = event.gamma;
        calibratingTilt = false;
        tiltSteering = 0;
        settingsStatus.textContent = 'Tilt calibrated. Keep the device level to steer straight.';
        return;
    }

    if (!tiltEnabled) return;

    const baseline = tiltBaseline === null ? 0 : tiltBaseline;
    tiltSteering = THREE.MathUtils.clamp(
        ((event.gamma - baseline) / 25) * settings.tiltSensitivity,
        -1,
        1
    );

});

graphicsSetting.addEventListener('change', () => {

    settings.graphics = graphicsSetting.value;
    applyGraphicsSettings();
    saveSettings();

});

steeringSetting.addEventListener('change', () => {

    settings.steering = steeringSetting.value;
    applyControlMode();
    saveSettings();

    if (settings.steering === 'tilt' || settings.steering === 'two-button') {
        requestTiltPermission();
    } else {
        tiltEnabled = false;
        tiltBaseline = null;
        tiltSteering = 0;
        calibratingTilt = false;
        settingsStatus.textContent = '';
        updateTiltHint();
    }

});

tiltSensitivityInput.addEventListener('input', () => {

    settings.tiltSensitivity = Number(tiltSensitivityInput.value);
    tiltSensitivityValue.textContent = `${Math.round(settings.tiltSensitivity * 100)}%`;
    saveSettings();

});

cameraSensitivityInput.addEventListener('input', () => {
    settings.cameraSensitivity = Number(cameraSensitivityInput.value);
    saveSettings();
});

steeringSensitivityInput.addEventListener('input', () => {
    settings.steeringSensitivity = Number(steeringSensitivityInput.value);
    saveSettings();
});

document.getElementById('calibrate-tilt-button').addEventListener('click', async () => {

    if (!tiltEnabled) {
        await requestTiltPermission();
    }

    if (!tiltEnabled) return;

    if (latestTiltGamma === null) {
        calibratingTilt = true;
        settingsStatus.textContent = 'Hold your device in a comfortable neutral position to calibrate.';
        return;
    }

    tiltBaseline = latestTiltGamma;
    tiltSteering = 0;
    settingsStatus.textContent = 'Tilt calibrated. Keep the device level to steer straight.';

});

soundSetting.addEventListener('change', () => {

    settings.sound = soundSetting.checked;
    saveSettings();
    updateAudio(true);

});

musicSetting.addEventListener('change', () => {

    settings.music = musicSetting.checked;
    saveSettings();
    updateAudio(true);

});

fpsSetting.addEventListener('change', () => {
    settings.showFps = fpsSetting.checked;
    saveSettings();
    document.getElementById('fps-display').style.display = settings.showFps ? 'inline-flex' : 'none';

});

document.getElementById('fullscreen-button').addEventListener('click', async () => {
    try {
        if (document.fullscreenElement) {
            await document.exitFullscreen();
        } else {
            await document.documentElement.requestFullscreen();
        }
        settingsStatus.textContent = document.fullscreenElement ? 'Fullscreen enabled.' : 'Fullscreen closed.';
    } catch (error) {
        settingsStatus.textContent = 'Fullscreen is not available in this browser.';
        console.error('Fullscreen request failed:', error);
    }
});

document.getElementById('reset-progress-button').addEventListener('click', () => {
    if (!window.confirm('Reset coins, records, vehicles, upgrades, missions, and achievements?')) return;
    progress.coins = defaultProgress.coins;
    progress.bestScore = defaultProgress.bestScore;
    progress.lifetimeDistance = defaultProgress.lifetimeDistance;
    progress.selectedCar = defaultProgress.selectedCar;
    progress.unlockedCars = [...defaultProgress.unlockedCars];
    progress.upgrades = { ...defaultProgress.upgrades };
    progress.paint = { ...defaultProgress.paint };
    progress.paintFinish = { ...defaultProgress.paintFinish };
    progress.completedMissions = [];
    progress.achievements = [];
    persistProgress();
    applySelectedVehicle();
    renderGarage();
    renderMissions();
    updateHUD();
    settingsStatus.textContent = 'Game progress has been reset.';
});

let steeringPointerId = null;

steeringWheel.addEventListener('pointerdown', (event) => {

    if (gameOver || gameState !== 'playing') return;

    event.preventDefault();

    steeringPointerId = event.pointerId;
    wheelActive = true;

    steeringWheel.setPointerCapture(event.pointerId);

    updateWheelSteering(event);

});

function updateWheelSteering(event) {

    const rect = steeringWheel.getBoundingClientRect();

    const center = rect.left + rect.width / 2;

    wheelSteering = THREE.MathUtils.clamp(
        (event.clientX - center) / (rect.width / 2),
        -1,
        1
    );

}

steeringWheel.addEventListener('pointermove', (event) => {

    if (!wheelActive || event.pointerId !== steeringPointerId) {
        return;
    }

    updateWheelSteering(event);

});

function releaseSteeringWheel(event) {

    if (event.pointerId !== steeringPointerId) return;

    wheelActive = false;
    wheelSteering = 0;
    steeringPointerId = null;

}

steeringWheel.addEventListener('pointerup', releaseSteeringWheel);
steeringWheel.addEventListener('pointercancel', releaseSteeringWheel);
steeringWheel.addEventListener('lostpointercapture', releaseSteeringWheel);

document.querySelectorAll('.direction-button').forEach((button) => {

    const key = button.dataset.direction === 'left' ? 'a' : 'd';

    function press(event) {

        event.preventDefault();

        if (gameOver || gameState !== 'playing') return;

        setPointerKey(key, event.pointerId, true);
        button.classList.add('pressed');
        button.setPointerCapture(event.pointerId);

    }

    function release(event) {

        event.preventDefault();
        setPointerKey(key, event.pointerId, false);
        button.classList.remove('pressed');

    }

    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);

});

// ==========================================
// 17. GAS AND BRAKE BUTTONS
// ==========================================

document.querySelectorAll('.pedal').forEach((button) => {

    const key = button.dataset.key;

    function press(event) {

        event.preventDefault();

        if (gameOver || gameState !== 'playing') return;

        setPointerKey(key, event.pointerId, true);
        button.classList.add('pressed');

        button.setPointerCapture(event.pointerId);

    }

    function release(event) {

        event.preventDefault();

        setPointerKey(key, event.pointerId, false);
        button.classList.remove('pressed');

    }

    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);

});

const nitroButton = document.getElementById('nitro-button');
const truckInteractButton = document.getElementById('truck-interact-button');

function truckDebug(message, details = '') {
    if (import.meta.env.DEV) console.debug(`[truck] ${message}`, details);
}

function startTruckBoarding(source) {
    if (gameState !== 'playing' || gameOver || truckState !== 'available') return false;
    const truckDistance = car.position.z - truck.position.z;
    const lateralOffset = Math.abs(car.position.x - truck.position.x);
    if (speed < TRUCK_BOARDING_MIN_SPEED
        || truckDistance < TRUCK_BOARDING_MIN_DISTANCE
        || truckDistance > TRUCK_BOARDING_MAX_DISTANCE
        || lateralOffset > TRUCK_BOARDING_X_TOLERANCE) {
        return false;
    }

    truckJumpStart.copy(car.position);
    truckJumpElapsed = 0;
    truckBoardingDelay = 0;
    truckState = 'boarding';
    truckRampageScore = 0;
    truckRampageScoreElement.textContent = '0';
    truckInteractButton.hidden = true;
    truckDebug('Boarding triggered', {
        source,
        distance: Number(truckDistance.toFixed(1)),
        lateralOffset: Number(lateralOffset.toFixed(1)),
        speed: Math.round(speed)
    });
    truckDebug('Jump started', source);
    showTruckEventStatus('JUMPING TO TRUCK');
    return true;
}

function toggleTruckBoarding() {
    if (gameState !== 'playing' || gameOver) return;
    if (truckState === 'rampage') {
        beginTruckExit();
        return;
    }
    startTruckBoarding('player');
}

function showTruckEventStatus(message, duration = 2.5) {
    truckEventStatusElement.textContent = message;
    truckEventStatusElement.hidden = false;
    truckStatusTimeRemaining = duration;
}

function formatTruckCountdown(totalSeconds) {
    const secondsRemaining = Math.max(0, Math.ceil(totalSeconds));
    const minutes = Math.floor(secondsRemaining / 60);
    const seconds = secondsRemaining % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function beginTruckExit() {
    if (truckState !== 'rampage') return;
    truckState = 'playerDetaching';
    truckExitProgress = 0;
    truckExitStartXOffset = car.position.x - truck.position.x;
    truckExitStartZOffset = car.position.z - truck.position.z;
    truckRampageTimeRemaining = 0;
    speed = Math.max(speed, truckSpeed + 14);
    showTruckEventStatus('EXITING RAMPAGE');
}

function beginTruckLaunch() {
    if (truckState !== 'rampage') return;
    truckState = 'preparingLaunch';
    truckLaunchElapsed = 0;
    truckExitProgress = 0;
    truckExitStartXOffset = car.position.x - truck.position.x;
    truckExitStartZOffset = car.position.z - truck.position.z;
    truckLaunchRamp.position.set(truck.position.x, 0, truck.position.z - 10);
    truckLaunchRamp.visible = true;
    truckLaunchShake = 0.6;
    emitRampageImpact(truck.position.x, 0.8, truck.position.z - 5.5, 18);
    showTruckEventStatus('TRUCK LAUNCHING!', 3.5);
    playTruckLaunchSound();
}

function beginTruckAshDisintegration() {
    truckState = 'ashDisintegration';
    truckAshElapsed = 0;
    truckAshNextBurstAt = 1.3;
    truckFinishRemaining = 0;
    truckAshFlash.position.set(truck.position.x, truck.position.y + 1.8, truck.position.z);
    truckAshFlash.intensity = 18;
    truckLaunchShake = 0.9;
    truckImpactShake = Math.max(truckImpactShake, 1);
    for (const entry of truckMaterialDefaults) {
        entry.material.transparent = true;
        entry.material.depthWrite = false;
        entry.material.needsUpdate = true;
    }
    emitTruckAshBurst(truck.position.x, truck.position.y + 0.8, truck.position.z);
    playRampageImpactSound();
    truckDebug('Ash effect started', {
        position: {
            x: Number(truck.position.x.toFixed(1)),
            y: Number(truck.position.y.toFixed(1)),
            z: Number(truck.position.z.toFixed(1))
        }
    });
    showTruckEventStatus('TRUCK DISSOLVING', 4.5);
}

function restoreTruckMaterials() {
    for (const entry of truckMaterialDefaults) {
        entry.material.transparent = entry.transparent;
        entry.material.opacity = entry.opacity;
        entry.material.depthWrite = entry.depthWrite;
        entry.material.needsUpdate = true;
    }
}

function finishTruckEvent(statusMessage = null) {
    truck.visible = false;
    truck.scale.setScalar(1);
    truck.position.y = 0;
    truck.rotation.set(0, 0, 0);
    truckAshFlash.intensity = 0;
    restoreTruckMaterials();
    truckLaunchRamp.visible = false;
    truckLaunchElapsed = 0;
    truckFlightElapsed = 0;
    truckFlightVelocityY = 0;
    truckAshElapsed = 0;
    truckAshNextBurstAt = 0;
    truckFinishRemaining = 0;
    truckBoardingDelay = 0;
    truckState = 'cooldown';
    truckCooldownRemaining = TRUCK_COOLDOWN_SECONDS;
    nextTruckScore += TRUCK_SCORE_INTERVAL;
    truckDebug('Truck event completed', statusMessage || 'cooldown');
    if (statusMessage) showTruckEventStatus(statusMessage);
}

function holdNitro(active) {
    nitroActive = active && nitro > 0 && gameState === 'playing' && !gameOver;
    nitroButton.classList.toggle('pressed', nitroActive);
}

nitroButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    holdNitro(true);
    nitroButton.setPointerCapture(event.pointerId);
});
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => {
    nitroButton.addEventListener(type, () => holdNitro(false));
});
truckInteractButton.addEventListener('click', toggleTruckBoarding);

// ==========================================
// 18. KEYBOARD CONTROLS
// ==========================================

window.addEventListener('keydown', (event) => {

    if (event.code === 'Space') {
        if (gameState !== 'playing' || gameOver) return;
        event.preventDefault();
        holdNitro(true);
        return;

    }

    if (event.key.toLowerCase() === 'e') {
        if (!event.repeat && gameState === 'playing' && !gameOver) toggleTruckBoarding();
        return;
    }

    if (event.key === 'Escape') {

        if (gameState === 'playing' && !gameOver) {
            setGameState('paused');
        } else if (gameState === 'paused') {
            setGameState('playing');
        } else if (gameState === 'settings') {
            returnFromSettings();
        } else if (['garage', 'modes', 'missions', 'achievements', 'about'].includes(gameState)) {
            setGameState('main-menu');
        }

        return;

    }

    if (gameState !== 'playing' || gameOver) return;

    const key = event.key.toLowerCase();

    setKeyboardKey(key, true);

    if (
        ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']
        .includes(key)
    ) {
        event.preventDefault();
    }

});

window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') holdNitro(false);
    setKeyboardKey(event.key.toLowerCase(), false);

});

// ==========================================
// 19. GAME OVER UI
// ==========================================

const gameOverScreen = document.createElement('div');

gameOverScreen.id = 'game-over-screen';

gameOverScreen.innerHTML = `
    <div class="game-over-card">
        <h1>GAME OVER</h1>
        <p id="game-over-reason">Run complete.</p>
        <p>Score: <span id="final-score">0</span></p>
        <p>Distance: <span id="final-distance">0.0 km</span></p>
        <p>Coins: 🪙 <span id="final-coins">0</span></p>
        <p>Best: <span id="final-best">0</span></p>
        <button id="restart-button">RESTART</button>
        <button id="game-over-menu-button">MAIN MENU</button>
    </div>
`;

document.body.appendChild(gameOverScreen);

// ==========================================
// 20. COLLISION DETECTION
// ==========================================

const playerCollisionHalfWidth = 0.95;
const playerCollisionHalfLength = 2;

function checkCollision() {
    if (!playerLoaded) return false;
    for (const traffic of trafficCars) {
        const group = traffic.group;
        if (Math.abs(group.position.z - car.position.z) > playerCollisionHalfLength + traffic.halfLength) continue;
        if (Math.abs(group.position.x - car.position.x) <= playerCollisionHalfWidth + traffic.halfWidth) {
            return true;
        }
    }
    return false;
}

// ==========================================
// 21. GAME OVER
// ==========================================

function endGame(reason = 'Run complete.') {

    if (gameOver) return;

    gameOver = true;
    speed = 0;
    holdNitro(false);
    progress.bestScore = Math.max(progress.bestScore, Math.floor(score));
    progress.lifetimeDistance += distanceTravelled;
    missionDefinitions.forEach(completeMission);
    const achievements = [];
    if (score > 0) achievements.push('first-drive');
    if (distanceTravelled >= 1000) achievements.push('road-warrior');
    if (runStats.overtakes >= 10) achievements.push('overtake-ace');
    if (runStats.boosts > 0) achievements.push('afterburner');
    progress.achievements = [...new Set([...progress.achievements, ...achievements])];
    persistProgress();
    renderMissions();

    document.getElementById('final-score').textContent =
        Math.floor(score);

    document.getElementById('final-coins').textContent =
        coins;
    document.getElementById('final-distance').textContent =
        `${(distanceTravelled / 1000).toFixed(1)} km`;
    document.getElementById('final-best').textContent =
        Math.floor(progress.bestScore).toLocaleString();
    document.getElementById('game-over-reason').textContent = reason;

    gameOverScreen.style.display = 'flex';

}

// ==========================================
// 22. RESTART
// ==========================================

function restartGame() {

    gameOver = false;

    speed = 0;
    score = 0;
    coins = 0;
    distanceTravelled = 0;
    nitro = 100 + (progress.upgrades.turbo || 0) * 12;
    modeTimeRemaining = 60;
    truckState = 'hidden';
    truckSpeed = 80;
    truckJumpElapsed = 0;
    truckBoardingDelay = 0;
    truckExitProgress = 0;
    truckExitStartXOffset = 0;
    truckExitStartZOffset = 2.5;
    truckRampageTimeRemaining = 0;
    truckRampageScore = 0;
    truckLaunchElapsed = 0;
    truckFlightElapsed = 0;
    truckFlightVelocityY = 0;
    truckCooldownRemaining = 0;
    truckAshElapsed = 0;
    truckAshNextBurstAt = 0;
    truckFinishRemaining = 0;
    truckWarnedAt30Seconds = false;
    truckWarnedAt10Seconds = false;
    truckStatusTimeRemaining = 0;
    truckLandingFeedback = 0;
    truckImpactShake = 0;
    truckLaunchShake = 0;
    lastTruckCountdownDisplay = -1;
    lastTruckSpeedDisplay = -1;
    truck.visible = false;
    truck.position.set(0, 0, -35);
    truck.rotation.set(0, 0, 0);
    truck.scale.setScalar(1);
    truckAshFlash.intensity = 0;
    restoreTruckMaterials();
    truckLaunchRamp.visible = false;
    clearRampageParticles();
    clearTruckAshParticles();
    nextTruckScore = 250;
    distanceRewardBucket = 0;
    highSpeedRewardTime = 0;
    truckEventId = 0;
    warnedTruckId = -1;
    audioWarningPlayedFor = -1;
    nitroWasActive = false;
    runStats.overtakes = 0;
    runStats.boosts = 0;
    runStats.truckRides = 0;
    runStats.rampageSmashes = 0;
    runStats.collisions = 0;
    runStats.survivalRewardBucket = 0;

    car.position.set(0, 0, 5);
    car.rotation.set(0, 0, 0);

    trafficCars.forEach((traffic, index) => {

        traffic.group.position.set(
            trafficLanes[index % trafficLanes.length],
            0,
            -85 - index * 55
        );

        traffic.targetLane = trafficLanes[index % trafficLanes.length];
        traffic.baseSpeed = 24 + Math.random() * 18;
        traffic.laneTimer = 8 + Math.random() * 10;
        traffic.passed = false;
        traffic.nearMissAwarded = false;
        traffic.isFlying = false;
        traffic.flightTime = 0;
        traffic.flightVelocity.set(0, 0, 0);
        traffic.flightSpin.set(0, 0, 0);
        traffic.group.rotation.set(0, 0, 0);

    });

    clearControlInputs();

    steeringWheel.style.transform = 'rotate(0deg)';
    truckExitHintElement.hidden = true;
    truckModeHudElement.hidden = true;
    truckModeLabelElement.textContent = 'TRUCK RAMPAGE';
    truckRampageScoreElement.textContent = '0';
    lastTruckModeLabel = null;
    truckEventStatusElement.hidden = true;
    truckLandingEffect.visible = false;
    lastTruckInteractMode = null;

    gameOverScreen.style.display = 'none';
    applySelectedVehicle();

    updateHUD();

}

function startGame(mode = 'endless') {
    currentMode = modeDefinitions[mode] ? mode : 'endless';
    restartGame();
    initializeAudio();
    setGameState('playing');
    if (settings.steering === 'tilt' || settings.steering === 'two-button') requestTiltPermission();
}

document
    .getElementById('restart-button')
    .addEventListener('click', () => {
        startGame(currentMode);
    });

document.getElementById('game-over-menu-button').addEventListener('click', () => {
    gameOverScreen.style.display = 'none';
    setGameState('main-menu');
});

document.getElementById('play-button').addEventListener('click', () => {
    startGame('endless');
});

document.getElementById('open-settings-button').addEventListener('click', openSettings);
document.getElementById('open-modes-button').addEventListener('click', () => setGameState('modes'));
document.getElementById('open-garage-button').addEventListener('click', () => {
    setGameState('garage');
    renderGarage();
});
document.getElementById('open-shop-button').addEventListener('click', () => {
    garageMessage = 'Unlock performance builds with credits earned on the highway.';
    setGameState('garage');
    renderGarage();
});
document.getElementById('open-customize-button').addEventListener('click', () => {
    setGameState('garage');
    renderGarage();
    document.getElementById('paint-title').scrollIntoView({ block: 'nearest' });
});
document.getElementById('open-missions-button').addEventListener('click', () => {
    renderMissions();
    setGameState('missions');
});
document.getElementById('open-achievements-button').addEventListener('click', () => {
    renderAchievements();
    setGameState('achievements');
});
document.getElementById('about-button').addEventListener('click', () => setGameState('about'));
document.querySelectorAll('.mode-choice').forEach((button) => {
    button.addEventListener('click', () => startGame(button.dataset.mode));
});
document.querySelectorAll('.back-to-menu').forEach((button) => {
    button.addEventListener('click', () => setGameState('main-menu'));
});
document.getElementById('pause-button').addEventListener('click', () => {
    if (!gameOver) setGameState('paused');
});
document.getElementById('resume-button').addEventListener('click', () => {
    setGameState('playing');
});
document.getElementById('pause-restart-button').addEventListener('click', () => {
    startGame(currentMode);
});
document.getElementById('pause-settings-button').addEventListener('click', openSettings);
document.getElementById('main-menu-button').addEventListener('click', () => {
    if (!gameOver && distanceTravelled > 0) {
        progress.bestScore = Math.max(progress.bestScore, Math.floor(score));
        progress.lifetimeDistance += distanceTravelled;
        persistProgress();
        renderMissions();
    }
    setGameState('main-menu');
});
document.getElementById('save-settings-button').addEventListener('click', saveSettings);
document.getElementById('settings-back-button').addEventListener('click', returnFromSettings);

// ==========================================
// 23. TRAFFIC MOVEMENT AND COINS
// ==========================================

function recycleFlyingTraffic(traffic) {
    const group = traffic.group;
    const lane = trafficLanes[Math.floor(Math.random() * trafficLanes.length)];
    group.position.set(lane, 0, -170 - Math.random() * 130);
    group.rotation.set(0, 0, 0);
    traffic.targetLane = lane;
    traffic.baseSpeed = 24 + Math.random() * Math.min(38, 8 + score / 120);
    traffic.laneTimer = 8 + Math.random() * 10;
    traffic.passed = false;
    traffic.nearMissAwarded = false;
    traffic.isFlying = false;
    traffic.flightTime = 0;
    traffic.flightVelocity.set(0, 0, 0);
    traffic.flightSpin.set(0, 0, 0);
}

function updateTraffic(delta) {

    if (!trafficReady) return;

    for (const traffic of trafficCars) {
        if (traffic.isFlying) {
            const group = traffic.group;
            traffic.flightTime += delta;
            traffic.flightVelocity.y -= 18 * delta;
            group.position.addScaledVector(traffic.flightVelocity, delta);
            group.rotation.x += traffic.flightSpin.x * delta;
            group.rotation.y += traffic.flightSpin.y * delta;
            group.rotation.z += traffic.flightSpin.z * delta;
            if (group.position.y <= 0 && traffic.flightTime > 0.3) {
                emitRampageImpact(group.position.x, 0.3, group.position.z, 6);
                recycleFlyingTraffic(traffic);
            } else if (traffic.flightTime > 3 || group.position.z < -360 || group.position.z > 60) {
                recycleFlyingTraffic(traffic);
            }
            continue;
        }

        // Player world speed minus traffic world speed.
        // Slower traffic is overtaken by the player.

        const playerWorldSpeed = speed * 0.15;
        const trafficWorldSpeed = traffic.baseSpeed * 0.15;

        const relativeSpeed =
            playerWorldSpeed - trafficWorldSpeed;

        traffic.group.position.z += relativeSpeed * delta;
        traffic.group.position.x = THREE.MathUtils.damp(traffic.group.position.x, traffic.targetLane, 0.8, delta);
        traffic.laneTimer -= delta;
        if (traffic.laneTimer <= 0 && traffic.group.position.z < -35) {
            let currentLane = trafficLanes[0];
            for (let laneIndex = 1; laneIndex < trafficLanes.length; laneIndex += 1) {
                const lane = trafficLanes[laneIndex];
                if (Math.abs(lane - traffic.group.position.x) < Math.abs(currentLane - traffic.group.position.x)) {
                    currentLane = lane;
                }
            }
            const currentLaneIndex = trafficLanes.indexOf(currentLane);
            const targetLane = trafficLanes[
                (currentLaneIndex + 1 + Math.floor(Math.random() * (trafficLanes.length - 1)))
                    % trafficLanes.length
            ];
            let blocked = false;
            for (const other of trafficCars) {
                if (other !== traffic
                    && Math.abs(other.group.position.z - traffic.group.position.z) < 14
                    && Math.abs(other.group.position.x - targetLane) < 1) {
                    blocked = true;
                    break;
                }
            }
            if (!blocked) traffic.targetLane = targetLane;
            traffic.laneTimer = 8 + Math.random() * 10;
        }
        const longitudinalGap = Math.abs(traffic.group.position.z - car.position.z);
        const lateralGap = Math.abs(traffic.group.position.x - car.position.x);
        if (!traffic.nearMissAwarded && longitudinalGap < 3.5 && lateralGap >= 2.15 && lateralGap < 5 && speed >= 60) {
            traffic.nearMissAwarded = true;
            progress.coins += 25;
            coins += 25;
            score += 50;
            persistProgress();
        }

        // Player has safely passed this traffic car

        if (
            !traffic.passed &&
            traffic.group.position.z > car.position.z + 4
        ) {

            traffic.passed = true;

            coins += 10;
            runStats.overtakes += 1;
            progress.coins += 10;
            persistProgress();
            completeMission(missionDefinitions[1]);

        }

        // Recycle passed cars ahead of the player

        if (traffic.group.position.z > 25) {

            traffic.group.position.z =
                -170 - Math.random() * 130;

            traffic.group.position.x =
                trafficLanes[
                    Math.floor(Math.random() * trafficLanes.length)
                ];
            traffic.targetLane = traffic.group.position.x;

            traffic.baseSpeed = 24 + Math.random() * Math.min(38, 8 + score / 120);
            traffic.laneTimer = 8 + Math.random() * 10;
            traffic.passed = false;
            traffic.nearMissAwarded = false;

        }

        // Recycle cars that have moved far ahead
        // while the player is stationary.

        if (traffic.group.position.z < -330) {

            traffic.group.position.z =
                -170 - Math.random() * 130;
            traffic.group.position.x = traffic.targetLane;
            traffic.passed = false;
            traffic.nearMissAwarded = false;

        }

    }

}

function updateEnvironment() {
    const phase = (distanceTravelled % 30000) / 30000 * Math.PI * 2;
    const daylight = (Math.sin(phase) + 1) / 2;
    const nightAmount = 1 - THREE.MathUtils.smoothstep(daylight, 0.05, 0.48);
    const sunsetAmount = (1 - Math.min(1, Math.abs(daylight - 0.5) * 2)) * (1 - nightAmount);
    environmentColors.current.copy(environmentColors.day)
        .lerp(environmentColors.night, nightAmount)
        .lerp(environmentColors.sunset, sunsetAmount * 0.48);
    scene.background.copy(environmentColors.current);
    scene.fog.color.copy(environmentColors.current);
    sunlight.intensity = 0.25 + daylight * 2.25;
    ambientLight.intensity = 0.35 + daylight * 0.85;
    for (const headlight of headlights) {
        headlight.intensity = nightAmount * 18;
    }
}

let exhaustVisualsActive = false;
let exhaustFlickerElapsed = 0;

function updateExhaustEffects(delta) {
    const boosted = nitroActive && speed > 35;
    exhaustFlickerElapsed += delta;
    if (boosted !== exhaustVisualsActive || (boosted && exhaustFlickerElapsed >= 0.08)) {
        exhaustEffects.children.forEach((flame) => {
            flame.visible = boosted;
            if (boosted) flame.scale.setScalar(0.8 + Math.random() * 0.45);
        });
        if (boosted) {
            exhaustFlickerElapsed %= 0.08;
        }
    }
    const braking = Boolean(keys.s || keys.arrowdown);
    if (braking !== brakeLightsActive) {
        for (const material of activeBrakeMaterials) {
            material.emissiveIntensity = braking ? 2 : 0.4;
        }
        brakeLightsActive = braking;
    }
    for (const wheel of activeWheelMeshes) {
        wheel.rotation.x += speed * delta * 0.0048;
    }
    if (boosted !== exhaustVisualsActive) {
        document.body.classList.toggle('turbo-visuals', boosted);
        exhaustVisualsActive = boosted;
    }
    const hideTruckExitHint = truckState !== 'rampage';
    if (truckExitHintElement && truckExitHintElement.hidden !== hideTruckExitHint) {
        truckExitHintElement.hidden = hideTruckExitHint;
    }
}

function playTruckWarningTone() {
    if (!settings.sound || !audioContext || audioWarningPlayedFor === truckEventId) return;
    audioWarningPlayedFor = truckEventId;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(740, audioContext.currentTime);
    oscillator.frequency.setValueAtTime(520, audioContext.currentTime + 0.14);
    gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, audioContext.currentTime + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.35);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.addEventListener('ended', () => {
        oscillator.disconnect();
        gain.disconnect();
    }, { once: true });
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.36);
}

function playArcadeTone(startFrequency, endFrequency, duration, volume, type = 'sawtooth') {
    if (!settings.sound || !audioContext) return;
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.addEventListener('ended', () => {
        oscillator.disconnect();
        gain.disconnect();
    }, { once: true });
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
}

function playRampageImpactSound() {
    if (!audioContext || audioContext.currentTime - lastRampageImpactAudioTime < 0.18) return;
    lastRampageImpactAudioTime = audioContext.currentTime;
    playArcadeTone(150, 38, 0.34, 0.12, 'triangle');
}

function playTruckLaunchSound() {
    playArcadeTone(75, 330, 1.1, 0.1, 'sawtooth');
}

function emitRampageImpact(x, y, z, particleCount = 12) {
    let emitted = 0;
    for (const particle of rampageParticlePool) {
        if (particle.active || emitted >= particleCount) continue;
        particle.active = true;
        activeRampageParticleCount += 1;
        rampageImpactParticles.visible = true;
        particle.position.set(x, y, z);
        particle.velocity.set(
            (Math.random() - 0.5) * 12,
            4 + Math.random() * 9,
            (Math.random() - 0.5) * 12
        );
        particle.rotation.set(
            Math.random() * Math.PI,
            Math.random() * Math.PI,
            Math.random() * Math.PI
        );
        particle.life = 0.38 + Math.random() * 0.42;
        particle.maxLife = particle.life;
        particle.scale = 0.55 + Math.random() * 1.2;
        rampageParticleColor.setHex(emitted < 7
            ? (emitted % 2 ? 0xffc261 : 0xff5529)
            : 0x827465);
        rampageImpactParticles.setColorAt(particle.index, rampageParticleColor);
        emitted += 1;
    }
    if (emitted > 0 && rampageImpactParticles.instanceColor) {
        rampageImpactParticles.instanceColor.needsUpdate = true;
    }
}

function updateRampageParticles(delta) {
    if (activeRampageParticleCount === 0) return;
    let changed = false;
    for (const particle of rampageParticlePool) {
        if (!particle.active) continue;
        particle.life -= delta;
        if (particle.life <= 0) {
            particle.active = false;
            activeRampageParticleCount -= 1;
            rampageParticleTransform.position.set(0, 0, 0);
            rampageParticleTransform.scale.setScalar(0);
        } else {
            particle.velocity.y -= 18 * delta;
            particle.position.addScaledVector(particle.velocity, delta);
            particle.rotation.x += delta * 9;
            particle.rotation.y += delta * 7;
            const fade = particle.life / particle.maxLife;
            rampageParticleTransform.position.copy(particle.position);
            rampageParticleTransform.rotation.set(
                particle.rotation.x,
                particle.rotation.y,
                particle.rotation.z
            );
            rampageParticleTransform.scale.setScalar(particle.scale * fade);
        }
        rampageParticleTransform.updateMatrix();
        rampageImpactParticles.setMatrixAt(particle.index, rampageParticleTransform.matrix);
        changed = true;
    }
    if (changed) rampageImpactParticles.instanceMatrix.needsUpdate = true;
    if (activeRampageParticleCount === 0) rampageImpactParticles.visible = false;
}

function clearRampageParticles() {
    activeRampageParticleCount = 0;
    rampageImpactParticles.visible = false;
    for (const particle of rampageParticlePool) {
        particle.active = false;
        rampageParticleTransform.position.set(0, 0, 0);
        rampageParticleTransform.scale.setScalar(0);
        rampageParticleTransform.updateMatrix();
        rampageImpactParticles.setMatrixAt(particle.index, rampageParticleTransform.matrix);
    }
    rampageImpactParticles.instanceMatrix.needsUpdate = true;
}

function emitTruckAshBurst(x, y, z) {
    for (const batch of truckAshEffectBatches) {
        let emitted = false;
        for (const particle of batch.particles) {
            if (particle.active) continue;
            particle.active = true;
            batch.activeCount += 1;
            batch.mesh.visible = true;
            particle.position.set(
                x + (Math.random() - 0.5) * 4.2,
                y + Math.random() * 3.5,
                z + (Math.random() - 0.5) * 10
            );
            particle.velocity.set(
                (Math.random() - 0.5) * (batch.kind === 'smoke' ? 3 : 10),
                batch.kind === 'smoke' ? 2 + Math.random() * 3 : 3 + Math.random() * 12,
                (Math.random() - 0.5) * (batch.kind === 'smoke' ? 3 : 10)
            );
            particle.rotation.set(
                Math.random() * Math.PI,
                Math.random() * Math.PI,
                Math.random() * Math.PI
            );
            particle.life = batch.kind === 'fire'
                ? 1.2 + Math.random() * 1.1
                : batch.kind === 'smoke'
                    ? 3.3 + Math.random() * 1.5
                    : 2.5 + Math.random() * 1.4;
            particle.maxLife = particle.life;
            particle.scale = batch.kind === 'smoke'
                ? 0.8 + Math.random() * 1.2
                : 0.45 + Math.random() * 1.1;
            const colors = batch.kind === 'ash'
                ? truckAshParticleColors
                : batch.kind === 'fire' ? truckFireParticleColors : truckSmokeParticleColors;
            rampageParticleColor.setHex(colors[Math.floor(Math.random() * colors.length)]);
            batch.mesh.setColorAt(particle.index, rampageParticleColor);
            emitted = true;
        }
        if (emitted && batch.mesh.instanceColor) {
            batch.mesh.instanceColor.needsUpdate = true;
        }
    }
}

function updateTruckAshParticles(delta) {
    for (const batch of truckAshEffectBatches) {
        if (batch.activeCount === 0) continue;
        let changed = false;
        for (const particle of batch.particles) {
            if (!particle.active) continue;
            particle.life -= delta;
            if (particle.life <= 0) {
                particle.active = false;
                batch.activeCount -= 1;
                rampageParticleTransform.position.set(0, 0, 0);
                rampageParticleTransform.scale.setScalar(0);
            } else {
                if (batch.kind === 'smoke') {
                    particle.velocity.y += 0.65 * delta;
                    particle.velocity.multiplyScalar(Math.max(0, 1 - delta * 0.12));
                } else {
                    particle.velocity.y -= (batch.kind === 'fire' ? 4 : 2.8) * delta;
                }
                particle.position.addScaledVector(particle.velocity, delta);
                particle.rotation.x += delta * (batch.kind === 'fire' ? 5 : 2.5);
                particle.rotation.y += delta * 3;
                const fade = Math.max(0, particle.life / particle.maxLife);
                const growth = batch.kind === 'smoke' ? 1.2 - fade * 0.2 : 1;
                rampageParticleTransform.position.copy(particle.position);
                rampageParticleTransform.rotation.set(
                    particle.rotation.x,
                    particle.rotation.y,
                    particle.rotation.z
                );
                rampageParticleTransform.scale.setScalar(particle.scale * fade * growth);
            }
            rampageParticleTransform.updateMatrix();
            batch.mesh.setMatrixAt(particle.index, rampageParticleTransform.matrix);
            changed = true;
        }
        if (changed) batch.mesh.instanceMatrix.needsUpdate = true;
        if (batch.activeCount === 0) batch.mesh.visible = false;
    }
}

function clearTruckAshParticles() {
    for (const batch of truckAshEffectBatches) {
        batch.activeCount = 0;
        batch.mesh.visible = false;
        for (const particle of batch.particles) {
            particle.active = false;
            rampageParticleTransform.position.set(0, 0, 0);
            rampageParticleTransform.scale.setScalar(0);
            rampageParticleTransform.updateMatrix();
            batch.mesh.setMatrixAt(particle.index, rampageParticleTransform.matrix);
        }
        batch.mesh.instanceMatrix.needsUpdate = true;
    }
}

function launchTrafficVehicle(traffic) {
    if (traffic.isFlying) return;
    const group = traffic.group;
    const side = Math.sign(group.position.x - truck.position.x) || (Math.random() < 0.5 ? -1 : 1);
    traffic.isFlying = true;
    traffic.flightTime = 0;
    traffic.flightVelocity.set(
        side * (5 + Math.random() * 6),
        14 + Math.random() * 4,
        -6 - Math.random() * 7
    );
    traffic.flightSpin.set(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 7,
        side * (4 + Math.random() * 7)
    );
    group.position.y = 0.7;
    group.rotation.set(0, 0, 0);
    traffic.passed = true;
    truckRampageScore += 250;
    score += 250;
    coins += 25;
    progress.coins += 25;
    runStats.rampageSmashes += 1;
    truckRampageScoreElement.textContent = truckRampageScore.toLocaleString();
    persistProgress();
    truckImpactShake = 1;
    emitRampageImpact(group.position.x, 1.25, group.position.z);
    playRampageImpactSound();
}

function checkTruckRampageCollisions() {
    if (truckState !== 'rampage' || !trafficReady) return;
    const truckFrontZ = truck.position.z - 5.5;
    for (const traffic of trafficCars) {
        if (traffic.isFlying) continue;
        const group = traffic.group;
        if (Math.abs(group.position.z - truckFrontZ) > traffic.halfLength + 2.8) continue;
        if (Math.abs(group.position.x - truck.position.x) > traffic.halfWidth + 1.9) continue;
        launchTrafficVehicle(traffic);
    }
}

function updateTruckWarning(delta) {
    const warning = truckWarningElement;
    const arrow = truckWarningArrowElement;
    truckWarningUpdateElapsed += delta;
    if (!warning.hidden && truckWarningUpdateElapsed < 0.08) return;
    truckWarningUpdateElapsed = 0;
    if (gameState !== 'playing' || (truckState !== 'approaching' && truckState !== 'available')) {
        warning.hidden = true;
        return;
    }
    const deltaZ = truck.position.z - car.position.z;
    const distance = Math.abs(deltaZ);
    if (distance > 260 || truck.position.z > car.position.z + 10) {
        warning.hidden = true;
        return;
    }
    warning.hidden = false;
    const displayedDistance = Math.max(0, Math.round(distance));
    if (displayedDistance !== lastTruckWarningDistance) {
        truckWarningDistanceElement.textContent = `${displayedDistance} m`;
        lastTruckWarningDistance = displayedDistance;
    }
    truckWarningProjection.set(truck.position.x, 2, truck.position.z).project(camera);
    const width = window.visualViewport?.width || window.innerWidth;
    const height = window.visualViewport?.height || window.innerHeight;
    const screenX = (truckWarningProjection.x + 1) * 0.5 * width;
    const screenY = (1 - truckWarningProjection.y) * 0.5 * height;
    const outside = truckWarningProjection.x < -1 || truckWarningProjection.x > 1 ||
        truckWarningProjection.y < -1 || truckWarningProjection.y > 1;
    if (outside) {
        if (!warning.classList.contains('is-edge')) warning.classList.add('is-edge');
        const left = `${THREE.MathUtils.clamp(screenX, 16, width - 16)}px`;
        const top = `${THREE.MathUtils.clamp(screenY, 130, height - 190)}px`;
        if (warning.style.left !== left) warning.style.left = left;
        if (warning.style.top !== top) warning.style.top = top;
        if (warning.style.transform !== 'translateX(-50%)') warning.style.transform = 'translateX(-50%)';
    } else {
        if (warning.classList.contains('is-edge')) warning.classList.remove('is-edge');
        if (warning.style.left) warning.style.left = '';
        if (warning.style.top) warning.style.top = '';
        if (warning.style.transform) warning.style.transform = '';
    }
    const directionX = screenX - width / 2;
    const directionY = screenY - height / 2;
    const directionAngle = Math.atan2(directionX, -directionY) * 180 / Math.PI;
    arrow.style.transform = `rotate(${directionAngle}deg)`;
    arrow.textContent = '↑';
    if (warnedTruckId !== truckEventId) {
        warnedTruckId = truckEventId;
        playTruckWarningTone();
    }
}

function updateTruckHud(delta) {
    const rampageActive = truckState === 'rampage' || truckState === 'preparingLaunch';
    if (truckModeHudElement.hidden === rampageActive) {
        truckModeHudElement.hidden = !rampageActive;
    }
    if (rampageActive) {
        const modeLabel = truckState === 'preparingLaunch' ? 'LAUNCH SEQUENCE' : 'TRUCK RAMPAGE';
        if (lastTruckModeLabel !== modeLabel) {
            truckModeLabelElement.textContent = modeLabel;
            lastTruckModeLabel = modeLabel;
        }
        if (truckState === 'rampage') {
            truckRampageTimeRemaining = Math.max(0, truckRampageTimeRemaining - delta);
        }
        const secondsRemaining = Math.ceil(truckRampageTimeRemaining);
        if (secondsRemaining <= 30 && !truckWarnedAt30Seconds) {
            truckWarnedAt30Seconds = true;
            showTruckEventStatus('30 SECONDS OF TRUCK RAMPAGE REMAIN');
        }
        if (secondsRemaining <= 10 && !truckWarnedAt10Seconds) {
            truckWarnedAt10Seconds = true;
            showTruckEventStatus('10 SECONDS REMAIN');
        }
        if (secondsRemaining !== lastTruckCountdownDisplay) {
            truckModeCountdownElement.textContent = formatTruckCountdown(secondsRemaining);
            lastTruckCountdownDisplay = secondsRemaining;
        }
        const displayedSpeed = Math.round(truckSpeed);
        if (displayedSpeed !== lastTruckSpeedDisplay) {
            truckModeSpeedElement.textContent = String(displayedSpeed);
            lastTruckSpeedDisplay = displayedSpeed;
        }
        if (truckState === 'rampage' && truckRampageTimeRemaining <= 0) beginTruckLaunch();
    } else if (lastTruckModeLabel !== null) {
        lastTruckModeLabel = null;
    }
    if (truckState === 'cooldown') {
        truckCooldownRemaining = Math.max(0, truckCooldownRemaining - delta);
        if (truckCooldownRemaining <= 0) truckState = 'hidden';
    }
    if (truckStatusTimeRemaining > 0) {
        truckStatusTimeRemaining = Math.max(0, truckStatusTimeRemaining - delta);
        if (truckStatusTimeRemaining === 0) truckEventStatusElement.hidden = true;
    }
}

// ==========================================
// 24. ANIMATION
// ==========================================

const truckWarningProjection = new THREE.Vector3();
let truckWarningUpdateElapsed = 0;
let previousTime = performance.now();
let nitroWasActive = false;
let environmentUpdateElapsed = 0;
let animationLoopStarted = false;
let animationFrameId = null;
let lastSteeringWheelAngle = null;
let lastCameraFov = camera.fov;

function scheduleAnimationFrame() {
    if (animationLoopStarted && animationFrameId === null) {
        animationFrameId = requestAnimationFrame(animate);
    }
}

function animate() {

    animationFrameId = null;
    if (!animationLoopStarted) return;
    scheduleAnimationFrame();

    const currentTime = performance.now();
    const frameTimeMs = Math.min(50, Math.max(0, currentTime - previousTime));
    const delta = Math.min(frameTimeMs / 1000, 0.05);
    previousTime = currentTime;
    frameCount += 1;
    frameTimeAverageMs = frameTimeAverageMs
        ? frameTimeAverageMs * 0.9 + frameTimeMs * 0.1
        : frameTimeMs;
    fps = Math.round(1000 / Math.max(frameTimeAverageMs, 1));
    if (document.hidden) {
        frameUpdateTimeMs = 0;
        frameRenderTimeMs = 0;
        updatePerformanceMonitor(currentTime);
        return;
    }

    const frameUpdateStart = performance.now();
    if (gameState === 'playing' && !gameOver) {

        const vehicle = selectedVehicle();
        const engineLevel = progress.upgrades.engine || 0;
        const brakeLevel = progress.upgrades.brakes || 0;
        const handlingLevel = progress.upgrades.handling || 0;
        const truckDriving = truckState === 'rampage';
        const truckPreparingLaunch = truckState === 'preparingLaunch';
        const truckControlsActive = truckDriving || truckPreparingLaunch;
        const effectiveMaxSpeed = truckControlsActive
            ? (truckPreparingLaunch ? 220 : 185) + (nitroActive ? 25 : 0)
            : vehicle.maxSpeed + engineLevel * 8 + (nitroActive ? 48 : 0);

        if (truckDriving) {
            if (keys['w'] || keys['arrowup']) {
                truckSpeed += (38 + (nitroActive ? 32 : 0)) * delta;
            } else {
                truckSpeed -= 5 * delta;
            }
            if (keys['s'] || keys['arrowdown']) truckSpeed -= 88 * delta;
        } else if (truckPreparingLaunch) {
            truckSpeed = Math.min(220, truckSpeed + 48 * delta);
        } else {
            if (keys['w'] || keys['arrowup']) {
                speed += vehicle.acceleration * (1 + engineLevel * 0.09) * (nitroActive ? 2.5 : 1) * delta;
            } else {
                speed -= 20 * delta;
            }
            if (keys['s'] || keys['arrowdown']) {
                speed -= (vehicle.braking + brakeLevel * 16) * delta;
            }
        }

        if (nitroActive) {
            nitro = Math.max(0, nitro - 34 * delta);
            if (nitro === 0) holdNitro(false);
            if (!nitroWasActive) {
                runStats.boosts += 1;
                progress.coins += 5;
                coins += 5;
                persistProgress();
                completeMission(missionDefinitions[2]);
            }
        } else {
            nitro = Math.min(100 + (progress.upgrades.turbo || 0) * 12, nitro + 9 * delta);
        }
        nitroWasActive = nitroActive;
        if (truckControlsActive) {
            truckSpeed = THREE.MathUtils.clamp(truckSpeed, 0, effectiveMaxSpeed);
            speed = truckSpeed;
        } else {
            speed = THREE.MathUtils.clamp(speed, 0, effectiveMaxSpeed);
        }

        let targetSteering = 0;

        if (settings.steering === 'wheel') {

            if (!wheelActive) {
                wheelSteering = THREE.MathUtils.lerp(
                    wheelSteering,
                    0,
                    Math.min(1, 3.5 * delta)
                );
            }

            targetSteering = wheelSteering;

        } else if (
            settings.steering === 'tilt' ||
            settings.steering === 'two-button'
        ) {
            targetSteering = tiltEnabled ? tiltSteering : 0;
        }

        if (keys['a'] || keys['arrowleft']) {
            targetSteering = -1;
        }

        if (keys['d'] || keys['arrowright']) {
            targetSteering = 1;
        }

        steering = THREE.MathUtils.lerp(
            steering,
            targetSteering,
            Math.min(1, 9 * settings.steeringSensitivity * delta)
        );

        // CAR MOVEMENT

        const steeringRate = (4 + Math.min(speed, 160) * 0.018) * vehicle.handling * (1 + handlingLevel * 0.08) * settings.steeringSensitivity;
        const truckAttached = truckState === 'boarding'
            || truckState === 'landing'
            || truckState === 'rampage'
            || truckState === 'preparingLaunch'
            || truckState === 'playerDetaching';
        if (!truckAttached) {
            car.position.x += steering * steeringRate * delta;
            car.position.x = THREE.MathUtils.clamp(car.position.x, -4.5, 4.5);
        } else if (truckState === 'rampage' || truckState === 'preparingLaunch') {
            truck.position.x = THREE.MathUtils.clamp(
                truck.position.x + steering * steeringRate * delta * 0.7,
                -3.8,
                3.8
            );
        }

        // Body tilt

        car.rotation.z = THREE.MathUtils.lerp(
            car.rotation.z,
            -steering * 0.10,
            5 * delta
        );

        // Steering wheel visual rotation

        const steeringWheelAngle = Math.round(steering * 140);
        if (steeringWheelAngle !== lastSteeringWheelAngle) {
            steeringWheel.style.transform = `rotate(${steeringWheelAngle}deg)`;
            lastSteeringWheelAngle = steeringWheelAngle;
        }

        const movement = speed * delta * 0.15;
        if (truckState === 'hidden' && score >= nextTruckScore) {
            const closestLane = trafficLanes.reduce((nearest, lane) =>
                Math.abs(lane - car.position.x) < Math.abs(nearest - car.position.x) ? lane : nearest,
            trafficLanes[0]);
            truck.position.set(closestLane, 0, -220);
            truck.rotation.set(0, 0, 0);
            truck.scale.setScalar(1);
            restoreTruckMaterials();
            truck.visible = true;
            truckSpeed = 80;
            truckState = 'approaching';
            truckBoardingDelay = 0;
            truckEventId += 1;
            warnedTruckId = -1;
            audioWarningPlayedFor = -1;
        }

        if (truckState === 'approaching' || truckState === 'available') {
            const relativeMovement = (Math.max(speed, truckSpeed + 20) - truckSpeed) * delta * 0.15;
            truck.position.z += relativeMovement;
            const truckDistance = car.position.z - truck.position.z;
            const lateralOffset = Math.abs(car.position.x - truck.position.x);
            const aligned = lateralOffset < TRUCK_BOARDING_X_TOLERANCE;
            if (truck.position.z > car.position.z + 18) {
                truckState = 'departing';
                truckBoardingDelay = 0;
            } else if (truckDistance >= TRUCK_BOARDING_MIN_DISTANCE
                && truckDistance <= TRUCK_BOARDING_MAX_DISTANCE
                && aligned
                && speed >= TRUCK_BOARDING_MIN_SPEED) {
                if (truckState !== 'available') {
                    truckState = 'available';
                    truckBoardingDelay = 0;
                    truckDebug('Truck detected', {
                        distance: Number(truckDistance.toFixed(1)),
                        lateralOffset: Number(lateralOffset.toFixed(1)),
                        speed: Math.round(speed)
                    });
                }
                if (truckDistance <= TRUCK_AUTO_BOARDING_DISTANCE) {
                    truckBoardingDelay += delta;
                    if (truckBoardingDelay >= 0.14) startTruckBoarding('automatic');
                } else {
                    truckBoardingDelay = 0;
                }
            } else {
                truckState = 'approaching';
                truckBoardingDelay = 0;
            }
        } else if (truckState === 'boarding' || truckState === 'landing') {
            truck.position.z += (Math.max(speed, truckSpeed + 20) - truckSpeed) * delta * 0.15;
        } else if (truckState === 'rampage' || truckState === 'preparingLaunch' || truckState === 'playerDetaching') {
            truck.position.z += (speed - truckSpeed) * delta * 0.15;
        } else if (truckState === 'departing') {
            truck.position.z += (truckSpeed + 30) * delta * 0.15;
        }
        if (truckState === 'approaching'
            || truckState === 'available'
            || truckState === 'boarding'
            || truckState === 'landing'
            || truckState === 'rampage'
            || truckState === 'preparingLaunch'
            || truckState === 'playerDetaching'
            || truckState === 'departing') {
            const truckWheelMovement = truckSpeed * delta * 0.15 / 0.65;
            for (const wheel of truckWheels) wheel.rotation.x += truckWheelMovement;
        }

        if (truckState === 'boarding') {
            truckJumpElapsed = Math.min(1, truckJumpElapsed + delta / 1.25);
            const progress = truckJumpElapsed;
            const easedProgress = progress * progress * (3 - 2 * progress);
            car.position.x = THREE.MathUtils.lerp(truckJumpStart.x, truck.position.x, easedProgress);
            car.position.z = THREE.MathUtils.lerp(truckJumpStart.z, truck.position.z + 2.5, easedProgress);
            car.position.y = THREE.MathUtils.lerp(truckJumpStart.y, TRUCK_PLATFORM_Y, easedProgress)
                + Math.sin(progress * Math.PI) * 1.55;
            car.rotation.x = -Math.sin(progress * Math.PI) * 0.12;
            if (progress >= 1) {
                truckState = 'landing';
                truckExitProgress = 0;
                truckLandingFeedback = 1;
                truckLandingEffect.position.set(truck.position.x, 1.69, truck.position.z + 2.5);
                truckLandingEffect.scale.setScalar(0.55);
                truckLandingEffect.visible = true;
                showTruckEventStatus('TRUCK BED LANDING');
            }
        } else if (truckState === 'landing') {
            truckExitProgress = Math.min(1, truckExitProgress + delta / 0.34);
            const settle = truckExitProgress;
            car.position.set(
                truck.position.x,
                TRUCK_PLATFORM_Y + Math.sin(settle * Math.PI) * 0.11 * (1 - settle),
                truck.position.z + 2.5
            );
            car.rotation.x = THREE.MathUtils.lerp(car.rotation.x, 0, Math.min(1, 10 * delta));
            if (settle >= 1) {
                truckState = 'rampage';
                truckDebug('Landing completed', {
                    carPosition: {
                        x: Number(car.position.x.toFixed(1)),
                        y: Number(car.position.y.toFixed(1)),
                        z: Number(car.position.z.toFixed(1))
                    }
                });
                truckExitProgress = 0;
                truckRampageTimeRemaining = TRUCK_RAMPAGE_DURATION_SECONDS;
                truckRampageScore = 0;
                truckWarnedAt30Seconds = false;
                truckWarnedAt10Seconds = false;
                lastTruckCountdownDisplay = -1;
                lastTruckSpeedDisplay = -1;
                speed = truckSpeed;
                truckRampageScoreElement.textContent = '0';
                runStats.truckRides += 1;
                completeMission(missionDefinitions[3]);
                truckDebug('Rampage started', { durationSeconds: TRUCK_RAMPAGE_DURATION_SECONDS });
                showTruckEventStatus('TRUCK RAMPAGE MODE');
            }
        } else if (truckState === 'rampage') {
            car.position.set(truck.position.x, TRUCK_PLATFORM_Y, truck.position.z + 2.5);
        } else if (truckState === 'preparingLaunch') {
            truckLaunchElapsed += delta;
            truckLaunchRamp.position.x = truck.position.x;
            truckLaunchRamp.position.z += movement;
            truckLaunchShake = Math.max(truckLaunchShake, 0.45);
            if (truckLaunchElapsed < 1.15) {
                car.position.set(truck.position.x, TRUCK_PLATFORM_Y, truck.position.z + 2.5);
            } else {
                truckExitProgress = Math.min(1, truckExitProgress + delta / 1.05);
                const progress = truckExitProgress;
                const easedProgress = progress * progress * (3 - 2 * progress);
                car.position.set(
                    truck.position.x + THREE.MathUtils.lerp(truckExitStartXOffset, 0, easedProgress),
                    THREE.MathUtils.lerp(TRUCK_PLATFORM_Y, 0, easedProgress)
                        + Math.sin(progress * Math.PI) * 0.16,
                    truck.position.z + THREE.MathUtils.lerp(truckExitStartZOffset, 8.5, easedProgress)
                );
                if (progress >= 1) {
                    car.position.y = 0;
                    car.rotation.x = 0;
                    truckState = 'flying';
                    truckFlightElapsed = 0;
                    truckFlightVelocityY = 18;
                    truckLaunchRamp.visible = false;
                    truckLaunchShake = 1;
                    speed = truckSpeed;
                    showTruckEventStatus('TRUCK AIRBORNE!');
                }
            }
        } else if (truckState === 'playerDetaching') {
            truckExitProgress = Math.min(1, truckExitProgress + delta / 1.1);
            const progress = truckExitProgress;
            const easedProgress = progress * progress * (3 - 2 * progress);
            const xOffset = THREE.MathUtils.lerp(truckExitStartXOffset, 0, easedProgress);
            const zOffset = THREE.MathUtils.lerp(truckExitStartZOffset, 8.5, easedProgress);
            car.position.set(
                truck.position.x + xOffset,
                THREE.MathUtils.lerp(TRUCK_PLATFORM_Y, 0, easedProgress)
                    + Math.sin(progress * Math.PI) * 0.16,
                truck.position.z + zOffset
            );
            car.rotation.x = THREE.MathUtils.lerp(car.rotation.x, 0, Math.min(1, 8 * delta));
            if (progress >= 1) {
                car.position.y = 0;
                car.rotation.x = 0;
                truckState = 'departing';
                truckExitProgress = 0;
                showTruckEventStatus('RAMPAGE EXIT COMPLETE');
            }
        } else if (truckState === 'flying') {
            const flightDelta = delta * 0.38;
            truckFlightElapsed += flightDelta;
            truckFlightVelocityY -= 14 * flightDelta;
            truck.position.y += truckFlightVelocityY * flightDelta;
            truck.position.z -= (truckSpeed * 0.15 + 5) * flightDelta;
            truck.position.x += Math.sin(truckFlightElapsed * 2.5) * flightDelta * 0.9;
            truck.rotation.x += flightDelta * 1.3;
            truck.rotation.z = Math.sin(truckFlightElapsed * 3) * 0.16;
            truckLaunchShake = Math.max(truckLaunchShake, 0.8);
            const flightWheelMovement = truckSpeed * flightDelta * 0.15 / 0.65;
            for (const wheel of truckWheels) wheel.rotation.x += flightWheelMovement;
            if (truckFlightElapsed >= 2.25 || truck.position.y < -1) {
                beginTruckAshDisintegration();
            }
        } else if (truckState === 'ashDisintegration') {
            truckAshElapsed += delta;
            if (truckAshElapsed >= truckAshNextBurstAt && truckAshElapsed < 3.8) {
                emitTruckAshBurst(truck.position.x, truck.position.y + 0.8, truck.position.z);
                truckAshNextBurstAt += 1.25;
            }
            const progress = Math.min(1, truckAshElapsed / 3.8);
            const fade = Math.pow(1 - progress, 1.65);
            for (const entry of truckMaterialDefaults) {
                entry.material.opacity = entry.opacity * fade;
            }
            truck.scale.setScalar(1 - progress * 0.76);
            truckAshFlash.position.set(truck.position.x, truck.position.y + 1.8, truck.position.z);
            truckAshFlash.intensity = 18 * Math.max(0, 1 - progress * 1.5);
            truckLaunchShake = Math.max(truckLaunchShake, (1 - progress) * 0.5);
            if (progress >= 1) {
                truckState = 'finished';
                truckFinishRemaining = 0.45;
            }
        } else if (truckState === 'finished') {
            truckFinishRemaining -= delta;
            if (truckFinishRemaining <= 0) finishTruckEvent('TRUCK EVENT COMPLETE');
        }

        if (truckState === 'departing'
            && (truck.position.z > car.position.z + 24 || truck.position.z < -330)) {
            finishTruckEvent('RAMPAGE EXIT COMPLETE');
        }

        if (truckLandingFeedback > 0) {
            truckLandingFeedback = Math.max(0, truckLandingFeedback - delta * 1.8);
            truckLandingEffect.position.set(truck.position.x, 1.69, truck.position.z + 2.5);
            truckLandingEffect.scale.setScalar(0.55 + (1 - truckLandingFeedback) * 1.8);
            truckLandingEffectMaterial.opacity = truckLandingFeedback * 0.75;
            if (truckLandingFeedback === 0) truckLandingEffect.visible = false;
        }

        const interactMode = truckState === 'available'
            ? 'jump'
            : truckState === 'rampage' ? 'exit' : null;
        const hideTruckInteract = interactMode === null;
        if (truckInteractButton.hidden !== hideTruckInteract) {
            truckInteractButton.hidden = hideTruckInteract;
        }
        if (lastTruckInteractMode !== interactMode) {
            if (interactMode === 'exit') {
                truckInteractButton.innerHTML = 'EXIT<br>RAMPAGE';
                truckInteractButton.setAttribute('aria-label', 'Exit truck rampage');
            } else if (interactMode === 'jump') {
                truckInteractButton.innerHTML = 'JUMP<br>TO TRUCK';
                truckInteractButton.setAttribute('aria-label', 'Jump onto truck');
            }
            truckInteractButton.classList.toggle('is-active', interactMode === 'exit');
            lastTruckInteractMode = interactMode;
        }
        updateTruckHud(delta);

        for (const marks of laneMarkMeshes) {
            marks.position.z += movement;
            if (marks.position.z > 6) marks.position.z -= 12;
        }

        // TREE MOVEMENT

        if (movement !== 0 && treeRenderBatches.length) updateTreeInstances(movement);

        for (const prop of roadsideProps) {
            prop.position.z += movement;
            if (prop.position.z > 270) prop.position.z -= 520;
        }

        // TRAFFIC MOVEMENT

        updateTraffic(delta);
        checkTruckRampageCollisions();
        updateRampageParticles(delta);
        updateTruckAshParticles(delta);

        const truckProtectingCar = truckState === 'boarding'
            || truckState === 'landing'
            || truckState === 'rampage'
            || truckState === 'preparingLaunch'
            || truckState === 'playerDetaching'
            || truckState === 'flying'
            || truckState === 'ashDisintegration'
            || truckState === 'finished';
        if (currentMode !== 'free-drive' && !truckProtectingCar && checkCollision()) {
            runStats.collisions += 1;
            endGame('Collision — the run is over.');
        }

        if (gameOver) {
            renderer.render(scene, camera);
            sceneNeedsRender = false;
            return;
        }
        const distanceDelta = (speed / 3.6) * delta;
        distanceTravelled += distanceDelta;
        distanceRewardBucket += distanceDelta;
        let earnedCreditsThisFrame = false;
        while (distanceRewardBucket >= 500) {
            distanceRewardBucket -= 500;
            progress.coins += 25;
            coins += 25;
            earnedCreditsThisFrame = true;
        }
        if (speed >= 160) {
            highSpeedRewardTime += delta;
            if (highSpeedRewardTime >= 5) {
                highSpeedRewardTime -= 5;
                progress.coins += 15;
                coins += 15;
                earnedCreditsThisFrame = true;
            }
        }
        if (currentMode === 'survival' && distanceTravelled > 0 && Math.floor(distanceTravelled / 500) > runStats.survivalRewardBucket) {
            runStats.survivalRewardBucket = Math.floor(distanceTravelled / 500);
            progress.coins += 20;
            coins += 20;
            earnedCreditsThisFrame = true;
        }
        if (earnedCreditsThisFrame) persistProgress();
        environmentUpdateElapsed += delta;
        if (environmentUpdateElapsed >= 0.15) {
            environmentUpdateElapsed %= 0.15;
            updateEnvironment();
        }
        score += speed * delta * (currentMode === 'traffic' ? 0.07 : 0.05);
        if (currentMode === 'time-trial') {
            modeTimeRemaining -= delta;
            if (modeTimeRemaining <= 0) endGame('Time trial complete.');
        }
        completeMission(missionDefinitions[0]);
        if (!nitroActive) holdNitro(false);

        updateHUD(false);
        updateAudio();
        updateExhaustEffects(delta);

    }

    if (gameState === 'playing' && !gameOver) {
        camera.position.x = THREE.MathUtils.lerp(
            camera.position.x,
            car.position.x,
            Math.min(1, 4 * settings.cameraSensitivity * delta)
        );
        const portrait = viewportIsPortrait;
        const baseFov = portrait ? 82 : 64;
        const highSpeedShake = Math.max(0, speed - 180) / 40 * 0.045
            + (nitroActive ? 0.035 : 0)
            + truckLandingFeedback * 0.16
            + truckImpactShake * 0.24
            + truckLaunchShake * 0.18;
        truckImpactShake = Math.max(0, truckImpactShake - delta * 3.5);
        truckLaunchShake = Math.max(0, truckLaunchShake - delta * 0.7);
        camera.position.y = (portrait ? 7.7 : 5) + Math.max(0, car.position.y) * 0.32;
        camera.position.z = THREE.MathUtils.lerp(
            camera.position.z,
            car.position.z + (portrait ? 20 : 10),
            Math.min(1, 7 * delta)
        );
        camera.position.y += Math.sin(currentTime * 0.035) * highSpeedShake;
        camera.position.x += Math.sin(currentTime * 0.05) * highSpeedShake;
        const targetFov = baseFov + (nitroActive ? 9 : 0) + truckLaunchShake * 5;
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 4 * delta);
        if (Math.abs(camera.fov - lastCameraFov) > 0.02) {
            camera.updateProjectionMatrix();
            lastCameraFov = camera.fov;
        }
        camera.lookAt(
            car.position.x,
            (portrait ? 1.25 : 1) + Math.min(car.position.y * 0.55, 1.1),
            car.position.z - (portrait ? 12 : 8)
        );
        frameUpdateTimeMs = performance.now() - frameUpdateStart;
        const renderStart = performance.now();
        renderer.render(scene, camera);
        frameRenderTimeMs = performance.now() - renderStart;
        sceneNeedsRender = false;
        updateTruckWarning(delta);
    } else {
        frameUpdateTimeMs = performance.now() - frameUpdateStart;
        frameRenderTimeMs = 0;
        if (sceneNeedsRender) {
            const renderStart = performance.now();
            renderer.render(scene, camera);
            frameRenderTimeMs = performance.now() - renderStart;
            sceneNeedsRender = false;
        }
    }
    if (previewRenderer && gameState === 'garage' && previewScene && previewCamera) {
        const previewStart = performance.now();
        previewClock += delta;
        if (previewModel && previewPointer === null) previewModel.rotation.y = previewRotation + Math.sin(previewClock * 0.5) * 0.12;
        previewRenderer.render(previewScene, previewCamera);
        frameRenderTimeMs += performance.now() - previewStart;
    }
    updatePerformanceMonitor(currentTime);
}

// ==========================================
// 25. RESIZE
// ==========================================

function resizeGame() {
    const viewport = getViewportSize(gameContainer);
    const { width, height, isPortrait } = viewport;
    viewportIsPortrait = isPortrait;
    document.body.classList.toggle('is-portrait', isPortrait);
    road.scale.x = isPortrait ? 1.08 : 1;
    for (let index = 0; index < roadEdgeLines.length; index += 1) {
        roadEdgeLines[index].position.x = (index === 0 ? -5.7 : 5.7) * road.scale.x;
    }
    applyControlMode();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    sceneNeedsRender = true;
    applyGraphicsSettings();
    if (previewRenderer) {
        const preview = document.getElementById('garage-preview');
        previewRenderer.setSize(preview.clientWidth, preview.clientHeight, false);
        previewCamera.aspect = preview.clientWidth / Math.max(1, preview.clientHeight);
        previewCamera.updateProjectionMatrix();
    }
}

let resizeTimer = null;
function scheduleResize() {
    if (resizeTimer !== null) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        resizeGame();
    }, 75);
}

window.addEventListener('resize', scheduleResize);
window.visualViewport?.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);
window.addEventListener('blur', clearControlInputs);
document.addEventListener('visibilitychange', () => {
    clearControlInputs();
    previousTime = performance.now();
    if (!document.hidden) {
        frameTimeAverageMs = 0;
        fps = 0;
        slowFrameSeconds = 0;
        stableFrameSeconds = 0;
        lastAdaptiveCheck = previousTime;
        updateHUD();
    }
    updateAudio(true);
});

// ==========================================
// 26. START GAME
// ==========================================

syncSettingsUI();
resizeGame();
applyGraphicsSettings();
applyControlMode();
setGameState('main-menu');
updateHUD();
if (!animationLoopStarted) {
    animationLoopStarted = true;
    scheduleAnimationFrame();
}
if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js')
        .catch((error) => console.warn('Offline support could not be enabled:', error));
}
