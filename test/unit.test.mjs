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
import {readVpk} from './helpers.mjs'
import {announcerRows,announcers} from '../announcer.mjs'
import {menuSources} from '../menu.mjs'
import {cursorLibrary} from '../cursors.mjs'
import {wav} from './helpers.mjs'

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
