// What @react-three/fiber gets as "three" in the production build (see
// vite.config.ts). <Canvas> registers the whole `three` namespace so that any
// JSX tag works, which keeps all of three.js in the bundle (+34 KB gzip).
// Listed here: what fiber uses itself, and the class of every 3D JSX tag in the
// app. A new tag must be added (tests/r3fThree.test.ts fails otherwise).
export {
  // used by fiber
  ACESFilmicToneMapping, BasicShadowMap, Clock, Color, ColorManagement, Layers, LinearSRGBColorSpace,
  NoToneMapping, Object3D, OrthographicCamera, PCFShadowMap, PCFSoftShadowMap, PerspectiveCamera,
  RGBAFormat, Raycaster, SRGBColorSpace, Scene, ShaderMaterial, UnsignedByteType, VSMShadowMap, Vector2,
  Vector3, WebGLRenderer,
  // JSX tags
  DirectionalLight, GridHelper, Group, HemisphereLight, LineSegments, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PlaneGeometry,
} from 'three'
