import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { mobileCuller } from '../src/campus/mobileCull'

function cube(name: string, x: number, size = 2): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial())
  mesh.name = name
  mesh.position.x = x
  return mesh
}

describe('mobileCuller', () => {
  it('只裁靜態細物件，並在 walking=false 時可逆恢復', () => {
    const scene = new THREE.Scene()

    const farDetail = new THREE.Group()
    farDetail.name = 'obj:umbrella-far'
    farDetail.position.x = 300
    farDetail.add(cube('umbrella', 0, 2))
    scene.add(farDetail)

    const nearDetail = new THREE.Group()
    nearDetail.name = 'obj:umbrella-near'
    nearDetail.position.x = 40
    nearDetail.add(cube('umbrella', 0, 2))
    scene.add(nearDetail)

    const hidden = cube('already-hidden', 10)
    hidden.visible = false
    scene.add(hidden)

    const ground = cube('terrain', 300, 80)
    ground.scale.y = 0.01
    scene.add(ground)

    const highBuilding = new THREE.Group()
    highBuilding.name = 'building-C'
    highBuilding.userData.bid = 'C'
    highBuilding.position.x = 400
    highBuilding.add(cube('tower', 0, 10))
    highBuilding.children[0].scale.y = 2.5
    scene.add(highBuilding)

    const sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 8, 4), new THREE.MeshBasicMaterial())
    sky.position.x = 300
    scene.add(sky)

    const dynamic = new THREE.Group()
    dynamic.name = 'campus-pedestrians'
    dynamic.position.x = 300
    dynamic.add(cube('actor', 0))
    scene.add(dynamic)

    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000)
    const cull = mobileCuller(scene)

    cull(camera, true)
    expect(farDetail.visible).toBe(false)
    expect(nearDetail.visible).toBe(true)
    expect(hidden.visible).toBe(false)
    expect(ground.visible).toBe(true)
    expect(highBuilding.visible).toBe(true)
    expect(sky.visible).toBe(true)
    expect(dynamic.visible).toBe(true)

    cull(camera, false)
    expect(farDetail.visible).toBe(true)
    expect(nearDetail.visible).toBe(true)
    expect(hidden.visible).toBe(false)
  })

  it('以 survey 子 Mesh 的包圍盒裁切遠處細件，不把 bid 當成整區保留條件', () => {
    const scene = new THREE.Scene()
    const survey = new THREE.Group()
    survey.name = 'survey:west'

    const farDetail = cube('SHOPS/i_food2/6', 300)
    farDetail.userData.bid = 'SHOPS'
    survey.add(farDetail)

    const nearDetail = cube('SHOPS/i_food2/7', 40)
    nearDetail.userData.bid = 'SHOPS'
    survey.add(nearDetail)

    const distantRoad = cube('FIELD/p_track/0', 300, 80)
    distantRoad.scale.y = 0.01
    survey.add(distantRoad)
    scene.add(survey)

    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000)
    camera.lookAt(40,0,0)
    const cull = mobileCuller(scene)

    cull(camera, true)
    expect(survey.visible).toBe(true)
    expect(farDetail.visible).toBe(false)
    expect(nearDetail.visible).toBe(true)
    expect(distantRoad.visible).toBe(true)

    cull(camera, false)
    expect(farDetail.visible).toBe(true)
    expect(nearDetail.visible).toBe(true)
  })

  it('survey InstancedMesh 的遠端 instance 不會因未計算 AABB 而被錯誤裁掉', () => {
    const scene = new THREE.Scene()
    const survey = new THREE.Group()
    survey.name = 'survey:court'
    const instances = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial(),
      2,
    )
    instances.name = 'SE/zone_d/49'
    instances.userData.bid = 'SE'
    instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(40, 0, 0))
    instances.setMatrixAt(1, new THREE.Matrix4().makeTranslation(300, 0, 0))
    instances.instanceMatrix.needsUpdate = true
    instances.computeBoundingSphere()
    survey.add(instances)
    scene.add(survey)

    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000)
    camera.lookAt(40,0,0)
    const cull = mobileCuller(scene)
    cull(camera, true)
    expect(instances.visible).toBe(true)

    camera.position.x = 1000
    cull(camera, true)
    expect(instances.visible).toBe(false)
  })
  it('手機轉身即還原視野中的細件，切回俯瞰還原室內模型', () => {
    const scene = new THREE.Scene()
    const survey = new THREE.Group()
    survey.name = 'survey:west'
    const room = cube('L/i_library2/0', 55)
    const wall = cube('L/p_library/0', 55)
    survey.add(room, wall)
    scene.add(survey)
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 148)
    const cull = mobileCuller(scene)
    camera.lookAt(55, 0, 0)
    cull(camera, true)
    expect(room.visible).toBe(false)
    expect(wall.visible).toBe(true)
    camera.position.x = 40
    cull(camera, true)
    expect(room.visible).toBe(true)
    camera.lookAt(0, 0, 0)
    cull(camera, true)
    expect(wall.visible).toBe(false)
    expect(room.visible).toBe(false)
    cull(camera, false)
    expect(room.visible && wall.visible).toBe(true)
  })
})
