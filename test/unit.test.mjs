// Не потребує Dota 2: усі дані штучні.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {catalog,shopSections} from '../catalog.mjs'
import {checkVideo} from '../movie.mjs'
import {compileVoices} from '../voices.mjs'
import {pack,unpack} from '../vpk.mjs'
import {iconSize,modIcon,modSound} from '../importer.mjs'
import {contents} from '../projects.mjs'
import {defaultItems,embed,modelPath} from '../models.mjs'
import {readVpk} from './helpers.mjs'
import {announcerRows,announcers} from '../announcer.mjs'
import {menuSources} from '../menu.mjs'
import {cursorLibrary} from '../cursors.mjs'
import {wav} from './helpers.mjs'
import {parseKv,writeKv,meshDmx,readMesh,vmat} from '../forge.mjs'
import {limbs,transfer} from '../skin.mjs'
import {fitHuman,heroBones,humanName,moveVertex} from '../fit.mjs'
import {human} from './helpers.mjs'

function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dotacraft-unit-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('каталог залишає лише доступні магазинні предмети',()=>{
  const items=`"DOTAAbilities" {
    // коментар
    "item_blink" { "ItemCost" "2250" }
    "item_ward_observer" { "ItemCost" "0" }
    "item_old" { "ItemCost" "10" "IsObsolete" "1" }
    "item_neutral" { "ItemCost" "0" "ItemIsNeutralActiveDrop" "1" }
    "item_reward" { "ItemCost" "0" "ItemPurchasable" "0" }
    "item_recipe_blink" { "ItemCost" "5" }
    "item_no_cost" { "ID" "7" }
  }`
  const icons=['blink','ward_observer','old','neutral','reward','recipe_blink','no_cost','unknown']
  assert.deepEqual(catalog(icons,items),['blink','ward_observer'])
  assert.throws(()=>catalog(icons,'"DOTAAbilities" { }'))
})

test('розділи магазину не дублюють і не гублять предмети',()=>{
  const shops='"dota_shops" { "basics" { "item" "item_blink" "item" "item_blink" } "weapons" { "item" "item_rapier" } "other" { "item" "item_x" } }'
  assert.deepEqual(shopSections(['blink','rapier','x'],shops),
    [['Основне',['blink']],['Зброя',['rapier']],['Інші рівні та предмети',['x']]])
})

test('фонове відео приймається лише як WebM VP8 без звуку',()=>{
  const video=codec=>Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.from('webm '+codec),Buffer.alloc(64)])
  assert.doesNotThrow(()=>checkVideo(video('V_VP8')))
  assert.throws(()=>checkVideo(video('V_VP9')))
  assert.throws(()=>checkVideo(video('V_VP8 A_OPUS')))
  assert.throws(()=>checkVideo(Buffer.alloc(100)))
})

test('озвучення відхиляє чужі шляхи, повтори й неправильний WAV',t=>{
  const dir=temp(t),allowed=new Set(['sounds/vo/axe/a'])
  const compile=voices=>compileVoices(voices,allowed,dir,'не запускається',dir,[])
  const good=wav().toString('base64'),stereo=wav()
  stereo.writeUInt16LE(2,22)
  assert.throws(()=>compile([{ids:['../../evil'],wav:good}]),/Невідома/)
  assert.throws(()=>compile([{ids:['sounds/vo/axe/a','sounds/vo/axe/a'],wav:good}]),/повторна/)
  assert.throws(()=>compile([{ids:['sounds/vo/axe/a'],wav:stereo.toString('base64')}]),/формат/)
  assert.throws(()=>compile([{ids:['sounds/vo/axe/a'],wav:''}]),/формат/)
})

test('меню додає лише вибрані зміни',t=>{
  const dir=temp(t),src=path.join(dir,'src'),styles=path.join(dir,'menu/panorama/styles')
  fs.mkdirSync(styles,{recursive:true})
  fs.mkdirSync(path.join(src,'panorama/styles'),{recursive:true})
  for(const name of ['dashboard_background_manager','frontpage_contents'])fs.writeFileSync(path.join(styles,name+'.css'),'/* original */')
  const build=menu=>menuSources({menu,src,out:dir,cache:dir})
  assert.deepEqual(build({}),{files:[],sources:[]})
  assert.deepEqual(build({hideTop:true}).files,['panorama/styles/frontpage_contents.vcss_c'])
  const css=fs.readFileSync(path.join(src,'panorama/styles/frontpage_contents.css'),'utf8')
  assert.match(css,/original/)
  assert.match(css,/TopCell/)
  assert.doesNotMatch(css,/BottomCell/)
  assert.throws(()=>build({photo:Buffer.alloc(50).toString('base64')}),/формат фону/)
})

test('курсори: BMP, ANI і точка кліку потрапляють у ZIP',t=>{
  const game=temp(t),folder=path.join(game,'dota/resource/cursor')
  fs.mkdirSync(folder,{recursive:true})
  const bmp=Buffer.alloc(54+32*32*4,200)
  bmp.write('BM');bmp.writeUInt32LE(54,10);bmp.writeUInt32LE(32,18);bmp.writeInt32LE(32,22);bmp.writeUInt16LE(32,28)
  fs.writeFileSync(path.join(folder,'cursor_buy.bmp'),bmp)
  fs.writeFileSync(path.join(folder,'cursor_buy.ani'),'')
  fs.writeFileSync(path.join(folder,'cursor.res'),'"Cursors"\n{\n\tcursor_buy\n\t{\n\t\t"hotx" "3"\n\t\t"hoty" "4"\n\t}\n}\n')
  const {entries,build}=cursorLibrary(game)
  assert.deepEqual(entries.cursor_buy.hot,[3,4])
  const pixels=Buffer.alloc(32*32*4,90).toString('base64')
  const zip=build({cursor_buy:{hot:[12,15],32:pixels}})
  for(const name of ['cursor_buy.bmp','cursor_buy.ani','cursor.res'])assert.ok(zip.includes('resource/cursor/'+name),name)
  assert.match(zip.toString('latin1'),/"hotx" "12"\s+"hoty" "15"/)
  assert.throws(()=>build({cursor_buy:{hot:[32,0],32:pixels}}),/Точка кліку/)
  assert.throws(()=>build({'../evil':{hot:[0,0],32:pixels}}),/Невідомий/)
})

test('коментатор і серії вбивств: набори, події та мови',t=>{
  const cache=temp(t),folder=path.join(cache,'soundevents/voscripts')
  fs.mkdirSync(folder,{recursive:true})
  const add=(id,...names)=>fs.writeFileSync(path.join(folder,'game_sounds_vo_'+id+'.vsndevts'),names.map(n=>'"sounds/vo/'+id+'/'+n+'.vsnd"').join('\n'))
  add('announcer','announcer_twr_attack_yr_top_01','ann_ti6_teamnameban_01','ti2026_ann_versus','announcer_roshan_fallen_dire','absent')
  add('announcer_killing_spree','announcer_kill_holy_01','announcer_kill_godlike_01','announcer_kill_mega_01')
  add('announcer_dlc_axe_killing_spree','announcer_kill_spree_01','announcer_grunt')
  add('announcer_dota_fighter','fight')
  add('axe','axe_move_01')
  const available=new Set(['announcer/announcer_twr_attack_yr_top_01','announcer/ann_ti6_teamnameban_01','announcer/ti2026_ann_versus','announcer/announcer_roshan_fallen_dire',
    'announcer_killing_spree/announcer_kill_holy_01','announcer_killing_spree/announcer_kill_godlike_01','announcer_killing_spree/announcer_kill_mega_01',
    'announcer_dlc_axe_killing_spree/announcer_kill_spree_01','announcer_dlc_axe_killing_spree/announcer_grunt','announcer_dota_fighter/fight'].map(s=>'sounds/vo/'+s+'.vsnd_c'))
  const voice={groups:{},allowed:new Set(),available,ru:new Set()}
  assert.deepEqual(announcers({cache,voice}).map(p=>p.kind+' '+p.name+' '+p.base).sort(),['events Dota 2 true','kills Axe false','kills Dota 2 true'])
  const labels=key=>voice.groups[key].map(g=>g.label)
  assert.deepEqual(labels('events:announcer'),['Рошан','Атака вежі'])
  assert.deepEqual(labels('kills:announcer_killing_spree'),['Mega Kill','Godlike','Beyond Godlike'])
  // Слово spree в назві набору не має впливати на подію.
  assert.deepEqual(labels('kills:announcer_dlc_axe_killing_spree'),['Killing Spree','Інші репліки'])
  assert.equal(voice.allowed.size,7)
  const [row]=announcerRows(['x/kill_double_01','x/kill_double_02'],'kills',new Set(['x/kill_double_02']))
  assert.deepEqual([row.lines[0],row.ruCount],['x/kill_double_02',1])
})

test('VPK: читання, запис і відмова від пошкоджених файлів',()=>{
  const files=[['a/b/one.txt',Buffer.from('1')],['root.txt',Buffer.from('22')],['a/noext',Buffer.alloc(0)]]
  const vpk=pack(files),read=[...unpack(vpk)]
  assert.deepEqual(new Map(read),new Map(files))
  assert.equal(readVpk(pack(files.slice(0,1))).size,1)
  // Версія 1 має коротший заголовок.
  const old=Buffer.concat([vpk.subarray(0,12),vpk.subarray(28)]);old.writeUInt32LE(1,4)
  assert.deepEqual(new Map(unpack(old)),new Map(files))
  // Частина даних може лежати просто в списку файлів.
  const tree=Buffer.concat([Buffer.from('txt\0a\0p\0'),Buffer.alloc(18),Buffer.from('hey'),Buffer.from('\0\0\0')])
  tree.writeUInt16LE(3,12);tree.writeUInt16LE(0x7fff,14)
  const head=Buffer.alloc(12);head.writeUInt32LE(0x55aa1234);head.writeUInt32LE(1,4);head.writeUInt32LE(tree.length,8)
  assert.equal(unpack(Buffer.concat([head,tree])).get('a/p.txt').toString(),'hey')
  assert.throws(()=>unpack(Buffer.from('PK')),/пошкоджений/)
  for(let n=0;n<vpk.length-48;n++)assert.throws(()=>unpack(vpk.subarray(0,n)),/пошкоджений/,String(n))
  const split=Buffer.from(vpk);split.writeUInt16LE(0,split.indexOf(Buffer.from([0xff,0x7f])))
  assert.throws(()=>unpack(split),/кількох файлів/)
})

test('файли мода: безпечні назви та розподіл за видами',()=>{
  assert.equal(modIcon('panorama/images/spellicons/pudge/arcana/hook_png.vtex_c'),'mod:spellicons/pudge/arcana/hook')
  assert.equal(modSound('sounds/vo/kez/whatthedif.vsnd_c'),'sounds/vo/kez/whatthedif')
  for(const name of ['../../x','items/../../x','C:/x','items/nul','items/a b','items/x"); }','/x','x'])assert.equal(modIcon('panorama/images/'+name+'_png.vtex_c'),'',name)
  for(const id of ['sounds/../x','music/x','sounds/con/x','sounds/x.y'])assert.equal(modSound(id+'.vsnd_c'),'',id)
  const image=(w,h)=>{const b=Buffer.alloc(30);b.writeUInt32BE(0x89504e47);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b}
  assert.deepEqual(iconSize(image(128,64)),{width:128,height:64})
  assert.ok(!iconSize(image(0,64))&&!iconSize(image(513,64))&&!iconSize(Buffer.from('ні')))
  const files=['maps/dota/a.vmdl_c','models/a.vmdl_c','models/a.vtex_c','panorama/images/items/a_png.vtex_c','particles/a.vpcf_c','sounds/a.vsnd_c','x.bin']
  assert.deepEqual(contents(files).map(([name,list])=>[name,list.length]),[['картинки',1],['звуки',1],['карта',1],['моделі',1],['ефекти',1],['текстури',1],['інше',1]])
})

test('3D-моделі: один файл із текстурами, стандартні речі та назви',()=>{
  const make=json=>{
    let text=Buffer.from(JSON.stringify(json));text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,32)])
    const bin=Buffer.from('12345678'),head=Buffer.alloc(20),mid=Buffer.alloc(8)
    ;[0x46546c67,2,36+text.length,text.length,0x4e4f534a].forEach((v,i)=>head.writeUInt32LE(v,i*4))
    mid.writeUInt32LE(8);mid.writeUInt32LE(0x004e4942,4)
    return Buffer.concat([head,text,mid,bin])
  }
  const asked=[],glb=embed(make({asset:{version:'2.0'},buffers:[{byteLength:8}],bufferViews:[{buffer:0,byteLength:8}],images:[{uri:'../../a%20b.png'},{uri:'c.png'}]}),name=>{asked.push(name);return Buffer.from('PNG'+name)})
  assert.deepEqual(asked,['a b.png','c.png'])
  assert.equal(glb.readUInt32LE(8),glb.length)
  const size=glb.readUInt32LE(12),json=JSON.parse(glb.toString('utf8',20,20+size)),bin=glb.subarray(28+size)
  assert.equal(json.buffers[0].byteLength,bin.length)
  assert.deepEqual(json.images.map(i=>[i.uri,bin.toString('utf8',json.bufferViews[i.bufferView].byteOffset,json.bufferViews[i.bufferView].byteOffset+json.bufferViews[i.bufferView].byteLength)]),[[undefined,'PNGa b.png'],[undefined,'PNGc.png']])
  assert.ok(json.bufferViews.every(v=>!v.byteOffset||v.byteOffset%4===0))
  const item=(id,prefab)=>'\n\t\t"'+id+'"\n\t\t{\n\t\t\t"prefab"\t\t"'+prefab+'"\n\t\t\t"item_slot"\t\t"head"\n\t\t\t"model_player"\t\t"models/'+id+'.vmdl"\n\t\t\t"used_by_heroes"\n\t\t\t{\n\t\t\t\t"npc_dota_hero_axe"\t\t"1"\n\t\t\t}\n\t\t}'
  assert.deepEqual(defaultItems(item(1,'default_item')+item(2,'wearable')),{axe:[{slot:'head',model:'models/1.vmdl'}]})
  assert.ok(modelPath('models/heroes/axe/axe.vmdl_c'))
  for(const bad of ['../a.vmdl_c','models/../../a.vmdl_c','a.vmdl_c,b','C:/a.vmdl_c','models/a.vtex_c',undefined,'-o.vmdl_c '])assert.ok(!modelPath(bad),String(bad))
})

test('майстерня пише моделі, які можна прочитати назад, і відхиляє зіпсовані дані',()=>{
  const tree={rootNode:{_class:'RootNode',children:[{name:'a "b"',list:[1,-2.5,true,null],empty:[]}]}}
  assert.deepEqual(parseKv(writeKv(tree)),tree)
  assert.throws(()=>parseKv('{ a = '),/прочитати модель/)
  const bones=[{_class:'Bone',name:'root',origin:[0,0,0],angles:[0,0,0],children:[{_class:'Bone',name:'hand',origin:[1,0,0],angles:[0,90,0]}]}]
  const f=a=>Buffer.from(new Float32Array(a).buffer).toString('base64'),image=Buffer.alloc(24);image.writeUInt32BE(0x89504e47);image.writeUInt32BE(16,16);image.writeUInt32BE(16,20)
  const good={position:f([0,0,0,1,0,0,0,1,0]),normal:f([0,0,1,0,0,1,0,0,1]),uv:f([0,0,1,0,0,1]),index:Buffer.from(new Uint32Array([0,1,2]).buffer).toString('base64'),image:image.toString('base64')}
  const dmx=meshDmx({bones,bone:'hand',meshes:[readMesh(good)],materials:['materials/x.vmat']})
  assert.ok(dmx.toString('latin1').startsWith('<!-- dmx encoding binary 9 format model 22 -->\n\0'))
  const typed='<!-- x -->{ a = resource:"m/x.vmat" b = [ 1.5, ] }'
  assert.match(writeKv(parseKv(typed)),/a = resource:"m\/x\.vmat"/)
  const skin={...good,joints:Buffer.from(new Uint16Array([0,1,0,0,1,0,0,0,1,0,0,0]).buffer).toString('base64'),weights:f([.5,.5,0,0,1,0,0,0,1,0,0,0])}
  assert.ok(meshDmx({bones,names:['root','hand'],meshes:[readMesh(skin,2)],materials:['materials/x.vmat']}).length>dmx.length)
  assert.throws(()=>readMesh(skin,1),/3D-модель/);assert.throws(()=>readMesh({...skin,weights:f([2])},2),/3D-модель/)
  const many=60000,detailed={position:new Float32Array(many*3),normal:new Float32Array(many*3),uv:new Float32Array(many*2),index:new Uint32Array([0,1,2]),joints:new Uint16Array(many*4),weights:new Float32Array(many*4)}
  assert.ok(meshDmx({bones,names:['root','hand'],meshes:[detailed],materials:['materials/x.vmat']}).length>many*4*8,'детальна модель')
  assert.throws(()=>meshDmx({bones,bone:'nope',meshes:[],materials:[]}),/кістки/)
  const big=Buffer.from(image);big.writeUInt32BE(4096,16)
  for(const spoil of [{index:Buffer.from(new Uint32Array([0,1,9]).buffer).toString('base64')},{position:f([NaN,0,0,1,0,0,0,1,0])},{uv:f([0])},{image:'AAAA'},{image:big.toString('base64')}])assert.throws(()=>readMesh({...good,...spoil}),/3D-модел/)
  assert.match(vmat('m/m0_color.png',{mask:image,two:true}),/F_ALPHA_TEST[^]*m0_trans\.png[^]*F_RENDER_BACKFACES/);assert.doesNotMatch(vmat('m/m0_color.png'),/ALPHA|BACKFACES/)
  assert.throws(()=>readMesh({...good,mask:'AAAA'}),/3D-модел/);assert.equal(readMesh({...good,mask:good.image}).mask.length,24)
  assert.ok(!vmat('x.png',{shine:'"\n"evil" "1',glow:{}}).includes('evil'))
})

test('кисть біля стегна лишається рукою, а не чіпляється до ноги',()=>{
  const names=['root','spine','clavicle_L','wrist_L','thigh_L'],limb=limbs(names,[-1,0,1,2,0])
  assert.deepEqual(limb,['','','clavicle_L','clavicle_L','thigh_L'])
  // Герой: рука відведена вбік, нога під нею. Нова модель: рука висить уздовж ноги.
  const cloud={position:[],joints:[],weights:[]},put=(b,x,y)=>{cloud.position.push(x,y,0);cloud.joints.push(b,0,0,0);cloud.weights.push(1,0,0,0)}
  for(let i=0;i<=10;i++){put(1,0,1+i/10);put(2,.3+i/50,1.8-i/20);put(3,.55+i/50,1);put(4,.2,i/10)}
  const position=[],index=[],strip=(x,from,to)=>{const s=position.length/3;for(let i=0;i<=20;i++){const y=from+(to-from)*i/20;position.push(x,y,0,x+.05,y,0);if(i)index.push(s+i*2-2,s+i*2-1,s+i*2,s+i*2-1,s+i*2+1,s+i*2)}}
  strip(0,2,1);strip(.4,1.8,.7);strip(.15,1,0)
  const {joints,weights}=transfer({cloud,limb,root:0},Float32Array.from(position),index)
  const on=(v,b)=>[0,1,2,3].reduce((s,k)=>s+(joints[v*4+k]===b?weights[v*4+k]:0),0)
  for(let v=42;v<84;v++)assert.ok(on(v,4)<.01,'вершина руки '+v+' на нозі')
  assert.ok(on(83,3)>.9,'кисть не на кисті');assert.ok(on(125,4)>.9,'стопа не на нозі')
  for(let v=0;v<weights.length/4;v++)assert.ok(Math.abs(weights.slice(v*4,v*4+4).reduce((a,b)=>a+b)-1)<1e-4)
})
test('людина стає на суглоби героя, хоч би як Valve назвала його кістки',()=>{
  const at={hips:[0,2,0],spine:[0,2.4,0],chest:[0,2.9,0],head:[0,3.6,0],clavicle:[.15,3.1,0],arm:[.5,3.1,0],elbow:[.9,2.6,.1],hand:[1.1,2.1,.4],thigh:[.25,1.9,0],knee:[.35,1,.2],foot:[.4,.25,0]}
  const chain={hips:'',spine:'hips',chest:'spine',head:'chest',clavicle:'chest',arm:'clavicle',elbow:'arm',hand:'elbow',thigh:'hips',knee:'thigh',foot:'knee'}
  const styles=[
    ['root','spine1','spine2','head',s=>['clavicle_'+s,'bicep_'+s,'elbow_'+s,'wrist_'+s,'thigh_'+s,'knee_'+s,'ankle_'+s]],
    ['pelvis','spine_0','spine_1','head',s=>['clavicle_'+s,'arm_upper_'+s,'arm_lower_'+s,'hand_'+s,'leg_upper_'+s,'leg_lower_'+s,'ankle_'+s]],
    ['Root0_JNT','Spine0_JNT','Spine1_JNT','Head0_JNT',s=>{const x=s==='L'?'Left':'Right';return [0,1,2,3].map(i=>x+'Arm'+i+'_JNT').concat([0,1,2].map(i=>x+'Leg'+i+'_JNT'))}]
  ]
  for(const [hips,spine,chest,head,side] of styles){
    const names=[],keys=[],positions=[],put=(n,k,p)=>{names.push(n);keys.push(k);positions.push(p)}
    put(hips,'hips',at.hips);put(spine,'spine',at.spine);put(chest,'chest',at.chest);put(head,'head',at.head)
    for(const s of ['L','R'])side(s).forEach((n,i)=>{const k=['clavicle','arm','elbow','hand','thigh','knee','foot'][i],p=at[k];put(n,k+s,s==='L'?p:[-p[0],p[1],p[2]])})
    const parents=keys.map(k=>{const s=/[LR]$/.exec(k)?.[0]||'',up=chain[s?k.slice(0,-1):k];return Math.max(keys.indexOf(up+s),keys.indexOf(up))})
    const fit=fitHuman(human,{names,parents,positions,floor:0})
    const moved=k=>moveVertex(fit,human[k],[0,0,1],[[k,1]])
    for(const [bone,key] of [['leftLowerArm','elbowL'],['rightHand','handR'],['leftLowerLeg','kneeL'],['rightFoot','footR']]){
      const {at:p,normal,bones}=moved(bone),goal=positions[keys.indexOf(key)]
      assert.ok(Math.hypot(...p.map((v,i)=>v-goal[i]))<1e-6,hips+': '+bone)
      assert.equal(bones[0][0],keys.indexOf(key));assert.ok(Math.abs(Math.hypot(...normal)-1)<1e-6)
    }
    assert.ok(moved('head').at[1]>moved('leftUpperArm').at[1])
  }
  assert.equal(heroBones({names:['root','wing_L','wing_R','head'],parents:[-1,0,0,0]}),null)
  assert.equal(humanName('mixamorig:LeftForeArm'),'leftLowerArm');assert.equal(humanName('mixamorigRightHandPinky2'),'rightLittleIntermediate')
  assert.equal(humanName('Cube'),undefined)
  for(const [from,to] of [['ValveBiped.Bip01_L_UpperArm_default_p_ears_skeleton','leftUpperArm'],['ValveBipedBip01_R_Finger41_x','rightLittleIntermediate'],
    ['Bip01 R Calf','rightLowerLeg'],['ValveBiped.Bip01_Spine4','upperChest'],['ValveBiped.Bip01_L_Finger0','leftThumbProximal'],['Bip01','' ],['ValveBiped.Anim_Attachment_RH','']])
    assert.equal(humanName(from)||'',to,from)
})
