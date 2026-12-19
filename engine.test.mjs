import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine } from './engine.mjs'

const api=engine()
test('same pixel implementation as the panel',()=>{
  const core=engine.toString().replaceAll('\r\n','\n')
  for (const entry of ['index.html','editor.html'])
    assert.ok(readFileSync(new URL('./'+entry,import.meta.url),'utf8').replaceAll('\r\n','\n').includes(core))
})
test('project at fractional zoom, reverse, round outwards, clip and reject empty',()=>{
  const a=api.project(11,7,{left:10,top:5,width:37.5,height:30},100,80)
  assert.deepEqual(api.rect([90.25,75.02],a,100,80),{x:2,y:5,r:91,b:76})
  assert.deepEqual(api.rect([90.25,75.02],[-4,-5],20,30),{x:0,y:0,r:20,b:30})
  assert.equal(api.rect([0,0],[3,0],4,4),null)
  assert.equal(api.rect([-1,-2],[-4,-1],4,4),null)
})
for(const mode of ['solid','color','tiles']) test(mode+' erases RGBA and leaves other pixels alone',async()=>{
  const w=57,h=31, src=Uint8ClampedArray.from({length:w*h*4},(_,i)=>i%251)
  const box={x:3,y:7,r:45,b:25,mode,color:'#fdfcfa'}
  const a=api.paint(src.slice(),w,h,[box])
  const b=api.paint(new Uint8ClampedArray(src.length),w,h,[box])
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const inside=x>=3 && x<45 && y>=7 && y<25, i=(w*y+x)*4
    if(inside) assert.equal(a[i+3],255)
    assert.deepEqual(a.slice(i,i+4),(inside?b:src).slice(i,i+4))
  }
  const png=await api.encode(a,w,h)
  assert.deepEqual((await api.png(new Uint8Array(await png.arrayBuffer()))).data,a)
})
test('overlap keeps the last finish, including a single edge pixel',()=>{
  const a=api.paint(new Uint8ClampedArray(64),4,4,[
    {x:0,y:0,r:4,b:4,mode:'tiles'}, {x:3,y:3,r:4,b:4,mode:'color',color:'#dd3311'}
  ])
  assert.deepEqual([...a.slice(-4)],[221,51,17,255])
})
