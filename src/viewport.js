import {
  Box3Helper, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, HemisphereLight,
  LineBasicMaterial, LineSegments, Mesh, MeshLambertMaterial,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene, ShadowMaterial, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { generate } from './generate.js'
import { presets } from './recipes.js'
import { variantBatch } from './variants.js'
import { frameViewport } from './sheets.js'
import { iconCamera, spriteCameras } from './framing.js'

function floorGrid() {
  const vertices = [], colors = []
  const rgb = new Color('#a2acbf').toArray()
  const vertex = (x, z, major) => {
    vertices.push(x, 0, z)
    const fade = Math.max(0, 1 - Math.hypot(x, z) / 16)
    colors.push(...rgb, fade * fade * (major ? 0.32 : 0.17))
  }
  for (let i = -16; i <= 16; i++) {
    for (let j = -16; j < 16; j++) {
      for (const k of [j, j + 1]) vertex(i, k, i % 5 === 0)
      for (const k of [j, j + 1]) vertex(k, i, i % 5 === 0)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 4))
  return new LineSegments(geo, new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }))
}

export function createViewport(canvas, axis) {
  const scene = new Scene()
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 500)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minZoom = 0.35
  controls.maxZoom = 6
  controls.maxPolarAngle = Math.PI * 0.495
  controls.autoRotateSpeed = 1.3
  const mat = new MeshLambertMaterial({ vertexColors: true })
  const mesh = new Mesh(new BufferGeometry(), mat)
  mesh.castShadow = mesh.receiveShadow = true
  const sun = new DirectionalLight('#fff1d7', 2.42)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  sun.shadow.bias = -0.00024
  sun.shadow.radius = 2.4
  const rim = new DirectionalLight('#cbe2ff', 1.25)
  rim.position.set(1, 2, -3)
  scene.add(mesh, sun, sun.target, rim, new HemisphereLight('#fffaff', '#c5afc5', 1.86))
  const floor = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ opacity: 0.32 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const grid = floorGrid()
  const bounds = new Box3Helper(mesh.geometry.boundingBox, '#ffb865')
  scene.add(grid, floor, bounds)
  bounds.visible = grid.visible = floor.visible = false

  let width = 180, height = 138, model
  const direction = new Vector3(0.59, 0.49, 1).normalize()
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), direction).normalize()
  const up = new Vector3().crossVectors(direction, right)
  const point = new Vector3()
  const labels = [...axis.children]
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]
  function draw() {
    // The wireframe is an inspection overlay. Cache shadows from solid
    // geometry even when editing the model with wireframe switched on.
    if (renderer.shadowMap.needsUpdate && mat.wireframe) {
      mat.wireframe = false
      try {
        renderer.render(scene, camera)
      } finally {
        mat.wireframe = true
      }
    }
    renderer.render(scene, camera)
    axes.forEach((v, i) => {
      const p = point.copy(v).transformDirection(camera.matrixWorldInverse)
      const x = 36 + p.x * 27, y = 36 - p.y * 27
      const [line, circle, text] = labels[i].children
      line.setAttribute('x2', x)
      line.setAttribute('y2', y)
      circle.setAttribute('cx', x)
      circle.setAttribute('cy', y)
      text.setAttribute('x', x)
      text.setAttribute('y', y + 3.5)
    })
  }

  function reset() {
    if (!model) return
    controls.autoRotate = false
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.target.set(0, model.stats.size[1] * 0.40, 0)
    camera.position.copy(controls.target).addScaledVector(direction, model.geometry.boundingSphere.radius * 4)
    controls.update()
    draw()
  }

  function fit(thumbnail) {
    // Measure the actual silhouette at the home angle, including the irregular base.
    let halfX = 0, halfY = 0
    const {position} = model.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i)
      point.y -= model.stats.size[1] * 0.40
      halfX = Math.max(halfX, Math.abs(point.dot(right)))
      halfY = Math.max(halfY, Math.abs(point.dot(up)))
    }
    const ratio = width / height
    const fraction = thumbnail ? 0.94 : Math.min(0.72, Math.max(0.51, 1 - 212 / height))
    const frameHeight = Math.max(2 * halfX / (ratio * (thumbnail ? 0.94 : 0.84)), 2 * halfY / fraction)
    camera.top = frameHeight / 2
    camera.bottom = -camera.top
    camera.right = camera.top * ratio
    camera.left = -camera.right
    camera.updateProjectionMatrix()
  }

  function lightModel(asset) {
    const radius = asset.geometry.boundingSphere.radius
    const h = asset.stats.size[1]
    sun.position.set(-1.6, 3.6, 2.4).multiplyScalar(radius)
    sun.target.position.set(0, h / 2, 0)
    const sc = sun.shadow.camera
    sc.left = sc.bottom = -1.3 * radius
    sc.top = sc.right = 1.3 * radius
    sc.near = radius * 0.1
    sc.far = radius * 8
    sc.updateProjectionMatrix()
    sun.shadow.normalBias = radius * 0.003
    renderer.shadowMap.needsUpdate = true
  }

  function display(asset, home = true, thumbnail = false) {
    const oldRadius = model?.geometry.boundingSphere.radius
    const oldHeight = model?.stats.size[1]
    model = asset
    mesh.geometry.dispose()
    mesh.geometry = model.geometry
    bounds.box = mesh.geometry.boundingBox
    const radius = model.geometry.boundingSphere.radius
    const h = model.stats.size[1]
    const step = 2 ** Math.floor(Math.log2(radius / 3))
    grid.scale.setScalar(step)
    grid.position.y = -radius * 0.0004
    floor.position.y = -radius * 0.0007
    floor.scale.setScalar(radius)
    lightModel(model)
    fit(thumbnail)
    if (home) reset()
    else {
      camera.position.sub(controls.target).multiplyScalar(radius / oldRadius)
      controls.target.y *= h / oldHeight
      camera.position.add(controls.target)
      controls.update()
      draw()
    }
  }

  // Use the live renderer once per preset, without loading any image files.
  const thumbnails = {}
  renderer.setSize(width, height, false)
  for (const type of Object.keys(presets)) {
    display(generate({ type, base: type === 'cottage', scatter: 16 }), true, true)
    thumbnails[type] = canvas.toDataURL()
  }
  grid.visible = floor.visible = true
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  const resize = () => {
    width = Math.max(1, canvas.clientWidth)
    height = Math.max(1, canvas.clientHeight)
    renderer.setSize(width, height, false)
    if (model) fit(false)
    draw()
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  controls.addEventListener('change', draw)
  let animation
  const available = () => !renderer.getContext().isContextLost()
  // Drop bindings owned by the lost context before Three re-uploads the
  // same CPU-side geometry. Otherwise a later model swap frees stale buffers.
  canvas.addEventListener('webglcontextlost', () => {
    for (const item of [mesh, grid, floor, bounds]) item.geometry.dispose()
    sun.shadow.map?.dispose()
    sun.shadow.map = null
  })
  canvas.addEventListener('webglcontextrestored', () => {
    renderer.shadowMap.needsUpdate = true
    draw()
  })

  // PNGs and seed previews use this same canvas. Restore the live scene
  // synchronously, including when a render or image read fails.
  function capture(w, h, paint) {
    if (!available()) throw Error('WebGL unavailable')
    const autoClear = renderer.autoClear
    const ratio = renderer.getPixelRatio()
    const helpers = [grid, floor, bounds]
    const visible = helpers.map(item => item.visible)
    const wireframe = mat.wireframe
    try {
      for (const item of helpers) item.visible = false
      mat.wireframe = false
      renderer.setDrawingBufferSize(w, h, 1)
      return paint()
    } finally {
      helpers.forEach((item, i) => { item.visible = visible[i] })
      mat.wireframe = wireframe
      renderer.autoClear = autoClear
      renderer.setDrawingBufferSize(width, height, ratio)
      draw()
    }
  }

  function previewVariants(after) {
    return capture(288, 288, () => {
      try {
        return variantBatch(model.config, after, candidate => {
          mesh.geometry = candidate.geometry
          lightModel(candidate)
          renderer.render(scene, iconCamera(candidate.geometry, camera))
          if (!available()) throw Error('WebGL unavailable')
          return canvas.toDataURL()
        })
      } finally {
        mesh.geometry = model.geometry
        lightModel(model)
      }
    })
  }

  function exportPng(layout, start = camera) {
    const shots = layout ? spriteCameras(model.geometry, start, layout.directions)
      : [iconCamera(model.geometry, start)]
    const {width, height, frames} = layout ?? {
      width: 1024, height: 1024, frames: [{x: 0, y: 0, w: 1024, h: 1024}],
    }
    return capture(width, height, () => {
      // Some GPUs silently reduce a large drawing buffer. Never stretch or
      // label a clipped render as a full-size sheet.
      const gl = renderer.getContext()
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) throw Error('Insufficient drawing buffer')
      // Draw directly into disjoint regions of the existing buffer. Clear
      // only once so later frames leave earlier ones intact.
      renderer.autoClear = false
      renderer.clear()
      for (const [i, shot] of shots.entries()) {
        // WebGL counts rows from the bottom. The first PNG frame is top left.
        renderer.setViewport(...frameViewport(height, frames[i]))
        renderer.render(scene, shot)
      }
      if (!available()) throw Error('WebGL unavailable')
      // toBlob captures the pixels immediately. Restore the live scene before
      // the next animation frame even if the encoder takes longer.
      return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    })
  }

  function tick() {
    if (controls.autoRotate) {
      controls.update()
      animation = requestAnimationFrame(tick)
    }
  }
  return {
    thumbnails, display, reset, exportPng, available, previewVariants,
    // Capture the opening angle once, including when the turntable is spinning.
    sheetRenderer() {
      const start = camera.clone()
      return layout => exportPng(layout, start)
    },
    toggle(key) {
      if (key === 'spin') {
        controls.autoRotate = !controls.autoRotate
        cancelAnimationFrame(animation)
        tick()
        return controls.autoRotate
      }
      const object = { grid, wire: mat, bounds }[key]
      const field = key === 'wire' ? 'wireframe' : 'visible'
      object[field] = !object[field]
      if (key === 'wire') floor.visible = !mat.wireframe
      draw()
      return object[field]
    },
  }
}
