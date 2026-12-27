// Світ Доти, колір ефектів, бібліотека, встановлення в гру, поза й фізика. Усі дані штучні, справжня гра не потрібна.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {crc32,deflateRawSync,deflateSync,inflateSync} from 'node:zlib'
import {hsv,isColor,parse,recolor,shade} from '../effects.mjs'
import {listVpk} from '../particles.mjs'
import {fillPng,landPlan,paintRiver,pictureRiver,readWorld,riverFiles,treePlan} from '../world.mjs'
import {buildings,kindOf,spot} from '../map.mjs'
import {skinLibrary,skins,unzipModel} from '../library.mjs'
import {gameLanguage,installer} from '../install.mjs'
import {latest,newer} from '../update.mjs'
import {addSway,clothChain,orderMoves,readSway,writeKv} from '../forge.mjs'
import {straighten} from '../fit.mjs'
import {findChains} from '../sway.mjs'
import {creatures} from '../creatures.mjs'
import {pack} from '../vpk.mjs'
import {human} from './helpers.mjs'

const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dotacraft-extras-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));return dir}
const serve=async(t,answer)=>{const s=createServer(answer);await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close());return 'http://127.0.0.1:'+s.address().port}

test('колір ефектів міняє відтінок, а сіре й множники лишає',()=>{
  const purple=parse('#a040ff')
  assert.deepEqual(shade([200,200,200],purple),[200,200,200])
  assert.ok(Math.abs(hsv(shade([255,60,0],purple))[0]-hsv(purple)[0])<3)
  const text='m_ColorMin = [ 255, 60, 0, 128 ]\nm_vecColorScale = [ 255, 0, 0 ]\nm_ConstantColor = [ 90, 90, 90, 255 ]\nm_flRadius = 5'
  const made=recolor(text,purple)
  assert.equal(made.changed,1);assert.match(made.text,/m_ColorMin = \[ \d+, \d+, \d+, 128 \]/)
  assert.ok(made.text.includes('m_vecColorScale = [ 255, 0, 0 ]')&&made.text.includes('m_ConstantColor = [ 90, 90, 90, 255 ]'))
  assert.ok(isColor('#12abEF'));for(const v of ['red','#12345','#1234567',5,null])assert.ok(!isColor(v))
})

test('список файлів VPK збігається з тим, що в ньому лежить',t=>{
  const file=path.join(temp(t),'a.vpk'),names=['models/a/b.vmdl_c','particles/x.vpcf_c']
  fs.writeFileSync(file,pack(names.map((n,i)=>[n,Buffer.alloc(9,i)])))
  assert.deepEqual(listVpk(file,()=>true).sort(),names);assert.deepEqual(listVpk(file,f=>f.endsWith('.vpcf_c')),[names[1]])
  fs.writeFileSync(file,Buffer.alloc(40));assert.throws(()=>listVpk(file,()=>true),/файли гри/)
})

test('ландшафт підміняє землю й дерева лише наявними файлами',()=>{
  const all=['blends/mod_radiant_000','blends/mod_dire_000','blends/mod_radiant_path_000','blends/mod_radiant_path_destruction_000','blends/mod_radiant_autumn_000','blends/mod_radiant_winter_000','blends/mod_dire_winter_000','blends/mod_radiant_winter_path_000','nature/card_grass_default_001','nature/card_grass_winter_003','water/water_generic_000','water/water_econ_dota_blood','water/water_ice_generic_000_slope'].map(f=>'materials/'+f+'.vmat_c')
  const land=landPlan('winter',all),m=n=>'materials/blends/'+n+'.vmat_c'
  assert.equal(land.get(m('mod_radiant_000')),m('mod_radiant_winter_000'));assert.equal(land.get(m('mod_radiant_autumn_000')),m('mod_radiant_winter_000'))
  // Такого зимового шару немає, тому береться найближчий.
  assert.equal(land.get(m('mod_radiant_path_destruction_000')),m('mod_radiant_winter_path_000'))
  assert.equal(land.get('materials/nature/card_grass_default_001.vmat_c'),'materials/nature/card_grass_winter_003.vmat_c')
  for(const [to,from] of land){assert.notEqual(to,from);assert.ok(all.includes(to)&&all.includes(from));assert.ok(!to.includes('winter'))}
  const trees=['tree_oak_01','tree_oak_01_destruction','tree_oak_snow_01','tree_pine_01','tree_pine_01_heavysnow'].map(f=>'models/props_tree/'+f+'.vmdl_c'),plan=treePlan('winter',trees)
  assert.deepEqual([...plan],[[trees[0],trees[2]],[trees[3],trees[4]]])
  assert.deepEqual(riverFiles(all).map(f=>f.slice(16,-7)),['water_generic_000','water_ice_generic_000_slope'])
  assert.throws(()=>landPlan('місяць',all),/ландшафт/)
})

test('налаштування світу й колір річки перевіряються',()=>{
  assert.deepEqual(readWorld({ground:'winter',river:'#112233',other:1}),{ground:'winter',river:'#112233'})
  for(const v of [null,[],{ground:'../x'},{trees:'moon'},{river:'red'}])assert.throws(()=>readWorld(v),/ландшафт/)
  const keys=['g_vWaterFogColor','g_vRefractionTint','g_vLowEndSurfaceColor','g_vReflectionColor','g_vLowEndReflectionColor','g_flWaterDepth']
  const text='"Layer0"\n{\n'+keys.map(k=>'\t"'+k+'"\t"[1 1 1 1]"').join('\n')+'\n\t"Compiled Textures"\n\t{\n\t\t"g_tFlow"\t"a.vtex"\n\t}\n}'
  const made=paintRiver(text,'#ff0000')
  assert.match(made,/"g_vRefractionTint"\t"\[1\.000000 0\.000000 0\.000000 1\.000000\]"/);assert.ok(!made.includes('Compiled Textures'))
  assert.throws(()=>paintRiver('{}','#ff0000'),/файли гри/)
  const world=creatures.world;assert.equal(world.length,19);assert.equal(world.filter(c=>c.also?.length).length,8)
  assert.equal(new Set(world.flatMap(c=>[c.file,...c.also||[]])).size,5+8+4+6+2+16+18)
})

const chunk=(type,data)=>{const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(body.length+8);out.writeUInt32BE(data.length);body.copy(out,4);out.writeUInt32BE(crc32(body),body.length+4);return out}
const png=(w,h,dot,kind=0)=>{const raw=Buffer.alloc((w*4+1)*h),head=Buffer.alloc(13);for(let y=0;y<h;y++){raw[y*(w*4+1)]=kind;for(let x=0;x<w;x++)raw.set(dot(x,y),y*(w*4+1)+1+x*4)}
  head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=6;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])}
test('картинка для річки',()=>{
  const still=png(1024,1024,()=>[1,2,3,255]).toString('base64')
  assert.deepEqual(Object.keys(readWorld({picture:{image:still,size:1024,other:1}}).picture),['image','size'])
  for(const picture of [{image:png(256,4096,()=>[1,2,3,255]).toString('base64'),size:1024},{image:still,size:1},{image:'AAAA',size:1024},{image:still,size:'0;x'}])assert.throws(()=>readWorld({picture}),/картинка/)
  const dots=out=>[...inflateSync(out.subarray(out.indexOf('IDAT')+4))]
  // Фільтр Sub: 10, 10+5. Прозора точка стає кольором води.
  assert.deepEqual(dots(fillPng(png(2,1,x=>x?[5,0,0,1]:[10,20,30,254],1),[200,100,50])).slice(5),[15,20,30,255])
  assert.deepEqual(dots(fillPng(png(1,1,()=>[9,9,9,0]),[200,100,50])),[0,200,100,50,255])
  const made=pictureRiver('"Layer0"\n{\n\t"shader"\t"water_dota.vfx"\n\t"g_flBumpStrength"\t"3"\n}\n',{size:1000},'a.png')
  assert.match(made,/"g_flColorFlowUvScale"\t"235\.0000"/);assert.match(made,/"TextureColor"\t"a\.png"/);assert.equal(made.split('g_flBumpStrength').length,2)
})

test('карта розрізняє воду, ліс і землю, а будівлі стоять на своїх місцях',()=>{
  assert.deepEqual([kindOf(80,170,230),kindOf(40,60,25),kindOf(140,160,75),kindOf(3,3,3)],[1,2,3,0])
  assert.equal(buildings.length,24);const ids=new Set(creatures.world.map(c=>c.id))
  for(const b of buildings){assert.ok(ids.has(b.id),b.id);const [x,y]=spot(b.at,1);assert.ok(x>0&&x<1&&y>0&&y<1)}
  assert.deepEqual(spot([-9472,9472],100),[0,0])
})

const zip=(name,data,method=8)=>{
  const raw=method?deflateRawSync(data):data,n=Buffer.from(name),head=Buffer.alloc(30),dir=Buffer.alloc(46),end=Buffer.alloc(22)
  head.writeUInt32LE(0x04034b50);head.writeUInt16LE(n.length,26)
  dir.writeUInt32LE(0x02014b50);dir.writeUInt16LE(method,10);dir.writeUInt32LE(crc32(data),16);dir.writeUInt32LE(raw.length,20);dir.writeUInt32LE(data.length,24);dir.writeUInt16LE(n.length,28)
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,10);end.writeUInt32LE(46+n.length,12);end.writeUInt32LE(30+n.length+raw.length,16)
  return Buffer.concat([head,n,raw,dir,n,end])
}
test('бібліотека качає скін один раз і не приймає підмінений файл',async t=>{
  const model=Buffer.concat([Buffer.from('glTF'),Buffer.alloc(200,7)]),good=zip('a/model.vrm',model)
  assert.deepEqual(unzipModel(good),model);assert.deepEqual(unzipModel(zip('m.glb',model,0)),model)
  for(const b of [Buffer.alloc(50),zip('readme.txt',model),zip('m.vrm',Buffer.from('not a model'))])assert.throws(()=>unzipModel(b),/пошкоджений/)
  let asked=0
  const url=await serve(t,(q,r)=>{asked++;r.end(q.url==='/bad'?Buffer.alloc(good.length):good)}),dir=temp(t)
  const skin=(id,at)=>({id,name:id,file:id+'.vrm',url:url+at,size:good.length,sha256:createHash('sha256').update(good).digest('hex'),author:'a',license:'CC0',page:url})
  const shop=skinLibrary(dir,[skin('good','/good'),skin('bad','/bad')])
  await Promise.all([shop.get('good'),shop.get('good')]);await shop.get('good');assert.equal(asked,1)
  await assert.rejects(shop.get('bad'),/пошкодженим/);await assert.rejects(shop.get('no'),/немає/)
  assert.deepEqual(fs.readdirSync(dir),['good.vrm']);assert.deepEqual(shop.list().map(s=>s.ready),[true,false])
  for(const s of skins){assert.match(s.license,/^CC/);assert.ok(s.author&&s.page);assert.ok(fs.existsSync('examples/skins/'+s.id+'.webp'),s.id);if(s.url)assert.match(s.sha256,/^[0-9a-f]{64}$/)}
})

test('мод стає у вільне місце, а чужі файли лишаються',t=>{
  const game=temp(t),dir=path.join(game,'dota_testing');let open=false
  const mods=installer(game,{language:()=>'testing',isRunning:()=>open}),mod=n=>pack([['models/a.vmdl_c',Buffer.alloc(8,n)]])
  assert.throws(()=>mods.install(mod(1)),/немає папки/)
  fs.mkdirSync(dir);for(const n of ['02','03'])fs.writeFileSync(path.join(dir,'pak'+n+'_dir.vpk'),n==='02'?mod(9):'чуже')
  assert.throws(()=>mods.remove(),/немає/)
  assert.deepEqual(mods.install(mod(1)),{file:'pak04_dir.vpk',folder:'dota_testing',over:['pak02_dir.vpk']})
  assert.equal(mods.install(mod(2)).file,'pak04_dir.vpk');assert.equal(mods.status().installed,'pak04_dir.vpk')
  open=true;assert.throws(()=>mods.install(mod(3)),/закрий Dota 2/);assert.throws(()=>mods.remove(),/закрий Dota 2/);open=false
  // Файл замінила інша програма: він уже не наш.
  fs.writeFileSync(path.join(dir,'pak04_dir.vpk'),mod(5));assert.equal(mods.status().installed,'');assert.throws(()=>mods.remove(),/немає/)
  assert.equal(mods.install(mod(6)).file,'pak05_dir.vpk');mods.remove()
  assert.deepEqual(fs.readdirSync(dir).sort(),['pak02_dir.vpk','pak03_dir.vpk','pak04_dir.vpk'])
  assert.equal(fs.readFileSync(path.join(dir,'pak03_dir.vpk'),'utf8'),'чуже')
})

test('мова гри береться з параметрів запуску, а потім зі Steam',t=>{
  const steam=temp(t),game=path.join(steam,'steamapps/common/dota/game'),config=path.join(steam,'userdata/1/config')
  fs.mkdirSync(config,{recursive:true});fs.mkdirSync(game,{recursive:true})
  assert.equal(gameLanguage(game,steam),'english')
  fs.writeFileSync(path.join(steam,'steamapps/appmanifest_570.acf'),'"UserConfig" { "language" "ukrainian" }')
  assert.equal(gameLanguage(game,steam),'ukrainian')
  fs.writeFileSync(path.join(config,'localconfig.vdf'),'"a" { "apps" { "10" { "LaunchOptions" "-language french" } "570" { "LaunchOptions" "-novid -language russian" } } }')
  assert.equal(gameLanguage(game,steam),'russian')
})

test('про нову версію каже лише тоді, коли вона справді новіша',async t=>{
  assert.ok(newer('0.10.0','0.9.9')&&!newer('0.3.0','0.3.0')&&!newer('0.2.9','0.3.0'))
  let tag='v0.4.0'
  const url=await serve(t,(q,r)=>{r.statusCode=tag?200:500;r.end(JSON.stringify({tag_name:tag}))})
  assert.equal((await latest('0.3.0',url)).version,'0.4.0');assert.equal(await latest('0.4.0',url),null)
  for(tag of ['<b>9.9.9</b>',''])assert.equal(await latest('0.3.0',url),null)
})

test('спина випрямляється, а ноги й кисті лишаються на місці',()=>{
  const names=['hips','spine','chest','neck','head'],parents=[-1,0,1,2,3],positions=[[0,1,0],[0,1.15,.05],[0,1.3,.12],[0,1.5,.25],[0,1.6,.3]]
  for(const [s,x] of [['L',1],['R',-1]]){
    let p=2
    for(const [n,at] of [['clavicle',[.06,1.45,.2]],['bicep',[.18,1.42,.2]],['elbow',[.4,1.3,.25]],['wrist',[.6,1.2,.35]]]){parents.push(p);p=names.push(n+'_'+s)-1;positions.push([at[0]*x,at[1],at[2]])}
    p=0
    for(const [n,at] of [['thigh',[.1,.95,0]],['knee',[.1,.5,0]],['ankle',[.1,.08,0]]]){parents.push(p);p=names.push(n+'_'+s)-1;positions.push([at[0]*x,at[1],at[2]])}
  }
  const bend=straighten({names,parents,positions},25),at=n=>bend(positions[names.indexOf(n)],[0,0,1],[names.indexOf(n),0,0,0],[1,0,0,0]).at
  assert.equal(straighten({names,parents,positions},0),null);assert.equal(straighten({names:['a'],parents:[-1],positions:[[0,0,0]]},20),null)
  const head=at('head');assert.ok(head[2]<.16,'голова ще попереду: '+head);assert.ok(head[1]>1.55)
  for(const n of ['knee_L','ankle_R','wrist_L'])at(n).forEach((v,i)=>assert.ok(Math.abs(v-positions[names.indexOf(n)][i])<1e-6,n))
})

test('ланцюжки гойдання: лише волосся й одяг, а компілятор отримує дроби',()=>{
  const bone=(name,parent)=>{const b={name,isBone:true,parent,children:[],userData:{},traverse(f){f(this);this.children.forEach(c=>c.traverse(f))}};parent?.children.push(b);return b}
  const head=bone('head'),hair=bone('hair_1',head),hair2=bone('hair_2',hair),bust=bone('bust_1',head),bust2=bone('bust_2',bust),list=[head,hair,hair2,bust,bust2]
  const attribute=(data)=>({count:list.length,getComponent:(i,k)=>data(i,k)})
  const skins=[{skeleton:{bones:list},geometry:{attributes:{skinIndex:attribute((i,k)=>k?0:i),skinWeight:attribute((i,k)=>k?0:1)}}}]
  const found=findChains({skins,people:new Set([head]),springs:null,room:20})
  assert.deepEqual(found.chains.map(c=>c.points.map(b=>b.name)),[['hair_1','hair_2']]);assert.ok(!found.swing.has(bust))
  const chains=readSway([{bone:'head',points:[[0,1.7,0],[0,1.5,-.1],[0,1.3,-.1]]}],['head']),roots=[{_class:'Bone',name:'head',origin:[0,0,60],angles:[0,0,0],children:[]}]
  addSway(roots,chains)
  assert.equal(roots[0].children[0].name,'dc_0_0');assert.equal(roots[0].children[0].children[0].children[0].name,'dc_0_2')
  const kv=writeKv(clothChain(chains[0]));assert.match(kv,/stretch_spring = 1\.000000/);assert.match(kv,/goal_strength = 1\.000000/);assert.match(kv,/simulate = false/)
  // Кожен рухомий суглоб має межу, інакше волосся розтягується на бігу.
  assert.equal(kv.match(/stray_radius = /g).length,2)
  for(const bad of [[{bone:'x',points:[[0,0,0],[0,0,0]]}],[{bone:'head',points:[[0,0,0]]}],[{bone:'head',points:[[0,0,NaN],[0,0,0]]}],{}])assert.throws(()=>readSway(bad,['head']),/модель/)
})

test('анімації істоти стоять у тому порядку, що й у грі',()=>{
  const file=(name,...children)=>({_class:'AnimFile',name,children}),layer={_class:'AnimAddLayer',anim_name:'turns'}
  const moves={children:[{_class:'Folder',children:[file('idle'),file('hurt'),file('run',layer)]},{_class:'AnimBindPose',name:'bindPose'},file('@turns'),file('turns')]}
  const act=(...names)=>names.map(m_name=>({m_name,m_nWeight:1}))
  orderMoves(moves,{m_localSequenceNameArray:['bindPose','turns','run','gone','IDLE','@turns','hurt','@run','@@run'],
    m_localS1SeqDescArray:[{m_sName:'idle',m_activityArray:act('ACT_DOTA_IDLE')},{m_sName:'hurt',m_activityArray:act('ACT_DOTA_IDLE','injured')}]})
  assert.deepEqual(moves.children.map(n=>n.name),['bindPose','turns','run','gone','idle','@turns','hurt'])
  assert.equal(moves.children[3]._class,'AnimBindPose');assert.deepEqual(moves.children[2].children,[])
  assert.deepEqual(moves.children[6].children,[{_class:'ActivityModifier',activity_name:'injured',activity_weight:1}])
})
