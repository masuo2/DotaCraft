// Редактор кісток і форми. Потребує Dota 2, Source2Viewer і Chrome.
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {startEditor,dota} from './helpers.mjs'

let editor
before(async()=>{editor=await startEditor()},{timeout:200000})
after(async()=>{await editor?.close()})
const frame="document.querySelector('#bonesDialog iframe')"
async function openHuskar(name){
  const p=await editor.page(name),inside=code=>p.run(`${frame}.contentWindow.eval(${JSON.stringify(code)})`)
  const status=re=>p.see(`${re}.test(${frame}?.contentDocument.querySelector('#status')?.textContent)`,60000)
  await p.click('openSkills');await p.click('hero-huskar');await p.click('tabModel')
  await p.see("!document.querySelector('#workPanel').hidden",60000);await p.click('addAnime')
  await p.see("/сама стала на кістки/.test(document.querySelector('#modelStatus').textContent)",60000)
  await p.click('openBones');await status('/Готово/')
  // Мишка в межах кадру: він займає все вікно.
  const at=async()=>p.run(`(r=>[r.x+r.width/2,r.y+r.height/2])(${frame}.contentDocument.querySelector('#canvas').getBoundingClientRect())`)
  const drag=async(dx,dy)=>{const [x,y]=await at();await p.mouse('mouseMoved',x,y);await inside('new Promise(r=>setTimeout(r,120))');await p.mouse('mousePressed',x,y);for(let i=1;i<5;i++){await p.mouse('mouseMoved',x+dx*i/4,y+dy*i/4);await inside('new Promise(r=>setTimeout(r,60))')}await p.mouse('mouseReleased',x+dx,y+dy);await inside('new Promise(r=>setTimeout(r,120))')}
  const press=s=>inside(`document.querySelector(${JSON.stringify(s)}).click()`)
  const can=id=>inside(`!document.getElementById('${id}').disabled`)
  return {p,inside,status,drag,press,can}
}
// Читає .glb, який редактор повертає майстерні.
const take=`(async()=>{const wait=new Promise(ok=>addEventListener('message',e=>{if(e.data.type==='bones-done')ok(e.data.buffer)})),page=${frame}.contentDocument
  page.getElementById('done').click();const late=new Promise((_,no)=>setTimeout(()=>no(Error(page.getElementById('status').textContent)),20000))
  const b=new Uint8Array(await Promise.race([wait,late]));let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)})()`
const parse=text=>{const b=Buffer.from(text,'base64');return JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))}

test('редактор кісток',{skip:!dota&&'немає Dota 2',concurrency:3},async t=>{
  await Promise.all([
    t.test('кістку видно, вона вибирається, повертається і перейменовується',async()=>{
      const {p,inside,press,can,drag}=await openHuskar('pose')
      assert.ok(await inside("document.querySelectorAll('#boneList button').length")>40)
      await press('[data-mode=pose]');await drag(0,0)
      assert.equal(await inside("document.getElementById('chosen').hidden"),false,'клік по моделі має вибрати кістку')
      assert.match(await inside("document.getElementById('boneInfo').textContent"),/Рухає вершин: [1-9]/)
      const set=(id,v)=>inside(`(e=>{e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change'))})(document.getElementById('${id}'))`)
      await set('rx',30);assert.ok(await can('undo'));assert.equal(Number(await inside("document.getElementById('rx').value")),30)
      await press('#undo');assert.equal(Number(await inside("document.getElementById('rx').value")),0)
      await press('#redo');assert.equal(Number(await inside("document.getElementById('rx').value")),30)
      await press('#resetPose');assert.equal(Number(await inside("document.getElementById('rx').value")),0)
      const old=await inside("document.getElementById('boneName').value")
      await set('boneName','моя_кістка');assert.ok(await inside("[...document.querySelectorAll('#boneList button')].some(b=>b.textContent==='моя_кістка')"))
      await press('#undo');assert.ok(await inside(`[...document.querySelectorAll('#boneList button')].some(b=>b.textContent===${JSON.stringify(old)})`))
      assert.deepEqual(p.errors,[])
    }),
    t.test('форма, ваги й частини змінюються та скасовуються, а модель вертається в майстерню',async()=>{
      const {p,inside,press,can,drag}=await openHuskar('shape')
      await press('[data-mode=shape]')
      for(const kind of ['grab','grow','press','smooth']){
        await press(`[data-brush=${kind}]`);await drag(25,10);assert.ok(await can('undo'),kind);await press('#undo');assert.equal(await can('undo'),false,kind)
      }
      await press('[data-brush=grow]');await drag(25,10)
      await press('[data-mode=weights]');await inside("[...document.querySelectorAll('#boneList button')].find(b=>/head/i.test(b.textContent)).click()")
      const info=()=>inside("document.getElementById('boneInfo').textContent")
      const before=await info();await press('[data-paint=add]');for(let i=0;i<3;i++)await drag(20,0);assert.notEqual(await info(),before)
      await press('[data-mode=parts]');const count=await inside("document.querySelectorAll('.part').length")
      if(count>1){await press('.part button');await press('#remove');assert.equal(await inside("document.querySelectorAll('.part').length"),count-1);await press('#undo');assert.equal(await inside("document.querySelectorAll('.part').length"),count)}
      const json=parse(await p.run(take))
      assert.ok(json.skins.length&&json.nodes.some(n=>/^thigh_L$/i.test(n.name)),'кістки мають зберегти назви')
      await p.see("/сама стала на кістки/.test(document.querySelector('#modelStatus').textContent)",60000)
      assert.equal(await p.run("document.querySelector('#bonesDialog').open"),false)
      assert.equal(await p.run("document.querySelectorAll('#workList .layerRow').length"),2,'нова версія має замінити стару')
      assert.deepEqual(p.errors,[])
    }),
    t.test('у модель без кісток можна додати скелет, і вона сама стане на героя',async()=>{
      const {p,inside,press,status}=await openHuskar('skeleton')
      const count=()=>inside("document.querySelectorAll('#boneList button').length")
      // Людина з трьох коробок без жодної кістки.
      await inside(`(async()=>{const THREE=await import('three'),{GLTFExporter}=await import('/vendor/three/exporters/GLTFExporter.js'),s=new THREE.Scene(),box=(w,h,d,x,y)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d,12,12,2),new THREE.MeshStandardMaterial());m.position.set(x,y,0);s.add(m)}
        box(.3,.9,.2,0,1.25);box(1.5,.1,.1,0,1.45);box(.12,.85,.15,.1,.425);box(.12,.85,.15,-.1,.425)
        const b=await new GLTFExporter().parseAsync(s,{binary:true}),d=new DataTransfer();d.items.add(new File([b],'boxes.glb'));const f=document.getElementById('file');f.files=d.files;f.dispatchEvent(new Event('change'))})()`)
      await status('/немає кісток/');assert.equal(await count(),0)
      await press('[data-mode=joints]');await press('#human');assert.equal(await count(),22)
      await press('#undo');assert.equal(await count(),0);await press('#redo');assert.equal(await count(),22)
      const pick=name=>inside(`[...document.querySelectorAll('#boneList button')].find(b=>b.textContent===${JSON.stringify(name)}).click()`)
      await pick('mixamorigLeftHand');await press('#addBone');assert.equal(await count(),23)
      await press('#mirrorBone');assert.equal(await count(),24);assert.ok(await inside("[...document.querySelectorAll('#boneList button')].some(b=>b.textContent==='bone_R')"))
      await pick('bone_R');await press('#dropBone');assert.equal(await count(),23)
      await pick('mixamorigLeftArm');await press('#splitBone');assert.equal(await count(),24);await press('#undo');assert.equal(await count(),23)
      await press('#autoWeights');await pick('mixamorigLeftArm');assert.match(await inside("document.getElementById('boneInfo').textContent"),/Рухає вершин: [1-9]/)
      const json=parse(await p.run(take));assert.equal(json.skins[0].joints.length,23)
      await p.see("/сама стала на кістки/.test(document.querySelector('#modelStatus').textContent)",60000)
      assert.deepEqual(p.errors,[])
    })
  ])
})

test('істоту героя можна замінити й зібрати в мод',{skip:!dota&&'немає Dota 2',timeout:100000},async()=>{
  const p=await editor.page('creature'),status=(re,ms=60000)=>p.see(`${re}.test(document.querySelector('#modelStatus').textContent)`,ms)
  await p.click('openSkills');await p.click('hero-broodmother');await p.click('tabModel');await p.see("!document.querySelector('#workPanel').hidden",60000)
  await p.run("(e=>{e.selectedIndex=1;e.dispatchEvent(new Event('change'))})(document.querySelector('#modelWho'))")
  await p.see("/Павучки/.test(document.querySelector('#modelName').textContent)&&!document.querySelector('#workPanel').hidden",60000)
  await p.run("document.querySelector('[data-shape=box]').click()");await p.see("document.querySelectorAll('#workList .layerRow').length===2")
  await p.click('workSave');await status('/Істоту замінено/')
  const files=await p.build()
  assert.ok(files.has('models/heroes/broodmother/spiderling.vmdl_c'));assert.ok([...files.keys()].some(f=>f.startsWith('materials/dotacraft/')))
  assert.ok(![...files.keys()].some(f=>/broodmother\/broodmother/.test(f)),'сама Бруда має лишитися')
  assert.deepEqual(p.errors,[])
})

test('світ Доти: пора року, річка, свій кур’єр і дерева йдуть у мод і переживають перезавантаження',{skip:!dota&&'немає Dota 2',timeout:200000},async()=>{
  const p=await editor.page('world'),pick=(id,v)=>p.run(`(e=>{e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change'))})(document.querySelector('#${id}'))`)
  const model=async i=>{
    await p.run(`document.querySelectorAll('#worldModels button')[${i}].click()`)
    await p.see("!document.querySelector('#workPanel').hidden&&/Готово/.test(document.querySelector('#modelStatus').textContent)",60000)
    await p.run("document.querySelector('[data-shape=box]').click()");await p.see("document.querySelectorAll('#workList .layerRow').length===2")
    await p.click('workSave');await p.see("/Істоту замінено/.test(document.querySelector('#modelStatus').textContent)")
    await p.click('back');await p.see("!document.querySelector('#worldStudio').hidden")
  }
  await p.click('openWorld');await pick('worldGround','winter');await p.see("/Додано/.test(document.querySelector('#worldStatus').textContent)")
  await pick('worldTrees','winter');await p.run("document.querySelectorAll('#riverPresets button')[2].click()");await p.see("document.querySelector('#riverOn').checked")
  await model(0);await model(6)
  await p.reload();await p.click('openWorld')
  assert.equal(await p.run("[...document.querySelectorAll('#worldGround,#worldTrees,#riverColor')].map(e=>e.value).join()"),'winter,winter,#7a3cff')
  const files=await p.build(),is=f=>assert.ok(files.has(f),f)
  for(const f of ['materials/blends/mod_radiant_000.vmat_c','materials/water/water_generic_000.vmat_c','models/props_gameplay/donkey.vmdl_c','models/props_tree/tree_oak_01.vmdl_c'])is(f)
  // Свої дерева Темряви важливіші за сезонні, і в усіх одна модель.
  for(const n of ['004','004b','007','008']){is('models/props_tree/dire_tree'+n+'.vmdl_c');assert.ok(files.get('models/props_tree/dire_tree'+n+'.vmdl_c').includes('dotacraft/dire_tree004'),n)}
  assert.deepEqual(p.errors,[])
})
