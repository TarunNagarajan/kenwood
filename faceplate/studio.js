import {
  CanvasTexture, CatmullRomCurve3, Color, DirectionalLight, EquirectangularReflectionMapping,
  Fog, HDRLoader, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PlaneGeometry, PMREMGenerator, RepeatWrapping, RoomEnvironment,
  SRGBColorSpace, TextureLoader, TubeGeometry, Vector2, Vector3
} from './vendor/renderer.js';

const assets = new URL('./assets/', import.meta.url);

function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 400; canvas.height = 320;
  const ctx = canvas.getContext('2d');
  // The chassis sits just above the bench on four shallow folded feet.
  ctx.filter = 'blur(11px)';
  ctx.fillStyle = 'rgba(13,9,6,.46)';
  ctx.fillRect(32, 32, 336, 256);
  ctx.filter = 'blur(4px)';
  ctx.fillStyle = 'rgba(13,9,6,.34)';
  ctx.fillRect(61, 55, 278, 210);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function makeStudio(renderer, scene) {
  const background = new Color('#393633');
  scene.background = background;
  scene.fog = new Fog('#393633', 580, 1150);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const converters = new PMREMGenerator(renderer);
  const neutral = new RoomEnvironment();
  const fallback = converters.fromScene(neutral, .05);
  scene.environment = fallback.texture;
  neutral.dispose();
  scene.environmentIntensity = .66;
  scene.environmentRotation.y = .5;

  const bounce = new HemisphereLight(0xeae1d4, 0x695c58, .44);
  scene.add(bounce);
  const key = new DirectionalLight(0xfff5ec, 2.85);
  key.position.set(-164, 223, 166);
  key.target.position.set(10, 34, -45);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left: -150, right: 150, top: 135, bottom: -125, near: 35, far: 590 });
  key.shadow.normalBias = .66;
  key.shadow.bias = -.00022;
  key.shadow.radius = 3.5;
  scene.add(key, key.target);
  const reflector = new DirectionalLight(0xd4e4ff, .65);
  reflector.position.set(180, 110, 65);
  scene.add(reflector);

  const wood = new MeshStandardMaterial({
    color: '#b7aea0', roughness: .62, metalness: 0, normalScale: new Vector2(.24, .24),
    envMapIntensity: .53
  });
  const table = new Mesh(new PlaneGeometry(1420, 1420), wood);
  table.receiveShadow = true;
  table.rotation.x = -Math.PI / 2;
  table.position.set(0, -.9, -220);
  scene.add(table);
  const shadowTexture = contactShadow();
  const shadow = new Mesh(new PlaneGeometry(214, 181), new MeshBasicMaterial({
    map: shadowTexture, transparent: true, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1, toneMapped: false
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -.876, -72);
  scene.add(shadow);

  const wallMaterial = new MeshStandardMaterial({ color: '#a5a6a9', roughness: .97, envMapIntensity: .42 });
  const wall = new Mesh(new PlaneGeometry(1960, 530), wallMaterial);
  wall.position.set(0, 262, -202);
  scene.add(wall);
  const cordCurve=new CatmullRomCurve3([
    [56,18,-143],[76,13,-160],[99,5,-161],[137,1.05,-156],
    [168,1.02,-139],[221,1.02,-125],[275,1.02,-134],[350,1.02,-151]
  ].map(p=>new Vector3(...p)));
  const cord=new Mesh(new TubeGeometry(cordCurve,72,1.18,8,false),
    new MeshStandardMaterial({color:'#18181c',roughness:.59}));
  cord.castShadow=true; cord.receiveShadow=true;
  scene.add(cord);

  const loader = new TextureLoader();
  const maps = [];
  let active = true;
  let lightMap, reflection;
  let night = false;
  function loadTexture(file, material, channel, color, repeats) {
    loader.load(new URL(file, assets).href, (map) => {
      if (!active) { map.dispose(); return; }
      if (color) map.colorSpace = SRGBColorSpace;
      map.wrapS = map.wrapT = RepeatWrapping;
      map.repeat.set(...repeats);
      map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      material[channel] = map;
      material.needsUpdate = true;
      maps.push(map);
    }, undefined, () => {});
  }
  loadTexture('bench-color.jpg', wood, 'map', true, [1.5, 2.4]);
  loadTexture('bench-normal.jpg', wood, 'normalMap', false, [1.5, 2.4]);
  loadTexture('wall-color.jpg', wallMaterial, 'map', true, [1.04, .73]);

  new HDRLoader().load(new URL('photo-studio.hdr', assets).href, (photo) => {
    if (!active) { photo.dispose(); return; }
    photo.mapping = EquirectangularReflectionMapping;
    lightMap = converters.fromEquirectangular(photo);
    reflection = photo;
    scene.environment = lightMap.texture;
    scene.environmentIntensity = night ? .19 : .74;
  }, undefined, () => {});

  renderer.shadowMap.needsUpdate = true;
  return {
    get reflection() { return reflection; },
    refreshShadows() { renderer.shadowMap.needsUpdate = true; },
    setNight(enabled) {
      night = enabled;
      key.intensity = night ? .61 : 2.85;
      key.color.setHex(night ? 0xb5c9ed : 0xfff5ec);
      reflector.intensity = night ? .32 : .65;
      bounce.intensity = night ? .14 : .44;
      scene.environmentIntensity = night ? .19 : .74;
      background.set(night ? '#14151b' : '#393633');
      scene.fog.color.copy(background);
      renderer.shadowMap.needsUpdate = true;
    },
    dispose() {
      active = false;
      converters.dispose();
      lightMap?.dispose();
      reflection?.dispose();
      fallback.dispose();
      shadowTexture.dispose();
      for (const map of maps) map.dispose();
      for (const mesh of [shadow, table, wall, cord]) {
        mesh.material.dispose();
        mesh.geometry.dispose();
        scene.remove(mesh);
      }
      key.shadow.map?.dispose();
    }
  };
}
