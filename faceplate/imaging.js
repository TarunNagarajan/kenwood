import {
  Camera, DepthTexture, HalfFloatType, LinearFilter, Mesh, PlaneGeometry, Scene, ShaderMaterial,
  UnsignedIntType, Vector2, WebGLRenderTarget
} from './vendor/renderer.js';

const screenVertex = `
  varying vec2 uvScreen;
  void main() {
    uvScreen = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;
const blurFragment = `
  uniform sampler2D source;
  uniform vec2 stride;
  uniform float threshold;
  varying vec2 uvScreen;

  vec3 lightAt(float steps) {
    vec3 value = texture2D(source, uvScreen + stride * steps).rgb;
    if (threshold <= 0.) return value;
    // A soft knee preserves the edge of each phosphor dot.
    float maximum = max(value.r, max(value.g, value.b));
    float excess = max(maximum - threshold, 0.);
    return value * (excess * excess / (maximum * (excess + .24) + .0001));
  }

  void main() {
    vec3 spread = lightAt(0.) * .204164;
    spread += (lightAt(1.) + lightAt(-1.)) * .180174;
    spread += (lightAt(2.) + lightAt(-2.)) * .123832;
    spread += (lightAt(3.) + lightAt(-3.)) * .066282;
    spread += (lightAt(4.) + lightAt(-4.)) * .027630;
    gl_FragColor = vec4(spread, 1.);
  }
`;
const gradeFragment = `
  uniform sampler2D image;
  uniform sampler2D halation;
  uniform sampler2D sceneDepth;
  uniform float focusDistance;
  uniform bool closeup;
  uniform bool night;
  uniform vec2 clipPlane;
  uniform vec2 pixel;
  varying vec2 uvScreen;
  float distanceAt(vec2 uv) {
    float depth = texture2D(sceneDepth, uv).r;
    return clipPlane.x*clipPlane.y / (clipPlane.y - depth*(clipPlane.y-clipPlane.x));
  }
  void main() {
    if (closeup && night) {
      // Both textures carry linear light. Scattering redistributes a small part
      // of the source and leaves a uniformly lit patch at its original level.
      vec3 direct = texture2D(image, uvScreen).rgb;
      vec3 spread = texture2D(halation, uvScreen).rgb;
      vec3 light = mix(direct, spread, .082) * 1.84;
      // Keep the dark response linear. Ease each primary into the SDR ceiling
      // so the brightest strokes retain detail across all thirteen steps.
      const float knee = .46;
      vec3 over = max(light-knee, 0.);
      vec3 display = min(light, vec3(knee)) + over*(1.-knee)/(over+1.-knee);
      gl_FragColor = linearToOutputTexel(vec4(display, 1.));
      return;
    }
    vec2 fromCenter = uvScreen - .5;
    float radius2 = dot(fromCenter, fromCenter);
    vec2 separation = fromCenter * radius2 * pixel * (closeup?.43:.72);
    vec3 sceneColor = texture2D(image, uvScreen).rgb;
    sceneColor.r = texture2D(image, uvScreen + separation).r;
    sceneColor.b = texture2D(image, uvScreen - separation).b;
    if (!closeup) {
      float distance = distanceAt(uvScreen);
      float coc = min(7.5, abs(1. - focusDistance/max(1.,distance))*20.);
      if (coc >= .8) {
        vec3 blended = sceneColor * 2.;
        float mass = 2.;
        for (int tap=0; tap<7; tap++) {
          float angle=float(tap)*.8975979;
          vec2 offset = pixel*coc * vec2(cos(angle),sin(angle));
          float nearbyDepth = distanceAt(uvScreen+offset);
          // Lens blur must not drag the wall across the opaque silhouette.
          float weight = 1.-smoothstep(7., 27., abs(distance-nearbyDepth));
          blended += texture2D(image, uvScreen+offset).rgb*weight;
          mass += weight;
        }
        sceneColor = blended/mass;
      }
    }
    vec3 glow = texture2D(halation, uvScreen).rgb;
    sceneColor += glow * vec3(.38, .35, .49);
    sceneColor *= 1. - radius2 * (closeup?.30:.48);
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    sceneColor *= .989 + grain * .022;
    gl_FragColor = vec4(sceneColor, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function cameraImage(renderer) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) {
    return {
      resize() {},
      setCloseup() {},
      setNight() {},
      draw(scene, camera) { renderer.render(scene, camera); },
      dispose() {}
    };
  }
  const samples = Math.min(4, renderer.capabilities.maxSamples);
  const lit = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter,
    samples
  });
  lit.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
  const blur = [0,1].map(() => new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false
  }));
  const raster = new Scene();
  const quad = new PlaneGeometry(2, 2);
  const filter = new ShaderMaterial({
    vertexShader: screenVertex, fragmentShader: blurFragment,
    uniforms: { source: { value: null }, stride: { value: new Vector2() }, threshold: { value: .72 } },
    depthTest: false, depthWrite: false, toneMapped: false
  });
  const grade = new ShaderMaterial({
    vertexShader: screenVertex, fragmentShader: gradeFragment,
    uniforms: {
      image: { value: lit.texture }, halation: { value: blur[1].texture },
      sceneDepth: { value: lit.depthTexture }, focusDistance: { value: 330 },
      night: { value: false }, closeup: { value: false }, clipPlane: { value: new Vector2() }, pixel: { value: new Vector2() }
    },
    depthTest: false, depthWrite: false
  });
  const rectangle = new Mesh(quad, grade);
  rectangle.frustumCulled = false;
  raster.add(rectangle);
  const ortho = new Camera();
  let spread = 1.26;
  return {
    setNight(value) { grade.uniforms.night.value = value; },
    setCloseup(value) {
      grade.uniforms.closeup.value = value;
      const count = value ? 0 : samples;
      if (lit.samples === count) return;
      lit.samples = count;
      lit.dispose();
    },
    resize(w, h) {
      lit.setSize(w, h);
      for (const target of blur) target.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
      grade.uniforms.pixel.value.set(1/w, 1/h);
      spread = 1.26 * Math.max(.62,Math.min(1.8,Math.min(w/1280,h/655)));
    },
    draw(scene, camera, focusDistance) {
      grade.uniforms.focusDistance.value = focusDistance;
      grade.uniforms.clipPlane.value.set(camera.near, camera.far);
      renderer.setRenderTarget(lit);
      renderer.render(scene, camera);
      rectangle.material = filter;
      filter.uniforms.source.value = lit.texture;
      const directView = grade.uniforms.night.value && grade.uniforms.closeup.value;
      const radius = spread * (directView ? .73 : 1.);
      filter.uniforms.threshold.value = directView ? 0 : .72;
      filter.uniforms.stride.value.set(radius / blur[0].width, 0);
      renderer.setRenderTarget(blur[0]);
      renderer.render(raster, ortho);
      filter.uniforms.source.value = blur[0].texture;
      filter.uniforms.threshold.value = 0;
      filter.uniforms.stride.value.set(0, radius / blur[1].height);
      renderer.setRenderTarget(blur[1]);
      renderer.render(raster, ortho);
      rectangle.material = grade;
      renderer.setRenderTarget(null);
      renderer.render(raster, ortho);
    },
    dispose() {
      lit.dispose();
      for (const target of blur) target.dispose();
      filter.dispose(); grade.dispose(); quad.dispose();
    }
  };
}
