// Проєкти в IndexedDB і їхній файл .dotacraft: стиснений gzip JSON.
import {lang,t,fromServer} from './i18n.mjs'

const parts=['items','menu','recordings','rest','mod','models','effects','world','about']
const maxText=400*1024*1024
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v)

// ---- Файл проєкту ----
async function toBase64(blob){
  const bytes=new Uint8Array(await blob.arrayBuffer())
  let text=''
  for(let i=0;i<bytes.length;i+=0x8000)text+=String.fromCharCode(...bytes.subarray(i,i+0x8000))
  return btoa(text)
}
// Вид файла в моді. Порядок задає порядок показу.
export const kinds=[
  ['картинки',f=>/^panorama\/images\/.*\.vtex_c$/.test(f)],
  ['звуки',f=>/\.vsnd_c$/.test(f)],
  ['карта',f=>f.startsWith('maps/')],
  ['моделі',f=>/\.(vmdl|vmesh|vanim|vagrp|vphys|vseq)_c$/.test(f)],
  ['ефекти',f=>/\.(vpcf|vsnap)_c$/.test(f)],
  ['текстури',f=>/\.vtex_c$/.test(f)],
  ['матеріали',f=>/\.vmat_c$/.test(f)],
  ['відео',f=>/\.webm$/.test(f)],
  ['тексти',f=>/\.txt$/.test(f)],
  ['інше',()=>true]
]
export function contents(files){
  const groups=new Map(kinds.map(([name])=>[name,[]]))
  for(const file of files)groups.get(kinds.find(([,is])=>is(file))[0]).push(file)
  return [...groups].filter(([,list])=>list.length)
}
export const countText=rows=>rows.map(([name,n])=>t(name)+' '+n).join(', ')

export async function encodeProject({name,items,menu,recordings,rest,mod,models,effects,world,about}){
  // Один дубль може бути на багатьох репліках, тому звук записується один раз.
  const clips=[],index=new Map(),lines={}
  for(const [id,blob] of Object.entries(recordings||{})){
    if(!index.has(blob)){index.set(blob,clips.length);clips.push(await toBase64(blob))}
    lines[id]=index.get(blob)
  }
  const other=rest&&{count:rest.count,packs:await Promise.all(rest.packs.map(toBase64))}
  const json=JSON.stringify({format:'dotacraft',version:1,name,items:items||{},menu:menu||{},clips,lines,rest:other,models,effects,world,about,
    mod:mod&&{files:mod.files,icons:mod.icons,sounds:await Promise.all(Object.entries(mod.sounds).map(async([id,blob])=>[id,await toBase64(blob)]))}})
  return new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

const fromBase64=(text,type='')=>new Blob([Uint8Array.from(atob(text),c=>c.charCodeAt(0))],{type})
const broken=()=>Error(t('Файл проєкту пошкоджений або має невідомий формат.'))
const need=ok=>{if(!ok)throw broken()}
const number=(v,min,max)=>{need(typeof v==='number'&&v>=min&&v<=max);return v}
const base64=(v,max,start='')=>{
  need(typeof v==='string'&&v.length<=max&&v.startsWith(start)&&v.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(v))
  return v
}
const color=v=>{need(/^#[0-9a-f]{6}$/i.test(v));return v}
const png='data:image/png;base64,',pngStart='iVBORw0KGgo'
function readPixels(v){
  need(isObject(v))
  return Object.fromEntries(Object.entries(v).map(([k,c])=>{need(/^\d{1,8}$/.test(k));return [k,color(c)]}))
}
// Файл міг надіслати хтось інший. Переносяться лише відомі поля з перевіреними значеннями.
function readItem(v){
  need(Array.isArray(v)&&v.length>=3)
  const out=[number(v[0],0,360),number(v[1],0,100),number(v[2],0,1000),readPixels(v[3]||{}),v[4]||'color']
  need(['color','gray','white','black'].includes(out[4]))
  if(v[5]==null)return out
  const x=v[5],extra={}
  need(isObject(x))
  if(x.base){
    need(typeof x.base==='string'&&x.base.startsWith(png))
    extra.base=png+base64(x.base.slice(png.length),4000000,pngStart)
  }
  if(x.layers){
    need(Array.isArray(x.layers)&&x.layers.length>0&&x.layers.length<=200)
    extra.layers=x.layers.map(l=>{
      need(isObject(l))
      return {name:String(l.name).slice(0,80),visible:!!l.visible,opacity:number(l.opacity,0,100),pixels:readPixels(l.pixels)}
    })
    extra.active=number(x.active||0,0,x.layers.length-1)
    need(Number.isInteger(extra.active))
  }
  if(x.fx){
    const {negative,glow,outline,gradient,startColor='#5b21b6',endColor='#00ffc8',intensity=65}=x.fx
    extra.fx={negative:!!negative,glow:!!glow,outline:!!outline,gradient:!!gradient,startColor:color(startColor),endColor:color(endColor),intensity:number(Number(intensity),0,100)}
  }
  if(x.hot){
    need(Array.isArray(x.hot)&&x.hot.length===2)
    extra.hot=x.hot.map(n=>{need(Number.isInteger(n));return number(n,0,255)})
  }
  out.push(extra)
  return out
}
function readClip(text){
  const bytes=Uint8Array.from(atob(base64(text,1800000)),c=>c.charCodeAt(0)),v=new DataView(bytes.buffer)
  const tag=i=>String.fromCharCode(...bytes.subarray(i,i+4)),n=bytes.length
  need(n>=46&&n<=44100*2*15+44&&n%2===0&&tag(0)==='RIFF'&&v.getUint32(4,true)===n-8&&tag(8)==='WAVE'&&tag(12)==='fmt '&&
    v.getUint32(16,true)===16&&v.getUint16(20,true)===1&&v.getUint16(22,true)===1&&v.getUint32(24,true)===44100&&
    v.getUint32(28,true)===88200&&v.getUint16(32,true)===2&&v.getUint16(34,true)===16&&tag(36)==='data'&&v.getUint32(40,true)===n-44)
  return new Blob([bytes],{type:'audio/wav'})
}
export async function decodeProject(file){
  let data
  try{
    const chunks=[],reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    for(let size=0;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      if(size>maxText){reader.cancel().catch(()=>{});throw broken()}
      chunks.push(value)
    }
    data=JSON.parse(await new Blob(chunks).text())
  }catch{throw broken()}
  need(isObject(data)&&data.format==='dotacraft')
  if(data.version!==1)throw Error(t('Цей файл створено в новішій версії DotaCraft.'))
  need(isObject(data.items)&&isObject(data.menu)&&Array.isArray(data.clips)&&isObject(data.lines))
  let rest
  if(data.rest!=null){
    const {count,packs}=data.rest
    need(Number.isInteger(count)&&count>0&&Array.isArray(packs)&&packs.length>0&&packs.length<=20000)
    // NBKqV — початок файла VPK.
    rest={count,packs:packs.map(p=>fromBase64(base64(p,170000000,'NBKqV')))}
  }
  let mod
  if(data.mod!=null){
    const {files,icons,sounds}=data.mod
    need(Array.isArray(files)&&files.length>0&&files.length<=100000&&files.every(f=>typeof f==='string'&&f.length<=400)&&isObject(icons)&&Array.isArray(sounds))
    mod={
      files,
      icons:Object.fromEntries(Object.entries(icons).map(([id,src])=>{
        need(/^mod:[\w/-]{1,150}$/.test(id)&&typeof src==='string'&&src.startsWith(png))
        return [id,png+base64(src.slice(png.length),4000000,pngStart)]
      })),
      sounds:Object.fromEntries(sounds.map(([id,text])=>{
        need(/^sounds\/[\w/-]{1,150}$/.test(id))
        return [id,fromBase64(base64(text,170000000))]
      }))
    }
  }
  let models
  if(data.models!=null){
    need(isObject(data.models)&&Object.keys(data.models).length<=500)
    const mesh=m=>{need(isObject(m));return {position:base64(m.position,5000000),normal:base64(m.normal,5000000),uv:base64(m.uv,3300000),index:base64(m.index,5000000),image:base64(m.image,8000000,pngStart),...m.two&&{two:true}}}
    const skin=m=>({joints:base64(m.joints,4000000),weights:base64(m.weights,8000000)})
    // Ланцюжки кісток, які гойдаються: від якої кістки героя ростуть і де їхні суглоби.
    const chains=v=>{need(Array.isArray(v)&&v.length<=64);return v.map(c=>{need(isObject(c)&&typeof c.bone==='string'&&c.bone.length<=200&&Array.isArray(c.points)&&c.points.length>1&&c.points.length<=6);return {bone:c.bone,points:c.points.map(p=>{need(Array.isArray(p)&&p.length===3);return p.map(n=>number(n,-1000,1000))})}})}
    const meshes=v=>{need(Array.isArray(v)&&v.length<=200);return v}
    models=Object.fromEntries(Object.entries(data.models).map(([file,p])=>{
      need(!file.includes('..')&&/^models\/[\w/.-]{1,200}\.vmdl_c$/.test(file)&&isObject(p)&&/^\w{1,60}$/.test(p.hero)&&isObject(p.build))
      const names=p.build.names,bone=v=>typeof v==='string'&&v.length<=200
      need(names?Array.isArray(names)&&names.length>0&&names.length<=1000&&names.every(bone):bone(p.build.bone))
      return [file,{
        hero:p.hero,name:String(p.name).slice(0,80),hide:!!p.hide,...names&&{bend:p.bend!==false,...p.keep&&{keep:true},...p.up&&{up:number(p.up,0,40)},...p.sway===false&&{sway:false}},
        objects:meshes(p.objects).map(o=>{
          need(isObject(o)&&['box','sphere','cylinder','cone','torus','model'].includes(o.type)&&Array.isArray(o.matrix)&&o.matrix.length===16)
          const item={type:o.type,color:color(o.color),shine:number(o.shine,0,1),glow:number(o.glow,0,1),matrix:o.matrix.map(v=>number(v,-100000,100000))}
          if(o.name)item.name=String(o.name).slice(0,60)
          if(o.type==='model'){
            if(o.names){need(Array.isArray(o.names)&&o.names.length<=1000&&o.names.every(bone));item.names=o.names}
            if(o.names&&o.sway)item.sway=chains(o.sway)
            item.data=meshes(o.data).map(m=>({...mesh(m),...m.cut&&{cut:true},...o.names&&skin(m)}))
          }
          return item
        }),
        build:{file,...names?{hero:p.hero,names,...p.build.creature===true&&{creature:true},...p.keep&&{keep:true},...p.build.sway&&{sway:chains(p.build.sway)}}:{bone:p.build.bone,hide:!!p.hide},meshes:meshes(p.build.meshes).map(m=>({...mesh(m),...names&&skin(m),...m.mask!==undefined&&{mask:base64(m.mask,8000000,pngStart)},shine:number(m.shine,0,1),glow:number(m.glow,0,1)}))}
      }]
    }))
  }
  let effects,world,about
  if(data.world!=null){
    need(isObject(data.world))
    world={}
    for(const key of ['ground','trees'])if(data.world[key]){need(['winter','autumn','spring','desert'].includes(data.world[key]));world[key]=data.world[key]}
    if(data.world.river)world.river=color(data.world.river)
    if(data.world.picture){
      const {image,size}=data.world.picture
      world.picture={image:base64(image,21000000,pngStart),size:number(size,256,8192)}
    }
  }
  if(data.effects!=null){
    need(isObject(data.effects)&&Object.keys(data.effects).length<=300)
    effects=Object.fromEntries(Object.entries(data.effects).map(([hero,c])=>{need(/^\w{1,60}$/.test(hero)&&typeof c==='string');return [hero,color(c)]}))
  }
  // Підпис автора: тільки текст і картинка PNG.
  if(data.about!=null){
    const {author,text,image}=data.about
    need([author,text].every(v=>v===undefined||typeof v==='string'))
    about={author:(author||'').slice(0,60),text:(text||'').slice(0,600),image:image?base64(image,3000000,pngStart):''}
  }
  const m=data.menu,clips=data.clips.map(readClip)
  return {
    name:cleanName(data.name),
    items:Object.fromEntries(Object.entries(data.items).map(([id,v])=>{need(/^[\w:/.-]{1,160}$/.test(id));return [id,readItem(v)]})),
    menu:{
      wallName:String(m.wallName||'').slice(0,300),hideTop:!!m.hideTop,hideBottom:!!m.hideBottom,
      photo:m.photo?base64(m.photo,14000000,pngStart):'',movie:m.movie?base64(m.movie,28000000,'GkXfo'):''
    },
    recordings:Object.fromEntries(Object.entries(data.lines).map(([id,i])=>{
      need(/^sounds\/[\w/.-]{1,200}$/.test(id)&&Number.isInteger(i)&&!!clips[i])
      return [id,clips[i]]
    })),
    rest,mod,models,effects,world,about
  }
}

// Готовий мод: сервер розбирає VPK, а браузер приводить картинки й звуки до свого формату.
async function readVpk(file,{readIcon,readSound}){
  if(file.size>120*1024*1024)throw Error(t('Файл VPK більший за 120 МіБ.'))
  const response=await fetch('/import-vpk',{method:'POST',body:file})
  if(!response.ok)throw Error(fromServer(await response.text()))
  const found=await response.json(),items={},recordings={},packs=[]
  let count=found.restCount
  const mod={files:found.mod.files,icons:{},sounds:{}}
  for(const [id,image] of Object.entries(found.mod.icons))mod.icons[id]=png+image
  const listen=({ids,audio})=>{
    const blob=fromBase64(audio)
    for(const id of ids)mod.sounds[id]=blob
  }
  found.mod.sounds.forEach(listen)
  if(found.rest)packs.push(fromBase64(found.rest))
  for(const [id,icon] of Object.entries(found.icons))
    items[id]=[168,0,100,{},'color',{base:await readIcon(fromBase64(icon.png,'image/png'),icon.width,icon.height)}]
  for(const {ids,audio,original} of found.sounds){
    // Задовгий звук лишається оригінальним, але його видно серед звуків мода.
    try{
      const clip=await readSound(fromBase64(audio))
      for(const id of ids)recordings[id]=clip
    }catch{packs.push(fromBase64(original));count+=ids.length;listen({ids,audio})}
  }
  const menu={...found.menu,wallName:found.menu.photo||found.menu.movie?file.name.slice(0,300):''}
  return {name:cleanName(file.name.replace(/(_dir)?\.vpk$/i,'')),items,menu,recordings,rest:count?{count,packs}:undefined,mod}
}

export const cleanName=v=>String(v??'').replace(/\s+/g,' ').trim().slice(0,60)||t('Без назви')
export function uniqueName(name,list){
  const used=new Set(list.map(p=>p.name))
  let result=name
  for(let n=2;used.has(result);n++)result=name+' ('+n+')'
  return result
}
export const fileName=name=>name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/[. ]+$/,'')+'.dotacraft'

function tally(key,value){
  if(key==='menu')return {menu:!!(value?.movie||value?.photo||value?.hideTop||value?.hideBottom)}
  if(key==='rest')return {rest:value?.count||0}
  if(key==='mod')return value?{contents:contents(value.files).map(([name,files])=>[name,files.length])}:{}
  if(key==='about')return {about:value?{author:value.author,text:value.text,image:!!value.image}:undefined}
  const ids=Object.keys(value||{})
  if(key==='effects')return {effects:ids.length}
  if(key==='world')return {world:ids.length}
  if(key==='models')return {models:ids.length}
  if(key==='recordings')return {sounds:ids.length}
  const cursors=ids.filter(id=>id.startsWith('cursor_')).length
  return {icons:ids.length-cursors,cursors}
}

// ---- Сховище ----
// Проєкт з id '' користується старими ключами items, menu, recordings,
// тому правки з попередніх версій лишаються на місці без перенесення.
export async function openProjects(){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('ItemTint',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('project')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
  const at=(id,key)=>id?id+':'+key:key
  // work отримує список проєктів і сховище в одній транзакції, тож дві вкладки не псують список одна одній.
  function change(work){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('project','readwrite'),store=tx.objectStore('project')
      let failure,result
      const safely=fn=>{try{return fn()}catch(e){failure=e;tx.abort()}}
      const request=store.get('projects')
      request.onsuccess=()=>safely(()=>{
        const list=request.result||[]
        result=work(list,store,safely)
        if(!failure)store.put(list,'projects')
      })
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(failure||tx.error)
    })
  }
  const read=key=>new Promise((resolve,reject)=>{
    const request=db.transaction('project').objectStore('project').get(key)
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
  const find=(list,id)=>{
    const project=list.find(p=>p.id===id)
    if(!project)throw Error(t('Цей проєкт видалено в іншій вкладці.'))
    return project
  }

  await change((list,store,safely)=>{
    if(list.length)return
    const first={id:'',name:t('Мій мод'),updated:Date.now(),icons:0,cursors:0,sounds:0,menu:false}
    list.push(first)
    for(const key of parts){
      const request=store.get(key)
      request.onsuccess=()=>safely(()=>{
        let value=request.result
        if(key==='items'&&!value){
          try{value=JSON.parse(localStorage.getItem('itemtint1'))}catch{}
          if(value)store.put(value,key)
        }
        Object.assign(first,tally(key,value))
        store.put(list,'projects')
      })
    }
  })
  const list=()=>read('projects')
  const projects=await list(),wanted=await read('active')
  // Поточний проєкт сталий до перезавантаження сторінки, навіть якщо інша вкладка відкрила інший.
  const current=(projects.find(p=>p.id===wanted)||projects[0]).id

  function storage(key,value){
    if(value===undefined)return read(at(current,key))
    return change((list,store)=>{
      Object.assign(find(list,current),tally(key,value),{updated:Date.now()})
      store.put(value,at(current,key))
    })
  }
  const activate=id=>change((list,store)=>{find(list,id);store.put(id,'active')})
  function add(name,data){
    const id=crypto.randomUUID()
    return change((list,store)=>{
      const project={id,name:uniqueName(cleanName(name),list),updated:Date.now(),icons:0,cursors:0,sounds:0,menu:false}
      for(const key of parts)if(data[key]){
        store.put(data[key],at(id,key))
        Object.assign(project,tally(key,data[key]))
      }
      list.push(project)
      return project
    })
  }
  const load=async id=>{
    const project=find(await list(),id),data={name:project.name}
    await Promise.all(parts.map(async key=>data[key]=await read(at(id,key))))
    return data
  }
  return {
    current,storage,list,activate,add,load,
    about:id=>read(at(id,'about')),
    describe:(id,about)=>change((list,store)=>{Object.assign(find(list,id),tally('about',about));store.put(about,at(id,'about'))}),
    rename:(id,name)=>change(list=>{find(list,id).name=uniqueName(cleanName(name),list.filter(p=>p.id!==id))}),
    async copy(id){const data=await load(id);return add(t('{name} — копія',{name:data.name}),data)},
    remove:id=>change((list,store)=>{
      if(id===current)throw Error(t('Спочатку відкрий інший проєкт.'))
      list.splice(list.indexOf(find(list,id)),1)
      for(const key of parts)store.delete(at(id,key))
    })
  }
}

// ---- Вікно «Мої проєкти» ----
export async function projectsDialog(projects,{unsaved,mayLeave,busy,checkImage,readIcon,readSound,readCover}){
  const $=id=>document.getElementById(id)
  const status=text=>$('projectsStatus').textContent=text
  let working=null
  // Повторні натискання під час роботи ігноруються, а вибраний файл чекає своєї черги.
  async function run(action,wait=false){
    while(working){
      if(!wait)return
      await working
    }
    let done
    working=new Promise(resolve=>done=resolve);$('projectsDialog').classList.add('working')
    try{await action()}
    catch(e){status(e.name==='QuotaExceededError'?t('Не вистачає місця у браузері.'):e.message)}
    finally{working=null;$('projectsDialog').classList.remove('working');done()}
  }
  function canLeave(){
    if(busy()){status(t('Дочекайся завершення збірки VPK.'));return false}
    return mayLeave()
  }
  async function open(id){
    await projects.activate(id)
    location.reload()
  }
  async function save(id){
    status(t('Готую файл…'))
    const data=await projects.load(id),a=document.createElement('a')
    a.href=URL.createObjectURL(await encodeProject(data));a.download=fileName(data.name);a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    status(t('Збережено файл «{name}».',{name:a.download})+(id===projects.current&&unsaved()?' '+t('Незбережених чернеток у ньому немає.'):''))
  }
  // Підпис автора міг прийти з чужого файла, тому показується лише як текст.
  function card(p){
    const box=document.createElement('div'),text=document.createElement('p')
    box.className='about'
    if(p.about.image){
      const image=new Image();image.alt='';box.append(image)
      projects.about(p.id).then(a=>{if(a?.image)image.src=png+a.image}).catch(()=>{})
    }
    text.textContent=[p.about.text,p.about.author&&t('Автор: {name}',{name:p.about.author})].filter(Boolean).join('\n')
    box.append(text)
    return box
  }
  let shared=null,cover=''
  const showCover=()=>{$('shareImage').hidden=!cover;if(cover)$('shareImage').src=png+cover}
  async function share(p){
    const about=await projects.about(p.id)||{}
    shared=p.id;cover=about.image||''
    $('shareTitle').textContent=t('Поділитися «{name}»',{name:p.name})
    $('shareAuthor').value=about.author||'';$('shareText').value=about.text||'';showCover()
    $('shareBox').hidden=false;$('shareBox').scrollIntoView({block:'nearest'});status('')
  }
  $('sharePick').onclick=()=>$('shareFile').click()
  $('shareFile').onchange=e=>{
    const file=e.target.files[0];e.target.value=''
    if(file)run(async()=>{try{cover=await readCover(file)}catch{throw Error(t('Не вдалося відкрити картинку.'))}showCover()},true)
  }
  $('shareCancel').onclick=()=>{$('shareBox').hidden=true}
  $('shareSave').onclick=()=>run(async()=>{
    await projects.describe(shared,{author:$('shareAuthor').value.trim().slice(0,60),text:$('shareText').value.trim().slice(0,600),image:cover})
    $('shareBox').hidden=true;await show();await save(shared)
  })
  async function show(){
    const list=await projects.list()
    $('projectName').textContent=list.find(p=>p.id===projects.current)?.name||t('Проєкт видалено')
    $('projectList').replaceChildren(...list.map(p=>{
      const row=document.createElement('div'),name=document.createElement('input'),info=document.createElement('small'),tools=document.createElement('div')
      const active=p.id===projects.current
      row.className='project';row.classList.toggle('active',active);row.dataset.id=p.id
      name.value=p.name;name.maxLength=60;name.setAttribute('aria-label',t('Назва проєкту'))
      name.onchange=()=>run(async()=>{await projects.rename(p.id,name.value);await show();status(t('Назву збережено.'))})
      info.textContent=[active?t('Відкрито зараз'):'',p.icons?t('іконки {n}',{n:p.icons}):'',p.sounds?t('звуки {n}',{n:p.sounds}):'',p.cursors?t('курсори {n}',{n:p.cursors}):'',p.menu?t('меню'):'',p.models?t('3D-деталі {n}',{n:p.models}):'',p.effects?t('ефекти героїв {n}',{n:p.effects}):'',p.world?t('карта'):'',p.contents?t('у моді: {list}',{list:countText(p.contents)}):p.rest?t('інші файли {n}',{n:p.rest}):'',
        p.icons||p.sounds||p.cursors||p.menu||p.rest||p.contents||p.models||p.effects||p.world?'':t('порожній'),t('змінено {date}',{date:new Date(p.updated).toLocaleString(lang==='en'?'en-GB':lang,{dateStyle:'short',timeStyle:'short'})})].filter(Boolean).join(' · ')
      tools.className='tools'
      const button=(text,kind,action)=>{
        const b=document.createElement('button')
        b.textContent=text;b.dataset.action=kind;b.setAttribute('aria-label',text+': '+p.name)
        b.onclick=()=>run(action);tools.append(b)
        return b
      }
      if(!active)button(t('Відкрити'),'open',async()=>{if(canLeave())await open(p.id)})
      button(t('Експорт'),'export',()=>save(p.id))
      button(t('Поділитися'),'share',()=>share(p))
      button(t('Копія'),'copy',async()=>{const made=await projects.copy(p.id);await show();status(t('Створено «{name}».',{name:made.name}))})
      if(!active)button(t('Видалити'),'remove',async()=>{
        if(!confirm(t('Видалити «{name}» разом з усіма правками? Повернути вийде, тільки якщо є файл експорту.',{name:p.name})))return
        await projects.remove(p.id);await show();status(t('Проєкт «{name}» видалено.',{name:p.name}))
      })
      row.append(name,info)
      if(p.about)row.append(card(p))
      row.append(tools)
      return row
    }))
  }
  $('projects').onclick=()=>run(async()=>{
    status('');$('shareBox').hidden=true;await show();$('projectsDialog').showModal()
    // Просить браузер не очищати сховище автоматично, коли бракує місця.
    navigator.storage?.persist?.().catch(()=>{})
  })
  $('newProject').onclick=()=>run(async()=>{
    if(!canLeave())return
    await open((await projects.add(t('Новий проєкт'),{})).id)
  })
  $('importProject').onclick=()=>$('projectFile').click()
  $('projectFile').onchange=e=>{
    const file=e.target.files[0];e.target.value=''
    if(file)run(async()=>{
      status(t('Перевіряю файл…'))
      const isVpk=new DataView(await file.slice(0,4).arrayBuffer())
      const vpk=isVpk.byteLength===4&&isVpk.getUint32(0,true)===0x55aa1234
      const data=vpk?await readVpk(file,{readIcon,readSound}):await decodeProject(file)
      const images=[...Object.values(data.items).map(v=>v[5]?.base).filter(Boolean),...Object.values(data.mod?.icons||{})]
      if(data.menu.photo)images.push(png+data.menu.photo)
      if(data.about?.image)images.push(png+data.about.image)
      try{for(const src of images)await checkImage(src)}catch{throw broken()}
      const made=await projects.add(data.name,data)
      await show();status(t('Імпортовано «{name}». Натисни «Відкрити», щоб перейти до нього.',{name:made.name})+(data.mod?' '+t('Файлів у моді: {n} ({list}). Чого не зміниш, те лишиться як було.',{n:data.mod.files.length,list:countText(made.contents)}):''))
    },true)
  }
  await show()
}
