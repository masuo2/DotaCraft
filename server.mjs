import {t} from './i18n.mjs'
import {menuSources} from './menu.mjs'
import {characters} from './character.mjs'
import {announcers} from './announcer.mjs'
import {transcode} from './movie.mjs'
import {pack,unpack} from './vpk.mjs'
import {modelLibrary} from './models.mjs'
import {modelSource,heroSource,creatureSource,treeSources,unpackCreatures} from './forge.mjs'
import {creatures} from './creatures.mjs'
import {effectLibrary,compileEffects} from './particles.mjs'
import {worldLibrary,readWorld} from './world.mjs'
import {skinLibrary} from './library.mjs'
import {installer} from './install.mjs'
import {latest} from './update.mjs'
import {iconSize,importVpk,modIcon,modSound,readBody} from './importer.mjs'
import {cursorLibrary} from './cursors.mjs'
import {localBackgrounds} from './backgrounds.mjs'
import {voiceLibrary,compileVoices} from './voices.mjs'
import {catalog,shopSections} from './catalog.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {execFile,execFileSync,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import os from 'node:os'
import {createServer} from 'node:http'
import {randomBytes,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'

process.chdir(path.dirname(fileURLToPath(import.meta.url)))
const game = process.env.DOTA_GAME || ['D:/steam','C:/Program Files (x86)/Steam','D:/SteamLibrary','E:/SteamLibrary','F:/SteamLibrary','G:/SteamLibrary']
  .map(s=>path.resolve(s,'steamapps/common/dota 2 beta/game')).find(g=>fs.existsSync(path.join(g,'dota/pak01_dir.vpk')))
if(!game) throw Error(t('Вкажіть DOTA_GAME у .env згідно з README'))
const tools=path.join(process.env.APPDATA,'Dota 2 Mod Manager/toolchain/vrf')
const vrf=process.env.VRF_CLI || (fs.existsSync(tools) && fs.readdirSync(tools).sort((a,b)=>b.localeCompare(a,'en',{numeric:true})).map(v=>path.join(tools,v,'Source2Viewer-CLI.exe')).find(f=>fs.existsSync(f)))
const pak=path.join(game,'dota/pak01_dir.vpk')
const dir='panorama/images/items'
const stamp=String(fs.statSync(pak).mtimeMs)
const cache=path.resolve('.cache',stamp)
const icons=path.join(cache,dir)
if(!fs.existsSync(cache+'/ready')){
  if(!vrf) throw Error(t('Вкажіть VRF_CLI у .env згідно з README'))
  console.log(t('Читаю іконки Dota 2…'))
  fs.mkdirSync(cache,{recursive:true})
  execFileSync(vrf,['-i',pak,'-f',dir+'/','-e','vtex_c','-d','-o',cache],{maxBuffer:16000000})
  if(!fs.existsSync(icons+'/blink_png.png')) throw Error(t('Не знайдено blink_png.png'))
  fs.writeFileSync(cache+'/ready','')
}
const definitions=path.join(cache,'scripts/npc/items.txt')
if(!fs.existsSync(definitions)){
  if(!vrf) throw Error(t('Вкажіть VRF_CLI у .env згідно з README'))
  execFileSync(vrf,['-i',pak,'-f','scripts/npc/items.txt','-o',cache],{maxBuffer:16000000})
}
const available=fs.readdirSync(icons).filter(f=>/^[a-z0-9_.-]+_png\.png$/i.test(f)).map(f=>f.slice(0,-8))
const list=catalog(available,fs.readFileSync(definitions,'utf8'))
const layout={sections:[['Предмети',list]],events:{}}
try{
  const shops=path.join(cache,'scripts/shops.txt')
  const xml=path.join(cache,'panorama/layout/frontpage_contents.xml')
  if(vrf&&(!fs.existsSync(shops)||!fs.existsSync(xml))){
    execFileSync(vrf,['-i',pak,'-f','scripts/shops.txt,panorama/layout/frontpage_contents.vxml_c','-d','-o',cache],{windowsHide:true})
  }
  layout.sections=shopSections(list,fs.readFileSync(shops,'utf8'))
  for(const tag of fs.readFileSync(xml,'utf8').match(/<CustomLayoutPanel\b[^>]*>/g)||[]){
    const pos=tag.match(/\b(Top|Bottom)Cell\b/)?.[1]
    const name=tag.match(/\/banners\/front_page_(\w+)\.vxml/)?.[1]
    if(pos&&name)layout.events[pos]=name.replace(/^cell_|_cell$/g,'').split('_').map(w=>w==='of'?w:w.charAt(0).toUpperCase()+w.slice(1)).join(' ')
  }
}catch(err){console.warn(t('Додаткові дані меню недоступні'),t(err.message))}
const spells='panorama/images/spellicons'
const assets=new Map(list.map(id=>[id,'items/'+id]))
const heroes=[]
try{
  const npc=path.join(cache,'scripts/npc')
  if(!fs.existsSync(cache+'/skills-ready')){
    if(!vrf)throw Error('Вкажіть VRF_CLI у .env згідно з README')
    console.log(t('Читаю здібності героїв Dota 2…'))
    execFileSync(vrf,['-i',pak,'-f','scripts/npc/npc_heroes.txt,scripts/npc/heroes/,'+spells+'/','-e','txt,vtex_c','-d','-o',cache],{maxBuffer:64000000,windowsHide:true})
  }
  const textures=new Set(fs.readdirSync(path.join(cache,spells)).filter(f=>/^[a-z0-9_]+_png\.png$/.test(f)).map(f=>f.slice(0,-8)))
  const roster=fs.readFileSync(path.join(npc,'npc_heroes.txt'),'utf8')
  for(const [,key] of roster.matchAll(/^\s*#base\s+"heroes\/npc_dota_hero_(\w+)\.txt"/gm)){
    if(key==='base')continue
    const file=path.join(npc,'heroes','npc_dota_hero_'+key+'.txt')
    if(!fs.existsSync(file))continue
    const source=fs.readFileSync(file,'utf8').replace(/\/\/.*/g,'')
    if(/"Enabled"\s*"0"/.test(source.split('"Ability1"')[0]))continue
    const name=source.match(/"workshop_guide_name"\s*"([^"]+)"/)?.[1]||key
    const names=new Set()
    for(const [,id] of source.matchAll(/"(?:Ability\d+|AbilityTextureName|Icon)"\s*"(\w+)"/g)){
      if(id&&textures.has(id)&&!id.startsWith('generic_'))names.add(id)
    }
    for(const [,id] of source.matchAll(/"(\w+)"\s*\{/g)){
      if(id.startsWith(key+'_')&&textures.has(id))names.add(id)
    }
    for(const id of names)if(/_(ad|empty\d+|attribute_bonus)$/.test(id))names.delete(id)
    const keys=[...names].map(id=>'spell:'+id)
    if(keys.length)heroes.push({key,name,keys})
    for(const id of names)assets.set('spell:'+id,'spellicons/'+id)
  }
  if(!heroes.length)throw Error('Не знайдено іконок здібностей')
  heroes.sort((a,b)=>a.name.localeCompare(b.name,'en'))
  fs.writeFileSync(cache+'/skills-ready','')
}catch(err){console.warn(t(err.message));layout.skillError='Не вдалося прочитати здібності. Перевір Source2Viewer і перезапусти сервер.'}
layout.heroes=heroes
let cursors
try{cursors=cursorLibrary(game)}catch(e){console.warn(t('Курсори недоступні'),t(e.message))}
let voice
try{voice=voiceLibrary({heroes,pak,cache,vrf})}
catch(e){console.warn(t('Озвучення недоступне'),t(e.message))}
layout.announcers=[]
if(voice)try{layout.announcers=announcers({cache,voice})}
catch(e){console.warn(t('Озвучення недоступне'),t(e.message))}
const walls=localBackgrounds(cache,vrf)
layout.backgrounds=walls.backgrounds
const portraitBase='panorama/images/heroes/npc_dota_hero_'
const portraitFile=key=>path.join(cache,portraitBase+key+'_png.png')
try{
  if(vrf&&!fs.existsSync(portraitFile('axe'))){
    execFileSync(vrf,['-i',pak,'-f',portraitBase,'-e','vtex_c','-d','-o',cache],{windowsHide:true,maxBuffer:8000000})
  }
}catch(err){console.warn(t('Портрети героїв недоступні'),t(err.message))}
const portraits=JSON.stringify(Object.fromEntries(heroes.map(h=>[h.key,'data:image/png;base64,'+fs.readFileSync(
  fs.existsSync(portraitFile(h.key))?portraitFile(h.key):path.join(cache,'panorama/images',assets.get(h.keys[0])+'_png.png'),'base64')])))
const png=id=>path.join(cache,'panorama/images',assets.get(id)+'_png.png')
try{characters({cache,pak,vrf,heroes,assets,voice})}
catch(err){console.error(t('Кастомізація персонажа')+':',t(err.message))}

let models
try{models=modelLibrary({game,pak,cache,vrf,heroes})}
catch(err){console.warn(t('3D-моделі недоступні'),t(err.message))}
layout.models=!!models
layout.creatures=models?creatures:{}
let effects
try{if(vrf)effects=effectLibrary({pak,cache,vrf,heroes})}
catch(err){console.warn(t('Ефекти недоступні'),t(err.message))}
layout.effects=effects?.heroes||[]
let world
try{if(vrf)world=worldLibrary({pak,cache,vrf})}
catch(err){console.warn(t('Ландшафт недоступний'),t(err.message))}
layout.world=!!world
const library=skinLibrary(path.resolve('.cache/library')),mods=installer(game)
const fresh=process.env.NO_UPDATE_CHECK?Promise.resolve(null):latest(JSON.parse(fs.readFileSync('package.json','utf8')).version)
// Load the entire gallery before browsing, including the last row.
const gallery=JSON.stringify(Object.fromEntries(list.map(id=>[
  id,'data:image/png;base64,'+fs.readFileSync(png(id),'base64')
])))

// Компілятор працює в один потік, тому кілька файлів збираємо одночасно. Половину ядер лишаємо комп'ютеру.
async function compileAll(exe,sources){
  const queue=[...new Set(sources)],run=promisify(execFile)
  const work=async()=>{for(let source;source=queue.shift();)await run(exe,['-nop4','-f','-nominidumps','-game',path.join(game,'dota'),'-r','-i',source],{cwd:path.dirname(exe),maxBuffer:32000000,timeout:180000,windowsHide:true}).catch(err=>{queue.length=0;throw err})}
  // Чекаємо всіх, бо після помилки тимчасові теки видаляються.
  const failed=(await Promise.allSettled(Array.from({length:Math.max(1,Math.min(6,os.availableParallelism()>>1))},work))).find(r=>r.status==='rejected')
  if(failed)throw failed.reason
}
async function compile({$menu:menu={},$voices:voices=[],$rest:rest=[],$models:parts=[],$effects:colors={},$world:land={},...items},replaceable){
  const ids=Object.keys(items)
  const result=new Map(rest.flatMap(part=>[...unpack(Buffer.from(part,'base64'))]))
  // Крім каталогу гри, дозволено змінювати іконки й звуки, які є в самому імпортованому моді.
  const names=[...result.keys()],own=new Map(names.filter(modIcon).map(f=>[modIcon(f),modIcon(f).slice(4)]))
  const asset=id=>assets.get(id)||own.get(id)
  if((!ids.length && !voices.length && !rest.length && !parts.length && !Object.keys(colors).length && !Object.keys(land).length && !menu.photo && !menu.movie && !menu.hideTop && !menu.hideBottom) || ids.some(id=>!asset(id))) throw Error('Перевірте список іконок')
  const exe=path.join(game,'bin/win64/resourcecompiler.exe')
  if(!fs.existsSync(exe)) throw Error('Потрібні Dota 2 Workshop Tools')
  const addon='dotacraft_'+randomBytes(8).toString('hex')
  const src=path.resolve(game,'../content/dota_addons',addon)
  const out=path.resolve(game,'dota_addons',addon)
  fs.mkdirSync(src)
  fs.mkdirSync(out)
  try {
    fs.mkdirSync(path.join(src,dir),{recursive:true})
    fs.mkdirSync(path.join(src,spells),{recursive:true})
    fs.mkdirSync(path.join(src,'panorama/styles'))
    const css=path.join(src,'panorama/styles/dotacraft.css')
    const rules=ids.map((id,i)=>{
      const data=Buffer.from(items[id],'base64')
      if(assets.has(id)?data.length>300000||!data.subarray(0,24).equals(fs.readFileSync(png(id)).subarray(0,24)):data.length>2000000||!iconSize(data)) throw Error('Невірний PNG '+id)
      const file=asset(id)
      fs.mkdirSync(path.join(src,'panorama/images',path.dirname(file)),{recursive:true})
      fs.writeFileSync(path.join(src,'panorama/images',file+'.png'),data)
      return '.icon'+i+' { background-image: url("file://{images}/'+file+'.png"); }'
    })
    fs.writeFileSync(css,rules.join('\n'))
    const {files,sources}=menuSources({menu,src,out,cache,pak,vrf})
    if(voices.length)compileVoices(voices,new Set([...voice?.allowed||[],...names.map(modSound).filter(Boolean)]),src,exe,game,files)
    if(ids.length)sources.push(css)
    const folders=[]
    const hidden=[]
    const tools=unpackCreatures(parts.filter(p=>p.names&&p.creature).flatMap(p=>[p.file,...p.also||[]]),{src,pak,vrf})
    for(const part of parts){
      if(part.names&&part.creature&&part.file.includes('/props_tree/')){
        const made=treeSources(part,tools)
        if(made.files.some(f=>files.includes(f)))throw Error('Цю деталь не можна замінити.')
        sources.push(...made.sources);folders.push(made.folder);files.push(...made.files)
        continue
      }
      if(part.names&&part.creature){
        for(const file of [part.file,...part.also||[]]){
          const {vmdl,folder}=creatureSource({...part,file},tools,file!==part.file)
          if(files.includes(file))throw Error('Цю деталь не можна замінити.')
          sources.push(vmdl);folders.push(folder);files.push(file)
        }
        continue
      }
      if(part.names){
        const made=heroSource(part,part.files,{src,pak,vrf})
        if(made.files.some(f=>files.includes(f)))throw Error('Цю деталь не можна замінити.')
        sources.push(...made.sources);folders.push(...made.folders);files.push(...made.files);hidden.push(...made.hidden)
        continue
      }
      if(!replaceable?.has(part.file)||files.includes(part.file))throw Error('Цю деталь не можна замінити.')
      const {vmdl,folder}=modelSource(part,{src,pak,vrf})
      sources.push(vmdl);folders.push(folder);files.push(part.file)
    }
    const scene=Object.keys(land).length?world.write(land,src):null
    if(scene?.source){sources.push(scene.source);folders.push(scene.folder)}
    await compileAll(exe,sources)
    const painted=Object.entries(colors).flatMap(([hero,color])=>effects.write(hero,color,src))
    if(painted.length)compileEffects(src,exe,game)
    files.push(...painted.map(f=>f+'_c'))
    files.push(...ids.map(id=>'panorama/images/'+asset(id)+'_png.vtex_c'))
    // Разом із деталлю йдуть лише її власні матеріали. Стандартні текстури вже є в грі.
    for(const folder of folders)files.push(...fs.readdirSync(path.join(out,folder)).filter(f=>/\.(vmat|vtex)_c$/.test(f)).map(f=>folder+'/'+f))
    for(const file of hidden){
      const folder=path.posix.dirname(file),name=path.posix.basename(file,'.vmat')
      files.push(...fs.readdirSync(path.join(out,folder)).filter(f=>f===name+'.vmat_c'||f.startsWith(name+'_vmat_')&&f.endsWith('.vtex_c')).map(f=>folder+'/'+f))
    }
    // Правки важливіші за однойменні файли імпортованого мода.
    // Свої моделі дерев важливіші за дерева пори року.
    for(const [file,data] of scene?.copies||[])result.set(file,data)
    // Хвилі компілятор кладе не до теки річки, а поруч зі своїм джерелом. Без них гра малює воду чорною.
    const waves=path.join(out,'materials/water')
    if(scene?.source&&fs.existsSync(waves))files.push(...fs.readdirSync(waves).filter(f=>f.endsWith('.vtex_c')).map(f=>'materials/water/'+f))
    if(scene?.waters){const river=fs.readFileSync(path.join(out,scene.folder,'river.vmat_c'));for(const file of scene.waters)result.set(file,river)}
    for(const file of files)result.set(file,fs.readFileSync(path.join(out,file)))
    return pack([...result].sort(([a],[b])=>a<b?-1:1))
  } finally {
    for(const folder of [src,out]) fs.rmSync(folder,{recursive:true,force:true,maxRetries:3})
  }
}
const port=Number(process.env.DOTACRAFT_PORT||4176), host='127.0.0.1:'+port, url='http://'+host
function openEditor(){
  console.log(url)
  if(!process.env.NO_OPEN){
    const browser=spawn('explorer.exe',[url],{windowsHide:true,detached:true,stdio:'ignore'})
    browser.on('error',()=>console.log(t('Відкрий у браузері {url}',{url})))
    browser.unref()
  }
}
// Сторінка завжди читається з диска, тому сервер іншої версії з нею несумісний.
const version=createHash('sha256').update(Buffer.concat(fs.readdirSync('.').filter(f=>/\.mjs$|^index\.html$/.test(f)).sort().map(f=>fs.readFileSync(f)))).digest('hex').slice(0,16)
const server=createServer(async(req,res)=>{
  try{
    if(req.headers.host!==host) return res.writeHead(403).end()
    if(req.url==='/cursors'&&req.method==='GET')return res.end(JSON.stringify(cursors?.entries||{}))
    if(req.url==='/cursors'&&req.method==='POST'&&req.headers.origin===url&&cursors){
      let body=''
      for await(const part of req){body+=part;if(body.length>5000000)throw Error('Завеликий запит')}
      const archive=cursors.build(JSON.parse(body))
      return res.writeHead(200,{'Content-Type':'application/zip'}).end(archive)
    }
    if(req.url==='/transcode'&&req.method==='POST'&&req.headers.origin===url){
      const video=await transcode(req,cache)
      return res.writeHead(200,{'Content-Type':'video/webm'}).end(video)
    }
    if(req.url==='/import-vpk'&&req.method==='POST'&&req.headers.origin===url){
      const found=await importVpk(await readBody(req),{assets,png,voice,vrf,cache})
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(found))
    }
    if(models&&req.url.startsWith('/model/')){
      const [key,part]=req.url.slice(7).split('/')
      if(part===undefined){
        const list={files:await models.hero(key),weapons:await models.weapons(key)}
        return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(list))
      }
      const glb=models.part(key,part)
      return glb?res.writeHead(200,{'Content-Type':'model/gltf-binary','Cache-Control':'no-store'}).end(glb):res.writeHead(404).end()
    }
    if(models&&req.url==='/mod-model'&&req.method==='POST'&&req.headers.origin===url){
      const glb=await models.fromMod(await readBody(req),req.headers['x-model'])
      return res.writeHead(200,{'Content-Type':'model/gltf-binary'}).end(glb)
    }
    if(/^\/vendor\/three\/(\w+\/)?[\w.]+\.js$/.test(req.url)&&fs.existsSync('.'+req.url))return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'}).end(fs.readFileSync('.'+req.url))
    if(req.url==='/bones.html')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(fs.readFileSync('bones.html'))
    if(['/examples/anime-huskar.glb','/examples/anime-invoker.glb'].includes(req.url))return res.writeHead(200,{'Content-Type':'model/gltf-binary','Cache-Control':'no-cache'}).end(fs.readFileSync(req.url.slice(1)))
    if(req.url==='/dotacraft/status')return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({app:'DotaCraft',pid:process.pid,version}))
    if(req.url==='/voices')return res.end(JSON.stringify(voice?.groups||{}))
    if(req.url.startsWith('/listen/')&&voice)return voice.preview(req.url.slice(8),res)
    if(req.url.startsWith('/base-voice/')&&voice)return voice.preview(req.url.slice(12),res,true)
    if(req.url==='/recording.mjs')return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}).end(fs.readFileSync('recording.mjs'))
    if(['/projects.mjs','/effects.mjs','/map.mjs','/i18n.mjs','/viewer.mjs','/workshop.mjs','/skin.mjs','/fit.mjs','/sway.mjs','/bones.mjs'].includes(req.url))return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}).end(fs.readFileSync(req.url.slice(1)))
    if(req.url==='/update')return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(await fresh))
    if(effects&&req.url.startsWith('/effects/')){
      const key=req.url.slice(9)
      if(!effects.heroes.includes(key))return res.writeHead(404).end()
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(await effects.palette(key)))
    }
    if(world&&['/map.png','/courier.png','/roshan.png'].includes(req.url))return res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-cache'}).end(await world.picture(req.url.slice(1,-4)))
    if(req.url==='/library')return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(library.list()))
    if(req.url.startsWith('/library/')&&req.method==='POST'&&req.headers.origin===url)return res.writeHead(200,{'Content-Type':'model/gltf-binary'}).end(await library.get(req.url.slice(9)))
    if(/^\/examples\/skins\/[a-z-]+\.webp$/.test(req.url)&&fs.existsSync('.'+req.url))return res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-cache'}).end(fs.readFileSync('.'+req.url))
    if(req.url==='/installed'&&req.method==='GET')return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(mods.status()))
    if(req.url==='/install'&&req.method==='POST'&&req.headers.origin===url)return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(mods.install(await readBody(req))))
    if(req.url==='/uninstall'&&req.method==='POST'&&req.headers.origin===url)return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(mods.remove()))
    if(req.url==='/portraits')return res.end(portraits)
    if(req.url.startsWith('/wall/')||req.url.startsWith('/movie/'))return walls.serve(req.url,res)
    if(req.url.startsWith('/skills/')){
      const hero=heroes.find(h=>h.key===req.url.slice(8))
      if(!hero)return res.writeHead(404).end()
      return res.end(JSON.stringify(Object.fromEntries([...hero.keys,...Object.keys(hero.faces||{})].map(id=>[
        id,'data:image/png;base64,'+fs.readFileSync(png(id),'base64')
      ]))))
    }
    if(req.url==='/layout')return res.end(JSON.stringify(layout))
    if(req.url==='/editor.mjs') return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}).end(fs.readFileSync('editor.mjs'))
    if(req.url==='/catalog') return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(gallery)
    if(req.url==='/') return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(fs.readFileSync('index.html'))
    if(req.url==='/list') return res.end(JSON.stringify(list))
    if(req.url==='/build'&&req.method==='POST'&&req.headers.origin===url&&req.headers['content-type']==='application/json'){
      let body=''
      for await(const chunk of req){ body+=chunk; if(body.length>300000000) throw Error('Завеликий запит') }
      const data=JSON.parse(body)
      for(const hero of Object.keys(data.$effects||{})){
        if(!effects?.heroes.includes(hero))throw Error('Невідомий герой')
        await effects.ready(hero)
      }
      if(data.$world){
        if(!world)throw Error('Ландшафт недоступний')
        await world.ready(data.$world=readWorld(data.$world))
      }
      if(data.$models?.length&&!models)throw Error('3D-моделі недоступні')
      // Склад героя сервер бере сам: із запиту приходить лише його назва.
      for(const part of data.$models||[])if(part.names){
        if(!Array.isArray(part.names)||part.names.length>1000||part.hero!=='world'&&!heroes.some(h=>h.key===part.hero))throw Error('Невідомий герой')
        if(part.creature){
          const one=creatures[part.hero]?.find(c=>c.file===part.file)
          if(!one)throw Error('Цю деталь не можна замінити.')
          part.also=one.also
          continue
        }
        const weapons=part.keep===true?await models.weapons(part.hero):[]
        part.files=(await models.parts(part.hero)).filter(f=>!weapons.includes(f))
      }
      const bytes=await compile(data,data.$models?.length?await models.replaceable():null)
      return res.writeHead(200,{'Content-Type':'application/octet-stream'}).end(bytes)
    }
    res.writeHead(404).end()
  }catch(err){
    console.error(err.stdout?.toString().slice(-1800)||t(err.message))
    res.writeHead(500).end(err.message.slice(0,400))
  }
})
// Зупиняє лише процес Node.js, який справді слухає наш порт і назвався DotaCraft.
function stopOld(pid){
  if(!Number.isInteger(pid)||pid<=4||pid===process.pid)return false
  const query=`if((Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess -contains ${pid}){(Get-Process -Id ${pid}).ProcessName}`
  const name=execFileSync(path.join(process.env.SystemRoot||'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-Command',query],{windowsHide:true,encoding:'utf8',timeout:20000})
  if(name.trim().toLowerCase()!=='node')return false
  process.kill(pid)
  return true
}
let replacing=0
server.on('error',async err=>{
  if(err.code==='EADDRINUSE'&&replacing&&replacing<20){
    replacing++
    setTimeout(()=>server.listen(port,'127.0.0.1'),250)
    return
  }
  if(err.code==='EADDRINUSE'){
    try{
      const response=await fetch(url+'/dotacraft/status',{redirect:'error',signal:AbortSignal.timeout(5000)})
      const running=response.ok?await response.json():{}
      if(running.app==='DotaCraft'&&running.version!==version){
        console.log(t('Працює інша версія DotaCraft. Замінюю її.'))
        if(stopOld(running.pid)){
          replacing=1
          server.listen(port,'127.0.0.1')
          return
        }
      }else if(running.app==='DotaCraft'){
        console.log(t('DotaCraft вже працює. Відкриваю редактор.'))
        openEditor()
        return
      }
    }catch{}
    console.error(t('Порт {port} зайнятий. Закрий старе вікно DotaCraft і запусти ще раз.',{port}))
  }else console.error(t('Не вдалося запустити DotaCraft:'),err.message)
  process.exitCode=1
})
server.on('listening',openEditor)
server.listen(port,'127.0.0.1')



