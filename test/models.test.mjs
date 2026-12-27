// 3D-перегляд у справжньому браузері. Окремо від редактора: малювання без відеокарти забирає час у збірок.
import {describe,test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createServer} from 'node:http'
import path from 'node:path'
import {missing,startEditor,vrm} from './helpers.mjs'

describe('3D-перегляд',{skip:missing,timeout:240000},()=>{
  let editor,dir,origin,page
  before(async()=>{editor=await startEditor();({dir,origin,page}=editor)})
  after(()=>editor?.close())

  test('3D-перегляд показує героя та власну модель і не звертається в мережу',async()=>{
    const p=await page('models')
    const settled=(text,timeout)=>p.see("(s=>"+text+".test(s)&&s)(document.querySelector('#modelStatus').textContent)",timeout)
    await p.click('openSkills');await p.click('hero-axe');await p.click('tabModel')
    await settled('/Готово/',60000)
    const info=()=>p.run("document.querySelector('#modelInfo').textContent")
    assert.match(await info(),/Трикутників: [1-9]\d{3}.*анімацій: [1-9]\d/)
    // Без підлоги на знімку лишається тільки сам герой.
    await p.run("document.querySelector('#modelGrid').click()")
    // Нове тіло ставлять у початковій позі, а річ видно в русі.
    assert.equal(await p.run("document.querySelector('#modelClip').value"),'')
    await p.run("(e=>{e.value=[...e.options].find(o=>o.textContent==='idle').value;e.dispatchEvent(new Event('change'))})(document.querySelector('#modelClip'))")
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
    // Після чужого файла вкладка повертає самого героя.
    await p.click('tabModel');await p.see("document.querySelector('#modelName').textContent==='Axe'",60000)
    await p.click('tabIcons');assert.equal(await p.run("document.querySelector('#modelStudio').hidden+' '+document.querySelector('#editor').hidden"),'true false')
    await p.click('back');await p.see("!document.querySelector('#heroPicker').hidden")
    assert.deepEqual(p.errors,[])
    assert.equal((await fetch(origin+'/model/..%2f..')).status,500)
    assert.equal((await fetch(origin+'/model/axe/99')).status,404)
    assert.equal((await fetch(origin+'/mod-model',{method:'POST',headers:{origin:'https://example.com'},body:'x'})).status,404)
    assert.equal((await fetch(origin+'/vendor/three/../../.env')).status,404)
  })

  test('майстерня додає фігуру й власну модель, ховає оригінал і складає деталь у VPK',async()=>{
    const p=await page('workshop')
    const status=(text,timeout)=>p.see(text+".test(document.querySelector('#modelStatus').textContent)",timeout)
    const value=(id,v)=>p.run("(e=>{e.value="+JSON.stringify(v)+";e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))})(document.querySelector('#"+id+"'))")
    const get=id=>p.run("document.querySelector('#"+id+"').value")
    const rows=()=>p.run("[...document.querySelectorAll('#workList .layerRow>button:first-child')].map(b=>b.textContent).join()")
    const hero=async()=>{
      await p.click('openSkills');await p.click('hero-axe');await p.click('tabModel');await status('/Готово/',60000)
      await p.see("!document.querySelector('#workPanel').hidden")
    }
    await hero()
    await p.click('modeItem')
    assert.equal(await get('modelPart'),'models/heroes/axe/axe_weapon.vmdl_c')
    await p.click('workSave');await status('/сховай оригінал/')
    await value('modelClip','')
    await p.run("document.querySelector('[data-shape=box]').click()")
    await p.see("!document.querySelector('#workProps').hidden")
    assert.equal(await rows(),'Оригінальна деталь,Куб')

    // Стрілка під мишею рухає куб, а камера в цей час стоїть.
    const box=await p.run("(b=>[b.x+b.width/2,b.y+b.height/2])(document.querySelector('#modelCanvas').getBoundingClientRect())"),place=async()=>[await get('moveX'),await get('moveY'),await get('moveZ')].join()
    const before=await place()
    let moved=false
    for(let r=0;r<=160&&!moved;r+=20)for(let a=0;a<(r?12:1)&&!moved;a++){
      const x=box[0]+r*Math.cos(a*Math.PI/6),y=box[1]+r*Math.sin(a*Math.PI/6)
      await p.mouse('mouseMoved',x,y);await p.mouse('mousePressed',x,y);await p.mouse('mouseMoved',x+15,y+15);await p.mouse('mouseMoved',x+30,y+20)
      moved=await place()!==before
      if(!moved)await p.mouse('mouseMoved',x+6,y)
      await p.mouse('mouseReleased',x+(moved?30:6),y+(moved?20:0))
    }
    assert.ok(moved,'стрілки не рухають куб')
    await p.click('workUndo');await p.see("!document.querySelector('#workRedo').disabled");assert.equal(await place(),before)
    await p.click('workRedo');await p.see("document.querySelector('#workRedo').disabled");assert.notEqual(await place(),before)

    for(const [id,v] of [['moveX','10'],['moveY','20'],['moveZ','30'],['turnX','0'],['turnY','0'],['turnZ','90'],['sizeX','40'],['sizeY','60'],['sizeZ','80'],['workColor','#ff0000'],['workGlow','50']])await value(id,v)
    await p.click('workCopy');await p.see("document.querySelectorAll('#workList .layerRow').length===3")
    await p.run("document.querySelector('#workList .layerRow:last-child .eye').click()");await p.see("document.querySelectorAll('#workList .layerRow').length===2")
    await p.click('hideOriginal')

    // Власна модель: трикутник, перенесений і збільшений вузлом сцени.
    const bin=Buffer.alloc(36);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>bin.writeFloatLE(v,i*4))
    const file=path.join(dir,'Мій меч.gltf')
    fs.writeFileSync(file,JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,scale:[2,2,2],translation:[5,0,0]}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
      accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],bufferViews:[{buffer:0,byteLength:36}],buffers:[{uri:'data:application/octet-stream;base64,'+bin.toString('base64'),byteLength:36}]}))
    await p.file('addModelFile',file);await status('/Модель додано/')
    assert.equal(await rows(),'Оригінальна деталь,Куб,Мій меч')
    await p.click('workSave');await status('/Деталь додано/')

    const check=files=>{
      const names=[...files.keys()]
      assert.ok(names.includes('models/heroes/axe/axe_weapon.vmdl_c'))
      assert.equal(names.filter(n=>/^materials\/dotacraft\/heroes_axe_axe_weapon\/m\d\.vmat_c$/.test(n)).length,2)
      assert.ok(names.every(n=>n==='models/heroes/axe/axe_weapon.vmdl_c'||n.startsWith('materials/dotacraft/heroes_axe_axe_weapon/')),names.join())
    }
    // Після перезавантаження сцена й мод на місці.
    await p.reload();await hero()
    assert.equal(await rows(),'Оригінальна деталь,Куб,Мій меч');assert.equal(await p.run("document.querySelector('#hideOriginal').checked"),true)
    const built=await p.build();check(built)
    // Готову модель читає сам редактор: куб стоїть там, де його поставили.
    const saved=await p.run("new Promise(ok=>{const r=indexedDB.open('ItemTint');r.onsuccess=()=>{const db=r.result,s=db.objectStoreNames[0],g=db.transaction(s).objectStore(s).get('models');g.onsuccess=()=>ok(g.result)}})")
    const part=saved['models/heroes/axe/axe_weapon.vmdl_c'],b=Buffer.from(part.build.meshes[0].position,'base64'),points=Array.from({length:b.length/12},(_,i)=>[0,4,8].map(k=>b.readFloatLE(i*12+k)))
    const range=k=>[Math.min(...points.map(q=>q[k])),Math.max(...points.map(q=>q[k]))].map(v=>+v.toFixed(3)+0)
    // Поворот на 90° навколо Z міняє місцями ширину й висоту.
    assert.deepEqual([range(0),range(1),range(2)],[[-.2,.4],[0,.4],[-.1,.7]])
    assert.equal(part.build.meshes[0].glow,.5);assert.equal(part.build.bone,'axe_1')

    const bad=await fetch(origin+'/build',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({$models:[{...part.build,file:'models/heroes/axe/axe.vmdl_c'}]})})
    assert.equal(bad.status,500);assert.match(await bad.text(),/не можна замінити/)
    await p.run("window.confirm=()=>true")
    await p.click('workForget');await status('/Повернуто оригінал/')
    assert.equal(await rows(),'Оригінальна деталь');assert.equal(await p.run("document.querySelector('#hideOriginal').checked"),false)
    assert.deepEqual(p.errors,[])
  })

  test('власна модель стає замість цілого героя і рухається на його кістках',async()=>{
    const p=await page('whole'),body='models/heroes/axe/axe.vmdl_c'
    const status=text=>p.see(text+".test(document.querySelector('#modelStatus').textContent)",60000)
    const stored=()=>p.run("new Promise(ok=>{const r=indexedDB.open('ItemTint');r.onsuccess=()=>{r.result.transaction('project').objectStore('project').get('models').onsuccess=e=>ok(e.target.result)}})")
    const hero=async()=>{await p.click('openSkills');await p.click('hero-axe');await p.click('tabModel');await status('/Готово/');await p.see("!document.querySelector('#workPanel').hidden")}
    await hero()
    assert.equal(await p.run("document.querySelector('#modeHero').classList.contains('active')"),true)
    await p.click('workSave');await status('/Спершу додай/')
    await p.file('addModelFile','examples/probnyi-robot.glb');await status('/Модель додано/')
    await p.click('workTry');await p.see("/Назад до правки/.test(document.querySelector('#workTry').textContent)")
    await p.click('workTry');await p.see("/Перевірити в русі/.test(document.querySelector('#workTry').textContent)")
    await p.click('workSave');await status('/Героя замінено/')
    const {build,bend}=(await stored())[body],bytes=s=>new Uint8Array(Buffer.from(s,'base64')).buffer
    assert.equal(bend,true);assert.equal(build.hero,'axe');assert.ok(build.names.length>50)
    let top=-9,floor=9
    const used=new Set()
    for(const m of build.meshes){
      const at=new Float32Array(bytes(m.position)),w=new Float32Array(bytes(m.weights)),j=new Uint16Array(bytes(m.joints))
      assert.equal(w.length,at.length/3*4);assert.equal(j.length,w.length)
      for(let i=0;i<w.length;i+=4)assert.ok(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<1e-4,'сума ваг')
      for(let i=1;i<at.length;i+=3){top=Math.max(top,at[i]);floor=Math.min(floor,at[i])}
      j.forEach((n,i)=>{if(w[i]>.3)used.add(build.names[n])})
    }
    // Голова робота на голові, ноги на ногах.
    for(const bone of ['head','spine2','knee_L','knee_R'])assert.ok(used.has(bone),bone+' не використано: '+[...used])
    assert.ok(top-floor>1.5,'зріст '+(top-floor))

    await p.reload();await hero()
    assert.match(await p.run("document.querySelector('#workList').textContent"),/probnyi-robot/)
    const files=[...(await p.build()).keys()]
    for(const f of ['axe_weapon','axe_armor','axe_ponytail','axe_belt'])assert.ok(files.includes('models/heroes/axe/'+f+'.vmdl_c'),f)
    // Модель тіла з анімаціями лишається Valve, невидимим стає лише її матеріал.
    assert.ok(!files.includes(body));assert.ok(files.includes('materials/models/heroes/axe/axe_body_color.vmat_c'))
    assert.ok(files.some(f=>/^materials\/dotacraft\/hero_axe\/m0\.vmat_c$/.test(f)))
    assert.ok(files.every(f=>!f.startsWith('materials/default/')),files.join())
    assert.deepEqual(p.errors,[])
  })

  test('готовий аніме-скін стає на кістки Хускара з власними вагами, прозорістю та його зброєю',async()=>{
    const p=await page('anime'),body='models/heroes/huskar/huskar.vmdl_c'
    const status=text=>p.see(text+".test(document.querySelector('#modelStatus').textContent)",60000)
    await p.click('openSkills');await p.click('hero-huskar');await p.click('tabModel');await status('/Готово/')
    await p.see("!document.querySelector('#workPanel').hidden");await p.click('addAnime');await status('/сама стала на кістки/')
    assert.equal(await p.run("document.querySelector('#modelKeep').checked"),true)
    await p.click('workSave');await status('/Героя замінено/')
    const {build,objects}=(await p.run("new Promise(ok=>{const r=indexedDB.open('ItemTint');r.onsuccess=()=>{r.result.transaction('project').objectStore('project').get('models').onsuccess=e=>ok(e.target.result)}})"))[body]
    // Модель зроблено під цей скелет, тож її не можна ні зсувати, ні масштабувати.
    assert.deepEqual(objects[0].matrix,[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
    assert.equal(build.keep,true);assert.ok(build.meshes.some(m=>m.mask)&&build.meshes.some(m=>!m.mask)&&build.meshes.some(m=>m.two))
    const used=new Set()
    for(const m of build.meshes){
      const w=Buffer.from(m.weights,'base64'),j=Buffer.from(m.joints,'base64')
      for(let i=0;i<w.length/4;i++)if(w.readFloatLE(i*4)>.5)used.add(build.names[j.readUInt16LE(i*2)])
    }
    for(const bone of ['Head_1','wrist_L','wrist_R','index_1_L','knee_L','ankle_R'])assert.ok(used.has(bone),bone)
    const files=[...(await p.build()).keys()]
    for(const n of ['helmet','shoulder','bracer'])assert.ok(files.includes('models/heroes/huskar/huskar_'+n+'.vmdl_c'),n)
    for(const n of ['spear','dagger'])assert.ok(!files.includes('models/heroes/huskar/huskar_'+n+'.vmdl_c'),n)
    assert.deepEqual(p.errors,[])
  })
  test('готовий скін Інвокера з кістками Biped стає на місце героя і складається у VPK',async()=>{
    const p=await page('maiden'),status=text=>p.see(text+".test(document.querySelector('#modelStatus').textContent)",60000)
    await p.click('openSkills');await p.click('hero-invoker');await p.click('tabModel');await status('/Готово/')
    await p.see("!document.querySelector('#workPanel').hidden");await p.click('addAnime');await status('/сама стала на кістки/')
    await p.click('workSave');await status('/Героя замінено/')
    const files=[...(await p.build()).keys()]
    assert.ok(files.includes('models/heroes/invoker/invoker_cape.vmdl_c')||files.includes('models/heroes/invoker/invoker_head.vmdl_c'))
    assert.ok(files.some(f=>f.startsWith('materials/dotacraft/hero_invoker/')));assert.deepEqual(p.errors,[])
  })
  test('модель .vrm сама стає на кістки героя, а для несхожого героя редактор це пояснює',async()=>{
    const p=await page('vrm'),file=path.join(dir,'human.vrm');fs.writeFileSync(file,vrm())
    const status=text=>p.see(text+".test(document.querySelector('#modelStatus').textContent)",60000)
    await p.click('openSkills');await p.click('hero-axe');await p.click('tabModel');await status('/Готово/')
    await p.see("!document.querySelector('#workPanel').hidden");await p.file('addModelFile',file);await status('/сама стала на кістки/')
    await p.click('workSave');await status('/Героя замінено/')
    const {build,objects}=(await p.run("new Promise(ok=>{const r=indexedDB.open('ItemTint');r.onsuccess=()=>{r.result.transaction('project').objectStore('project').get('models').onsuccess=e=>ok(e.target.result)}})"))['models/heroes/axe/axe.vmdl_c']
    assert.deepEqual(objects[0].matrix,[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
    const used=new Set(build.meshes.flatMap(m=>{const j=Buffer.from(m.joints,'base64');return Array.from({length:j.length/8},(_,i)=>build.names[j.readUInt16LE(i*8)])}))
    for(const bone of ['wrist_L','wrist_R','knee_L','ankle_R'])assert.ok([...used].some(n=>n.toLowerCase()===bone.toLowerCase()),bone)
    await p.click('hero-viper');await p.click('tabModel');await status('/Готово/');await p.see("!document.querySelector('#workPanel').hidden")
    await p.file('addModelFile',file);await status('/не схожий на людину/')
    assert.deepEqual(p.errors,[])
  })
})
