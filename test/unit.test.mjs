// Не потребує Dota 2: усі дані штучні.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {catalog,shopSections} from '../catalog.mjs'
import {checkVideo} from '../movie.mjs'
import {compileVoices} from '../voices.mjs'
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
