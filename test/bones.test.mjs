// Редактор кісток і форми. Потребує Dota 2, Source2Viewer і Chrome.
import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {startEditor,dota} from './helpers.mjs'

const gif='R0lGODlhCAAIAPf/MQAA/fwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAAD/ACH/C05FVFNDQVBFMi4wAwEAAAAh+QQEFAAfACwAAAAACAAIAAAIDwADCBxIsKDBgwgTKkwYEAAh+QQFFAD/ACwAAAAACAAIAAAIDwABCBxIsKDBgwgTKkwYEAA7'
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

test('кріпи й Рошан мають свій розділ, а мегакріп змінюється разом зі звичайним',{skip:!dota&&'немає Dota 2',timeout:150000},async()=>{
  const p=await editor.page('creeps'),status=(re,ms=60000)=>p.see(`${re}.test(document.querySelector('#modelStatus').textContent)`,ms)
  await p.click('openCreeps');await p.see("/Рошан/.test(document.querySelector('#modelName').textContent)&&!document.querySelector('#workPanel').hidden",60000)
  assert.equal(await p.run("document.querySelector('#modelWho').options.length"),8)
  for(const [i,name] of [[0,'Рошан'],[2,'Кріп Світла, ближній бій'],[5,'Кріп Темряви, дальній бій']]){
    if(i)await p.run(`(e=>{e.selectedIndex=${i};e.dispatchEvent(new Event('change'))})(document.querySelector('#modelWho'))`)
    await p.see(`document.querySelector('#modelName').textContent.includes(${JSON.stringify(name)})&&!document.querySelector('#workPanel').hidden&&/Готово/.test(document.querySelector('#modelStatus').textContent)`,60000)
    await p.run("document.querySelector('[data-shape=box]').click()");await p.see("document.querySelectorAll('#workList .layerRow').length===2")
    await p.click('workSave');await status('/Істоту замінено/')
  }
  const files=await p.build(),lane='models/creeps/lane_creeps/'
  for(const f of ['models/creeps/roshan/roshan',...['radiant_melee','radiant_melee_mega','radiant_flagbearer','radiant_flagbearer_mega'].map(n=>lane+'creep_radiant_melee/'+n),lane+'creep_bad_ranged/lane_dire_ranged',lane+'creep_bad_ranged/lane_dire_ranged_mega'])assert.ok(files.has(f+'.vmdl_c'),f)
  assert.deepEqual(p.errors,[])
})

test('карта: пора року, картинка на річці, вежі, база й кур’єр ідуть у мод і переживають перезавантаження',{skip:!dota&&'немає Dota 2',timeout:240000},async()=>{
  const p=await editor.page('world'),is=(files,f)=>assert.ok(files.has(f),f)
  const tab=name=>p.run(`document.querySelector('[data-tab=${name}]').click()`),active=()=>p.run("document.querySelector('#mapTabs .active').dataset.tab")
  const season=(row,name)=>p.run(`[...document.querySelectorAll('#${row}Seasons button')].find(b=>b.textContent===${JSON.stringify(name)}).click()`)
  const cube=async()=>{
    await p.see("!document.querySelector('#modelStudio').hidden&&!document.querySelector('#workPanel').hidden&&/Готово/.test(document.querySelector('#modelStatus').textContent)",60000)
    await p.run("document.querySelector('[data-shape=box]').click()");await p.see("document.querySelectorAll('#workList .layerRow').length===2")
    await p.click('workSave');await p.see("/Істоту замінено/.test(document.querySelector('#modelStatus').textContent)")
  }
  await p.click('openCourier');await cube();await p.click('back');await p.see("!document.querySelector('#start').hidden")
  await p.click('openMap');await p.see("document.querySelector('#mapCanvas').width===1024&&!!document.querySelector('#mapCanvas').onclick",20000)
  await tab('season');await p.see("!document.querySelector('#seasonBox').hidden")
  await season('ground','Зима');await p.see("document.querySelector('#groundSeasons [aria-pressed=true]').textContent==='Зима'")
  await season('trees','Осінь');await p.see("document.querySelector('#treesSeasons [aria-pressed=true]').textContent==='Осінь'")
  // З гіфки береться перший кадр, і редактор про це каже.
  await p.run(`(f=>{const d=new DataTransfer();d.items.add(new File([Uint8Array.from(atob('${gif}'),c=>c.charCodeAt(0))],'a.gif',{type:'image/gif'}));f.files=d.files;f.dispatchEvent(new Event('change'))})(document.querySelector('#riverFile'))`)
  await p.see("!document.querySelector('#riverClear').hidden",20000)
  await p.see("/перший кадр/.test(document.querySelector('#mapStatus').textContent)")
  // Клік по самій карті відкриває вкладку того, що під мишкою.
  const hit=async(x,y,name)=>{await p.run(`(c=>{const r=c.getBoundingClientRect();c.onclick({clientX:r.x+r.width*${x},clientY:r.y+r.height*${y}})})(document.querySelector('#mapCanvas'))`);assert.equal(await active(),name)}
  await hit(.37,.43,'river');await hit((-3008+9472)/18944,(9472+2744)/18944,'towers');await cube()
  assert.equal(await p.run("document.querySelector('#modelWho').value"),'world-radiant_tower002')
  await tab('river');await p.see("!document.querySelector('#mapStudio').hidden");await hit((5528+9472)/18944,(9472-5000)/18944,'bases')
  await p.see("/Темряви/.test(document.querySelector('#modelName').textContent)",60000);await cube()
  await tab('trees');await p.see("/Дерева Світла/.test(document.querySelector('#modelName').textContent)",60000)
  await p.run("(e=>{e.selectedIndex=1;e.dispatchEvent(new Event('change'))})(document.querySelector('#modelWho'))");await p.see("/Дерева Темряви/.test(document.querySelector('#modelName').textContent)",60000);await cube()
  await p.click('back');await p.see("document.querySelector('#mapBar').hidden&&!document.querySelector('#start').hidden")
  await p.reload();await p.click('openMap');await p.see("!document.querySelector('#riverClear').hidden")
  const files=await p.build()
  for(const f of ['materials/blends/mod_radiant_000.vmat_c','materials/water/water_generic_000.vmat_c','models/props_gameplay/donkey.vmdl_c','models/props_structures/dire_ancient_base001.vmdl_c',
    'models/props_structures/radiant_tower002.vmdl_c','models/props_structures/default/radiant_tower002_dest_lvl1.vmdl_c','models/props_structures/default/radiant_tower002_dest_lvl2.vmdl_c'])is(files,f)
  assert.ok(!files.has('models/props_structures/dire_tower002.vmdl_c'))
  assert.ok([...files].some(([f,data])=>/^materials\/dotacraft\/river\/picture_color.*vtex_c$/.test(f)&&data.length>3e5))
  // Без власних хвиль вода в грі чорна.
  assert.ok([...files.keys()].some(f=>/^materials\/water\/.*normal.*vtex_c$/.test(f)))
  // Свої дерева Темряви важливіші за сезонні, і в усіх одна модель.
  for(const n of ['004','004b','007','008']){is(files,'models/props_tree/dire_tree'+n+'.vmdl_c');assert.ok(files.get('models/props_tree/dire_tree'+n+'.vmdl_c').includes('dotacraft/dire_tree004'),n)}
  assert.deepEqual(p.errors,[])
})
