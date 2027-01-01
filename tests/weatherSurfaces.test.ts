import * as T from 'three'
import { expect, it } from 'vitest'
import { finishPaving } from '../src/campus/plazaPaving'
import { applyMasonryDetail } from '../src/campus/masonryDetail'
import { RoofMap } from '../src/campus/roofMap'
import { WeatherSurfaces } from '../src/campus/weatherSurfaces'
import { noiseTile } from '../src/campus/weatherSky'

it.each([false,true])('preserves plaza bricks through rain, snow and clearing (mobile: %s)',coarse=>{
  const scene=new T.Scene(), survey=new T.Group()
  survey.name='survey:west';scene.add(survey)
  const g=new T.PlaneGeometry(8,8).rotateX(-Math.PI/2);g.deleteAttribute('uv')
  const floor=new T.Mesh(g,new T.MeshStandardMaterial({roughness:.78}))
  floor.name='PLAZA/zone_c/41';survey.add(floor);finishPaving(scene)
  const feet=new T.Mesh(g,floor.material);feet.name='plaza:brick-feet';survey.add(feet)
  scene.updateMatrixWorld(true)
  if(!coarse){applyMasonryDetail(scene,{});expect(floor.material).not.toBe(feet.material)}
  const weather=new WeatherSurfaces(scene,new RoofMap(scene),noiseTile(),coarse)
  const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{} as Record<string,T.IUniform>}
  floor.material.onBeforeCompile(shader as Parameters<T.Material['onBeforeCompile']>[0],{} as T.WebGLRenderer)
  expect(shader.fragmentShader).toContain('plazaNoise')
  expect(shader.fragmentShader).toContain('wxRoofs')
  expect(shader.vertexShader).toContain('vPlazaXZ = position.xz')
  for(const [rain,snow] of [[1,0],[0,1],[0,0]]){
    weather.update(.025,1,0,rain,snow,new T.Color(),new T.Vector3())
    expect(shader.uniforms.wxAmount.value.toArray().slice(0,2)).toEqual([rain,snow])
  }
})
