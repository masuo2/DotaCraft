// 3D-перегляд у справжньому браузері. Окремо від редактора: малювання без відеокарти забирає час у збірок.
import {describe,test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createServer} from 'node:http'
import path from 'node:path'
import {missing,startEditor} from './helpers.mjs'

describe('3D-перегляд',{skip:missing,timeout:240000},()=>{
  let editor,dir,origin,page
  before(async()=>{editor=await startEditor();({dir,origin,page}=editor)})
  after(()=>editor?.close())

  test('3D-перегляд показує героя та власну модель і не звертається в мережу',async()=>{
    const p=await page('models')
    const settled=(text,timeout)=>p.see("(s=>"+text+".test(s)&&s)(document.querySelector('#modelStatus').textContent)",timeout)
    await p.click('openModels');await p.see("!document.querySelector('#modelStudio').hidden")
    await p.run("(e=>{e.value='axe';e.dispatchEvent(new Event('change'))})(document.querySelector('#modelHero'))")
    await settled('/Готово/',60000)
    const info=()=>p.run("document.querySelector('#modelInfo').textContent")
    assert.match(await info(),/Трикутників: [1-9]\d{3}.*анімацій: [1-9]\d/)
    // Без підлоги на знімку лишається тільки сам герой.
    await p.run("document.querySelector('#modelGrid').click()")
    assert.equal(await p.run("document.querySelector('#modelClip').selectedOptions[0].textContent"),'idle')
    await p.click('modelPlay');assert.match(await p.run("document.querySelector('#modelPlay').textContent"),/Грати/)
    await p.click('modelShot')
    const image=await p.download()
    assert.equal(image.readUInt32BE(0),0x89504e47);assert.ok(image.length>20000,'порожній знімок '+image.length)

    // Трикутник у .gltf, а його дані в сусідньому .bin.
    const bin=Buffer.alloc(36);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>bin.writeFloatLE(v,i*4))
    const scene=uri=>JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
      accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],bufferViews:[{buffer:0,byteLength:36}],buffers:[{uri,byteLength:36}]})
    const file=(name,data)=>{const f=path.join(dir,name);fs.writeFileSync(f,data);return f}
    const inside=file('Моя модель.gltf',scene('data:application/octet-stream;base64,'+bin.toString('base64')))
    await p.file('modelFile',inside);await p.see("document.querySelector('#modelName').textContent==='Моя модель.gltf'")
    assert.match(await info(),/Трикутників: 1 · вершин: 3 .*анімацій: 0/)
    assert.equal(await p.run("document.querySelector('#modelHero').value"),'')
    let hits=0
    const outside=createServer((q,r)=>{hits++;r.writeHead(200,{'Access-Control-Allow-Origin':'*'}).end(bin)})
    await new Promise(r=>outside.listen(0,'127.0.0.1',r))
    try{
      await p.file('modelFile',file('net.gltf',scene('http://127.0.0.1:'+outside.address().port+'/x.bin')))
      await settled('/Бракує файлів/')
      assert.equal(hits,0,'модель звернулася в мережу')
    }finally{outside.close()}
    await p.file('modelFile',file('bad.glb','не модель'));await settled('/Не вдалося прочитати модель/')
    // Невдалий файл не прибирає попередню модель.
    assert.equal(await p.run("document.querySelector('#modelName').textContent"),'Моя модель.gltf')
    await p.click('back');assert.equal(await p.run("document.querySelector('#modelStudio').hidden+' '+document.querySelector('#start').hidden"),'true false')
    assert.deepEqual(p.errors,[])
    assert.equal((await fetch(origin+'/model/..%2f..')).status,500)
    assert.equal((await fetch(origin+'/model/axe/99')).status,404)
    assert.equal((await fetch(origin+'/mod-model',{method:'POST',headers:{origin:'https://example.com'},body:'x'})).status,404)
    assert.equal((await fetch(origin+'/vendor/three/../../.env')).status,404)
  })
})
