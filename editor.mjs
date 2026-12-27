import {mapView as mapViewer,readRiverFile,riverPicture} from './map.mjs'
import {lang,t,fromServer,translatePage,setLanguage} from './i18n.mjs'
import {voiceEditor,pcm,base64} from './recording.mjs'
import {openProjects,projectsDialog,contents,countText} from './projects.mjs'
import {parse,shade} from './effects.mjs'

const $=id=>document.getElementById(id)
translatePage()
const gallery=await (await fetch('/catalog')).json()
const items=Object.keys(gallery)
let ids=items,hero=null
const layout=await (await fetch('/layout')).json()
const heroes=layout.heroes
const owners=new Map(heroes.flatMap(h=>[...h.keys,...Object.keys(h.faces||{})].map(id=>[id,h])))
const requests=new Map()
async function loadSpells(h){
  if(!requests.has(h.key))requests.set(h.key,fetch('/skills/'+h.key).then(async r=>{
    if(!r.ok)throw Error(t('Не вдалося завантажити здібності героя'))
    Object.assign(gallery,await r.json())
  }).catch(err=>{requests.delete(h.key);throw err}))
  await requests.get(h.key)
}
for(const [pos,name] of Object.entries(layout.events)){
  $(pos.toLowerCase()+'Banner').textContent=name
  $('show'+pos).parentElement.lastChild.textContent=' '+name
}
const aliases={blink:'Blink Dagger',black_king_bar:'Black King Bar · BKB',greater_crit:'Daedalus',lesser_crit:'Crystalys',ultimate_scepter:"Aghanim’s Scepter",rapier:'Divine Rapier',sheepstick:'Scythe of Vyse',buriza:'Daedalus',ancient_janggo:'Drum of Endurance',heart:'Heart of Tarrasque',sobi_mask:"Sage’s Mask",lifesteal:'Morbid Mask',travel_boots:'Boots of Travel',cyclone:"Eul’s Scepter",skadi:'Eye of Skadi'}
for(const h of heroes)for(const [id,label] of Object.entries(h.faces||{}))aliases[id]=t(label)
const title=id=>aliases[id]||(id.startsWith('mod:')?id.replace(/^mod:(\w+\/)?/,'').replaceAll('/',' · '):id).replace('spell:'+(owners.get(id)?.key||'')+'_','').replace(/^spell:/,'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())
const cursors=await (await fetch('/cursors')).json()
const cursorIds=Object.keys(cursors)
let cursorMode=false
const isCursor=id=>Object.hasOwn(cursors,id)
let modMode=false
const iconCount=()=>Object.keys(saved).filter(id=>!isCursor(id)).length
for(const [id,{n,rgba}] of Object.entries(cursors)){
  const c=document.createElement('canvas')
  c.width=c.height=n
  const data=Uint8ClampedArray.from(atob(rgba),ch=>ch.charCodeAt(0))
  c.getContext('2d').putImageData(new ImageData(data,n,n),0,0)
  gallery[id]=c.toDataURL()
}
for(const [id,name] of Object.entries({
 default:t('Основний'),default_enemy:t('Ворог'),default_team:t('Союзник'),attack_default:t('Атака'),
 attack_enemy:t('Атака ворога'),attack_team:t('Атака союзника'),attack_illegal:t('Атака недоступна'),
 buy:t('Купівля'),cannot_buy:t('Купівля недоступна'),coach:t('Тренер'),db_default:t('Меню'),
 db_default_highlight:t('Підсвічення меню'),db_ibeam:t('Поле вводу'),hand_closed:t('Захоплення'),
 hand_open:t('Долоня'),item_drop:t('Викинути предмет'),learn_ability:t('Вивчити здібність'),
 move:t('Рух'),spell_default:t('Здібність'),spell_enemy:t('Здібність на ворога'),spell_team:t('Здібність на союзника'),
 spell_illegal:t('Недоступна ціль'),spell_walkto:t('Рух до цілі')
}))aliases['cursor_'+id]=name
function hotPoint(){
  return ['hotX','hotY'].map(k=>Math.max(0,Math.min(Number($(k).max),Math.round(+$(k).value||0))))
}
function cursorPreview(){
  if(!cursorMode||!current||!isCursor(current))return
  const previewIcon=document.createElement('canvas')
  previewIcon.width=previewIcon.height=32
  previewIcon.getContext('2d').drawImage(preview,0,0,32,32)
  const [x,y]=hotPoint().map(v=>Math.min(31,Math.round(v*32/cursors[current].n)))
  $('cursorTest').style.cursor='url("'+previewIcon.toDataURL()+'") '+x+' '+y+', auto'
}
for(const key of ['hotX','hotY'])$(key).oninput=()=>{autoTint=false;cursorPreview()}
$('preview').onclick=e=>{
  if(!cursorMode)return
  const r=preview.getBoundingClientRect(),n=cursors[current].n
  $('hotX').value=Math.floor((e.clientX-r.left)*n/r.width)
  $('hotY').value=Math.floor((e.clientY-r.top)*n/r.height)
  autoTint=false;cursorPreview()
}
$('cursorDownload').onclick=async()=>{
  const body={}
  try{
    for(const id of cursorIds.filter(k=>saved[k])){
      const {n,sizes,hot}=cursors[id]
      const src=document.createElement('canvas')
      paint(await decode(gallery[id]),src,saved[id])
      const out=body[id]={hot:saved[id][5]?.hot||hot}
      for(const size of sizes){
        const c=document.createElement('canvas')
        c.width=c.height=size
        const ctx=c.getContext('2d')
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(src,0,0,size,size)
        out[size]=btoa(String.fromCharCode(...ctx.getImageData(0,0,size,size).data))
      }
    }
    if(!Object.keys(body).length)throw Error(t('Спочатку збережи курсор.'))
    const r=await fetch('/cursors',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!r.ok)throw Error(fromServer(await r.text()))
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await r.blob());a.download='DotaCraft-Cursors.zip';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    $('status').textContent=t('ZIP готовий · курсорів: {n}',{n:Object.keys(body).length})
  }catch(e){$('status').textContent=e.message}
}
$('cursorCount').textContent=t('Курсорів: {n} · окремий ZIP',{n:cursorIds.length})
$('openCursors').disabled=!cursorIds.length
$('openCursors').onclick=()=>openEditor(null,true)
cover('cursorCover',['cursor_attack_enemy','cursor_default','cursor_spell_default'].filter(isCursor))

const projects=await openProjects()
const storage=projects.storage
const images=new Map()
async function decode(src){
  if(!images.has(src)){
    const img=new Image()
    img.src=src
    await img.decode()
    images.set(src,img)
  }
  return images.get(src)
}
async function fitImage(file,w,h,cover){
  const img=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')
  ctx.imageSmoothingQuality='high'
  if(cover){
    const k=Math.max(w/img.width,h/img.height)
    ctx.drawImage(img,(w-img.width*k)/2,(h-img.height*k)/2,img.width*k,img.height*k)
  }else ctx.drawImage(img,0,0,w,h)
  img.close()
  return canvas.toDataURL()
}
// Вміст імпортованого мода: повний список файлів, а також іконки й звуки, яких немає в каталозі гри.
const mod=await storage('mod')
const modIcons=Object.keys(mod?.icons||{}).sort(),modSounds=mod?.sounds||{}
const isMod=id=>Object.hasOwn(mod?.icons||{},id)
Object.assign(gallery,mod?.icons)
let saved=await storage('items')||{}
// Іконки, яких зараз немає в каталозі, не показуються, але лишаються в проєкті.
const parked={}
for(const key in saved)if(!items.includes(key)&&!owners.has(key)&&!isCursor(key)&&!isMod(key)){parked[key]=saved[key];delete saved[key]}
await Promise.all(Object.values(saved).map(v=>v[5]?.base?decode(v[5].base):null))
let menu=await storage('menu')||{}
// Файли імпортованого VPK, які редактор не змінює, а лише додає до збірки.
const rest=await storage('rest')
let parts3d=await storage('models')||{}
// Герой → колір його ефектів.
let heroColors=await storage('effects')||{}
// Пора року, дерева й колір річки.
let land=await storage('world')||{}
// Стовпчик кадрів гіфки з пробної збірки: у грі він не працював.
if(land.picture?.time)delete land.picture
// Коли замінено цілого героя, зміни його окремих речей у мод не йдуть.
const activeParts=()=>{
  const whole=new Set(Object.values(parts3d).filter(p=>p.build.names&&!p.build.creature).map(p=>p.hero))
  return Object.values(parts3d).filter(p=>p.build.names||!whole.has(p.hero))
}
const partCount=()=>activeParts().length
const canBuild=()=>!!(partCount()||Object.keys(heroColors).length||Object.keys(land).length||voice.count()||menuActive()||iconCount()||rest)
const voice=await voiceEditor(storage,()=>{projectStatus();packOptions()},modSounds)
let faceMode=false
const menuActive=()=>!!(menu.movie||menu.photo||menu.hideTop||menu.hideBottom)
let movieData='',conversion
function playWall(data){
  movieData=data
  const v=$('wallVideo')
  v.pause();v.hidden=!data
  if(data){
    v.src='data:video/webm;base64,'+data
    v.play().catch(()=>{})
  }else{v.removeAttribute('src');v.load()}
}
$('uploadMovie').onclick=()=>$('movieFile').click()
$('movieFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  if(file.size>200*1024*1024){$('wallStatus').textContent=t('Файл більший за 200 МіБ');return}
  const ticket=++wallRequest
  conversion?.abort()
  conversion=new AbortController()
  $('saveMenu').disabled=true
  $('wallStatus').textContent=t('Підготовка WebM без звуку…')
  try{
    const r=await fetch('/transcode',{method:'POST',body:file,signal:conversion.signal})
    if(!r.ok)throw Error(fromServer(await r.text()))
    const blob=await r.blob()
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result.split(',')[1])
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(blob)
    })
    if(ticket!==wallRequest)return
    await showWall('')
    playWall(data)
    wallName=file.name+' · WebM · '+(blob.size/1048576).toFixed(1)+' МіБ'
    $('wallStatus').textContent=wallText()
  }catch(e){if(ticket===wallRequest)$('wallStatus').textContent=e.message}
  finally{if(ticket===wallRequest)$('saveMenu').disabled=false}
}

let wallName='',wallRequest=0
// Назва фону зберігається українською, тому її службові частини перекладаються під час показу.
const wallText=()=>wallName.split(' · ').map(s=>s.endsWith(' МіБ')?t('{n} МіБ',{n:s.slice(0,-4)}):t(s)).join(' · ')
const layerText=name=>/^Шар \d+$/.test(name)?t('Шар {n}',{n:name.slice(4)}):name
async function movieStill(id){
  const response=await fetch('/movie/'+id)
  if(!response.ok)throw Error(t('Відео відсутнє'))
  const url=URL.createObjectURL(await response.blob()),v=document.createElement('video')
  v.muted=true;v.preload='auto'
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error(t('Тайм-аут'))),8000)
      v.onloadeddata=()=>{clearTimeout(timer);resolve()}
      v.onerror=()=>{clearTimeout(timer);reject(Error(t('Формат відео')))}
      v.src=url
    })
    const c=document.createElement('canvas')
    c.width=1920;c.height=1080
    const k=Math.max(c.width/v.videoWidth,c.height/v.videoHeight)
    c.getContext('2d').drawImage(v,(1920-k*v.videoWidth)/2,(1080-k*v.videoHeight)/2,k*v.videoWidth,k*v.videoHeight)
    return c.toDataURL()
  }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url)}
}
async function useBackground(entry){
  const ticket=++wallRequest
  $('saveMenu').disabled=true
  $('wallStatus').textContent=t('Завантаження · {name}',{name:entry.name})
  try{
    let src,kind='прев’ю'
    if(entry.original){
      try{src=await movieStill(entry.id);kind='кадр з відео'}catch{}
    }
    if(!src){
      const res=await fetch('/wall/'+entry.id)
      if(!res.ok)throw Error()
      src=await fitImage(await res.blob(),1920,1080,true)
    }
    if(ticket!==wallRequest)return
    await showWall(src)
    wallName=entry.name+' · '+kind+(entry.author?' · '+entry.author:'')
    $('wallStatus').textContent=wallText()
    $('wallLibrary').open=false
    $('homeDialog').scrollTop=0
  }catch{if(ticket===wallRequest)$('wallStatus').textContent=t('Не вдалося прочитати фон. Вибери інший.')}
  finally{if(ticket===wallRequest)$('saveMenu').disabled=false}
}
function wallTiles(){
  const query=$('wallSearch').value.toLowerCase().trim()
  const matches=layout.backgrounds.filter(b=>b.name.toLowerCase().includes(query))
  $('wallCount').textContent='· '+matches.length
  $('wallGrid').replaceChildren(...matches.map(entry=>{
    const b=document.createElement('button'),img=new Image(),label=document.createElement('span')
    b.title=entry.name+(entry.author?' · '+entry.author:'')
    b.classList.toggle('original',entry.original)
    img.loading='lazy';img.alt='';img.src='/wall/'+entry.id
    label.textContent=entry.name
    b.append(img,label)
    b.onclick=()=>useBackground(entry)
    return b
  }))
  if(!matches.length){
    const msg=document.createElement('p')
    msg.textContent=layout.backgrounds.length?t('Нічого не знайдено'):t('Порожньо. Відкрий фони в Dota 2 Mod Manager, дай їм завантажитися й перезапусти DotaCraft.')
    $('wallGrid').append(msg)
  }
}
$('wallSearch').oninput=wallTiles
$('wallCount').textContent='· '+layout.backgrounds.length
$('wallLibrary').ontoggle=()=>{if($('wallLibrary').open)wallTiles()}
$('homeDialog').onclose=()=>{wallRequest++;conversion?.abort();playWall('');$('saveMenu').disabled=false}

let wallPhoto=''
const wallCtx=$('wall').getContext('2d')
async function showWall(src){
  playWall('')
  const img=src?await decode(src):null
  if(wallPhoto&&wallPhoto!==src)images.delete(wallPhoto)
  wallPhoto=src
  wallCtx.clearRect(0,0,1920,1080)
  if(img)wallCtx.drawImage(img,0,0)
}
function banners(){
  $('topBanner').hidden=!$('showTop').checked
  $('bottomBanner').hidden=!$('showBottom').checked
}
$('showTop').onchange=$('showBottom').onchange=banners
$('home').onclick=async()=>{
  $('wallLibrary').open=false
  $('wallSearch').value=''
  $('wallCount').textContent='· '+layout.backgrounds.length
  wallName=menu.wallName||''
  $('wallStatus').textContent=wallText()||t('Вибери готовий фон або власне фото')
  $('showTop').checked=!menu.hideTop
  $('showBottom').checked=!menu.hideBottom
  banners()
  await showWall(menu.photo?'data:image/png;base64,'+menu.photo:'')
  $('homeDialog').showModal();if(menu.movie)playWall(menu.movie)
}
$('defaultWall').onclick=()=>{wallRequest++;wallName='';$('saveMenu').disabled=false;$('wallStatus').textContent=t('Стандартний фон');showWall('')}
$('uploadWall').onclick=()=>$('wallFile').click()
$('wallFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return
  e.target.value=''
  $('saveMenu').disabled=true
  try{
    const ticket=++wallRequest
    const src=await fitImage(file,1920,1080,true)
    if(ticket!==wallRequest)return
    wallName='Власне фото';await showWall(src)
    $('wallStatus').textContent=t('Фото готове · 1920 × 1080')
  }catch{$('wallStatus').textContent=t('Не вдалося прочитати фото')}
  finally{$('saveMenu').disabled=false}
}
$('saveMenu').onclick=async()=>{
  const next={wallName,movie:movieData,photo:wallPhoto.split(',')[1]||'',hideTop:!$('showTop').checked,hideBottom:!$('showBottom').checked}
  try{await storage('menu',next)}catch{$('wallStatus').textContent=t('Не вдалося зберегти меню');return}
  menu=next
  $('homeDialog').close();grid()
  projectStatus(menuActive()?t('Меню додано до мода'):t('Відновлено стандартне меню'))
}
$('shop').onclick=async()=>{
  const draft=settings(),idAtOpen=current
  const cells=await Promise.all(ids.map(async id=>{
    const img=await decode(gallery[id]),canvas=document.createElement('canvas')
    const b=document.createElement('button')
    b.title=title(id)
    b.setAttribute('aria-label',b.title)
    paint(img,canvas,id===idAtOpen?draft:saved[id]||[0,0,100])
    b.append(canvas)
    b.onclick=()=>{$('shopDialog').close();if(id!==current)select(id)}
    return b
  }))
  const buttons=new Map(ids.map((id,i)=>[id,cells[i]]))
  $('shopGrid').replaceChildren(...layout.sections.flatMap(([label,keys])=>{
    const heading=document.createElement('small')
    heading.textContent=t(label)
    heading.style.cssText='grid-column:1/-1;margin:9px 0 2px;color:#d5bd8a;text-transform:uppercase;letter-spacing:1px'
    return [heading,...keys.map(key=>buttons.get(key))]
  }))
  $('shopDialog').showModal()
}
const effectKeys=['negative','glow','outline','gradient','startColor','endColor','intensity']
const defaults={negative:false,glow:false,outline:false,gradient:false,startColor:'#5b21b6',endColor:'#00ffc8',intensity:65}
const field=id=>$(id).type==='checkbox'?'checked':'value'
const effects=()=>Object.fromEntries(effectKeys.map(id=>[id,$(id)[field(id)]]))
function setEffects(fx={}){
  for(const id of effectKeys)$(id)[field(id)]=fx[id]??defaults[id]
}
for(const id of effectKeys)$(id).oninput=()=>{autoTint=false;render()}
function processEffects(ctx,w,h,fx){
  if(!fx||!(fx.negative||fx.outline||fx.glow||fx.gradient))return
  const amount=fx.intensity/100
  const image=ctx.getImageData(0,0,w,h),d=image.data
  const rgb=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16))
  const from=rgb(fx.startColor),to=rgb(fx.endColor)
  const source=d.slice()
  for(let i=0;i<d.length;i+=4){
    const x=i/4%w,y=Math.floor(i/4/w),t=(x/w+y/h)/2
    const edge=fx.outline&&[x>0?i-4:i,x<w-1?i+4:i,y>0?i-4*w:i,y<h-1?i+4*w:i].some(n=>
      Math.abs(source[n+3]-source[i+3])>90||Math.abs(source[n]-source[i])+Math.abs(source[n+1]-source[i+1])+Math.abs(source[n+2]-source[i+2])>205)
    for(let j=0;j<3;j++){
      let c=source[i+j]
      if(fx.negative)c=255-c
      if(fx.gradient)c=(from[j]*(1-t)+to[j]*t)*(.22+.95*c/255)
      if(edge)c=from[j]
      d[i+j]+=amount*(c-source[i+j])
    }
  }
  ctx.putImageData(image,0,0)
  if(fx.glow){
    ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=amount
    ctx.filter='blur(2px)';ctx.drawImage(ctx.canvas,0,0);ctx.restore()
  }
}
for(const [name,h,l,accent,fx] of [
  ['Blood',355,93,'#ec3556',{outline:true,startColor:'#71031b',intensity:34}],
  ['Ice',193,121,'#76deff',{glow:true,intensity:32}],
  ['Gold',43,115,'#ffcb53',{}],
  ['Neon',155,110,'#31ffc4',{glow:true,gradient:true,startColor:'#00ff9a',endColor:'#f522ff',intensity:58}],
  ['Void',269,84,'#ac75ff',{gradient:true,startColor:'#321060',endColor:'#cc60ff',intensity:52}]
]){
  const b=document.createElement('button');b.textContent=name
  b.style.setProperty('--accent',accent)
  b.onclick=()=>{
    autoTint=false;tint='color'
    controls.forEach((el,i)=>el.value=[h,100,l][i])
    setEffects(fx);render()
  }
  $('themes').append(b)
}
let base='',layers=[],active=0
const blank=name=>({name,visible:true,opacity:100,pixels:{}})
function snapshot(){return structuredClone({layers,active})}
function remember(){
  past.push(snapshot());if(past.length>50)past.shift()
  future.length=0;autoTint=false
}
function syncLayers(){
  const selected=layers[active]
  layer=selected.pixels
  $('layerList').replaceChildren(...layers.map((v,i)=>new Option((v.visible?'':'◌ ')+layerText(v.name),i)).reverse())
  $('layerList').value=active
  $('visibleLayer').checked=selected.visible
  $('opacity').value=selected.opacity
  $('alphaText').textContent=selected.opacity+'%'
  $('deleteLayer').disabled=layers.length===1
  $('upLayer').disabled=active===layers.length-1
  $('downLayer').disabled=active===0
  $('restoreIcon').hidden=!base
}
function layerChange(fn){remember();fn();syncLayers();render()}
$('layerList').onchange=e=>{active=Number(e.target.value);syncLayers()}
$('addLayer').onclick=()=>layerChange(()=>{
  let n=1;while(layers.some(v=>v.name==='Шар '+n))n++
  layers.push(blank('Шар '+n));active=layers.length-1
})
$('deleteLayer').onclick=()=>layerChange(()=>{layers.splice(active,1);active=Math.min(active,layers.length-1)})
for(const [id,k] of [['upLayer',1],['downLayer',-1]])$(id).onclick=()=>layerChange(()=>{
  const [moved]=layers.splice(active,1);active+=k;layers.splice(active,0,moved)
})
$('visibleLayer').onchange=e=>layerChange(()=>layers[active].visible=e.target.checked)
$('opacity').onchange=e=>layerChange(()=>layers[active].opacity=Number(e.target.value))
$('importIcon').onclick=()=>$('iconFile').click()
$('iconFile').onchange=async e=>{
  const file=e.target.files[0],id=current
  if(!file)return
  e.target.value=''
  try{
    const url=await fitImage(file,preview.width,preview.height,false)
    await decode(url)
    if(current!==id)return
    base=url;autoTint=false;tint='color';setEffects()
    $('strength').value=0;$('light').value=100
    syncLayers();render()
    $('status').textContent=t('PNG поставлено. Не забудь зберегти іконку.')
  }catch{$('status').textContent=t('Не вдалося прочитати PNG')}
}
$('restoreIcon').onclick=()=>{base='';syncLayers();render()}
$('tolerance').oninput=e=>$('tolText').textContent=e.target.value
function colorArea(x,y,connected){
  const {width:w,height:h}=preview
  const d=preview.getContext('2d').getImageData(0,0,w,h).data
  const start=x+y*w,tol=Number($('tolerance').value)
  const matches=i=>Math.max(...[0,1,2,3].map(j=>Math.abs(d[i*4+j]-d[start*4+j])))<=tol
  const color=$('ink').value
  if(!connected){
    for(let i=0;i<w*h;i++)if(matches(i))layer[i]=color
    return
  }
  const seen=new Uint8Array(w*h),queue=[start]
  while(queue.length){
    const i=queue.pop()
    if(seen[i])continue
    seen[i]=1
    if(!matches(i))continue
    layer[i]=color
    if(i%w)queue.push(i-1)
    if(i%w<w-1)queue.push(i+1)
    if(i>=w)queue.push(i-w)
    if(i<w*(h-1))queue.push(i+w)
  }
}

let current,only=false,busy=false
const controls=['hue','strength','light'].map($)
const values=()=>controls.map(el=>+el.value)
function paint(img,canvas,[h,s,l,layer={},tone='color',extra={}]){
  canvas.width=img.naturalWidth
  canvas.height=img.naturalHeight
  const ctx=canvas.getContext('2d')
  ctx.drawImage(images.get(extra.base)||img,0,0,canvas.width,canvas.height)
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),d=pixels.data
  const rgb=[5,3,1].map(k=>1-Math.max(0,Math.min(1,(k+h/60)%6,4-(k+h/60)%6)))
  for(let i=0;i<d.length;i+=4){
    if(tone!=='color'){
      const gray=(.2126*d[i]+.7152*d[i+1]+.0722*d[i+2])
      const target=tone==='gray'?gray:tone==='white'?255:0
      for(let j=0;j<3;j++){
        const base=tone==='gray'?d[i+j]:gray
        d[i+j]=(base*(1-s/100)+target*s/100)*l/100
      }
      continue
    }
    const max=Math.max(d[i],d[i+1],d[i+2]), min=Math.min(d[i],d[i+1],d[i+2])
    const span=Math.min(max,(max-min)*1.38)
    for(let j=0;j<3;j++)d[i+j]=(d[i+j]*(1-s/100)+(max-span*(1-rgb[j]))*s/100)*l/100
  }
  ctx.putImageData(pixels,0,0)
  processEffects(ctx,canvas.width,canvas.height,extra.fx)
  for(const item of extra.layers||[{pixels:layer,visible:true,opacity:100}]){
    if(!item.visible)continue
    ctx.globalAlpha=item.opacity/100
    for(const [index,color] of Object.entries(item.pixels)){
    ctx.fillStyle=color
    ctx.fillRect(index%canvas.width,Math.floor(index/canvas.width),1,1)
    }
  }
  ctx.globalAlpha=1
}
let layer={},drawing=false,tool='pen',scale=6,stroke=null,autoTint=true
const past=[],future=[],board=$('board'),preview=$('preview')
let tint='color',beforeAll=null
const settings=()=>[...values(),{},tint,{base,layers,active,fx:effects(),hot:isCursor(current)?hotPoint():undefined}]
$('applyAll').textContent=t('Застосувати до всіх іконок ({n})',{n:ids.length})
for(const btn of document.querySelectorAll('#tones button'))btn.onclick=()=>{
  if(tint===btn.dataset.tone)return
  tint=btn.dataset.tone
  autoTint=false
  $('strength').value=tint==='gray'?100:tint==='color'?85:45
  $('light').value=100
  render()
}
function refreshBoard(){
  if(!drawing)return
  const w=preview.width*scale,h=preview.height*scale
  if(board.width!==w || board.height!==h){board.width=w;board.height=h}
  const c=board.getContext('2d')
  c.imageSmoothingEnabled=false
  c.clearRect(0,0,w,h)
  c.drawImage(preview,0,0,w,h)
  if($('lines').classList.contains('active')){
    c.fillStyle='rgba(155,180,200,.28)'
    for(let i=0;i<w;i+=scale)c.fillRect(i,0,1,h)
    for(let i=0;i<h;i+=scale)c.fillRect(0,i,w,1)
  }
  $('zoom').textContent=scale+'×'
  $('undo').disabled=!past.length
  $('redo').disabled=!future.length
  $('minus').disabled=scale<=3
  $('plus').disabled=scale>=24
}
function mode(on){
  drawing=on
  $('drawing').hidden=!on
  $('tints').hidden=on
  $('tone').classList.toggle('active',!on)
  $('pixels').classList.toggle('active',on)
  document.querySelector('article').classList.toggle('drawing',on)
  if(autoTint)$('strength').value=on?0:85
  if(on)scale=Math.max(3,Math.min(10,Math.floor($('viewport').clientWidth/preview.width)))
  render()
}
$('tone').onclick=()=>mode(false)
$('pixels').onclick=()=>mode(true)
function chooseTool(next){
  tool=next
  $('brushTools').hidden=!['pen','erase'].includes(tool)
  $('rangeTools').hidden=!['fill','replace'].includes(tool)
  $('rangeHelp').textContent=tool==='fill'?t('Клацни, що залити'):t('Клацни на колір, який треба замінити')
  for(const id of ['pen','pick','erase','fill','replace'])$(id).classList.toggle('active',tool===id)
}
for(const id of ['pen','pick','erase','fill','replace'])$(id).onclick=()=>chooseTool(id)
$('ink').oninput=()=>{if(tool==='pick'||tool==='erase')chooseTool('pen')}
$('lines').onclick=()=>{$('lines').classList.toggle('active');refreshBoard()}
for(const [id,step] of [['plus',1],['minus',-1]])$(id).onclick=()=>{
  const v=$('viewport'),ratio=(scale+step)/scale
  const x=v.scrollLeft+v.clientWidth/2,y=v.scrollTop+v.clientHeight/2
  scale+=step;refreshBoard()
  v.scrollTo(x*ratio-v.clientWidth/2,y*ratio-v.clientHeight/2)
}
function historyStep(from,to){
  if(!from.length||stroke)return
  to.push(snapshot());({layers,active}=from.pop());syncLayers();render()
}
$('undo').onclick=()=>historyStep(past,future)
$('redo').onclick=()=>historyStep(future,past)
document.addEventListener('keydown',e=>{
  if($('editor').hidden||!drawing||!(e.ctrlKey||e.metaKey)||e.target.tagName==='INPUT')return
  if(['KeyZ','KeyY'].includes(e.code)){
    e.preventDefault()
    $(e.shiftKey||e.code==='KeyY'?'redo':'undo').click()
  }
})
function point(e){
  const r=board.getBoundingClientRect()
  return [Math.floor((e.clientX-r.left)*preview.width/r.width),Math.floor((e.clientY-r.top)*preview.height/r.height)]
}
function brushWidth(){
  const n=$('brushSize').valueAsNumber
  $('brushText').textContent=n+' px'
  $('brushDot').style.width=$('brushDot').style.height=n+'px'
  localStorage.setItem('itemtintBrush',n)
}
$('brushSize').value=localStorage.getItem('itemtintBrush')||1
$('brushSize').oninput=brushWidth
brushWidth()
function dab(x,y){
  const width=$('brushSize').valueAsNumber,mid=(width-1)/2
  const left=x-Math.floor(mid),top=y-Math.floor(mid)
  for(let dy=0;dy<width;dy++)for(let dx=0;dx<width;dx++){
    if((dx-mid)**2+(dy-mid)**2>(width/2)**2)continue
    const px=left+dx,py=top+dy
    if(px<0||py<0||px>=preview.width||py>=preview.height)continue
    const index=py*preview.width+px
    if(tool==='erase')delete layer[index]
    else layer[index]=$('ink').value
  }
}
function drag(e){
  const [x,y]=point(e)
  if(x<0||y<0||x>=preview.width||y>=preview.height)return
  $('position').textContent=x+', '+y
  if(!stroke||stroke.id!==e.pointerId)return
  const dx=x-stroke.x,dy=y-stroke.y,n=Math.max(1,Math.abs(dx),Math.abs(dy))
  for(let i=1;i<=n;i++){
    dab(Math.round(stroke.x+dx*i/n),Math.round(stroke.y+dy*i/n))
  }
  stroke.x=x;stroke.y=y
  render()
}
board.onpointerdown=e=>{
  if(e.button!==0||stroke)return
  const [x,y]=point(e)
  if(tool==='pick'){
    const data=preview.getContext('2d').getImageData(x,y,1,1).data
    $('ink').value='#'+Array.from(data.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('')
    chooseTool('pen');return
  }
  if(!layers[active].visible){$('status').textContent=t('Шар сховано. Покажи його, щоб малювати');return}
  remember()
  if(tool==='fill'||tool==='replace'){colorArea(x,y,tool==='fill');render();return}
  board.setPointerCapture(e.pointerId)
  stroke={id:e.pointerId,x,y};drag(e)
}
board.onpointermove=drag
board.onlostpointercapture=()=>{stroke=null}
board.onpointerup=board.onpointercancel=e=>{if(stroke?.id===e.pointerId)stroke=null}
function render(){
  $('huePanel').hidden=tint!=='color'
  for(const btn of document.querySelectorAll('#tones button')){
    btn.classList.toggle('active',btn.dataset.tone===tint)
    btn.setAttribute('aria-pressed',String(btn.dataset.tone===tint))
  }
  $('hint').textContent=tint==='white'||tint==='black'?t('Якщо й сила, і яскравість 100%, буде суцільний колір.'):''
  document.querySelectorAll('output').forEach((o,i)=>o.value=controls[i].value+(i?'%':'°'))
  if($('original').naturalWidth)paint($('original'),preview,settings())
  refreshBoard();cursorPreview()
}
const drafts=new Map()
let opened=''
function keepDraft(){
  if(current&&!autoTint&&JSON.stringify(settings())!==opened)drafts.set(current,structuredClone(settings()))
}
function select(id,restore=true){
  if(restore)keepDraft()
  current=id
  const data=drafts.get(id)||saved[id]
  $('name').textContent=title(id)
  $('original').src=gallery[id]
  const extra=data?.[5]||{}
  if(cursorMode){
    const c=cursors[id]
    ;['hotX','hotY'].forEach((key,i)=>{$(key).max=c.n-1;$(key).value=(extra.hot||c.hot)[i]})
  }
  layers=structuredClone(extra.layers||[{...blank('Шар 1'),pixels:data?.[3]||{}}])
  active=extra.active||0
  base=extra.base||''
  setEffects(extra.fx);syncLayers()
  tint=data?.[4]||'color'
  autoTint=!data
  past.length=future.length=0
  stroke=null
  controls.forEach((el,i)=>el.value=(data||[168,drawing?0:85,100])[i])
  opened=JSON.stringify(settings())
  $('remove').hidden=!saved[id]
  $('save').textContent=cursorMode?t('Зберегти курсор'):saved[id]?t('Оновити в моді'):t('Додати до мода')
  document.querySelector('.selected')?.classList.remove('selected')
  $(id+'-tile')?.classList.add('selected')
  render()
}
$('original').onload=render
controls.forEach(el=>el.oninput=()=>{autoTint=false;render()})
for(const h of [0,26,50,110,168,198,229,270,310,340]){
  const btn=document.createElement('button')
  btn.style.background='hsl('+h+' 86% 60%)'
  btn.title=h+'°'
  btn.onclick=()=>{autoTint=false;$('hue').value=h;if(!$('strength').valueAsNumber)$('strength').value=85;render()}
  $('palette').append(btn)
}
const first=['blink','black_king_bar','rapier','radiance','butterfly','desolator','ultimate_scepter','manta','skadi','heart','moon_shard','greater_crit','satanic','mjollnir','bfury','boots']
function grid(){
  projectStatus()
  const q=$('search').value.trim().toLowerCase()
  const matches=[...new Set([...first,...ids])].filter(id=>ids.includes(id)&&(!only||saved[id])&&(title(id)+' '+id.replaceAll('_',' ')).toLowerCase().includes(q))
  $('count').textContent=matches.length
  $('filter').textContent=t('У моді · {n}',{n:ids.filter(id=>saved[id]).length})
  $('filter').classList.toggle('active',only)
  $('build').disabled=$('install').disabled=busy||!canBuild()
  $('home').classList.toggle('active',menuActive())
  $('grid').replaceChildren(...matches.map(id=>{
    const b=document.createElement('button'),img=new Image()
    b.title=img.alt=title(id)
    b.id=id+'-tile'
    b.className='tile'+(id===current?' selected':'')+(saved[id]?' changed':'')
    b.onclick=()=>select(id)
    if(saved[id]){
      const canvas=document.createElement('canvas'), settings=saved[id]
      img.onload=()=>paint(img,canvas,settings)
      b.append(canvas)
    }else{b.append(img)}
    img.src=gallery[id]
    if(hero||cursorMode||modMode){
      const label=document.createElement('span')
      label.textContent=title(id)
      b.append(label)
    }
    return b
  }))
  if(!matches.length)$('grid').textContent=only?t('Немає доданих предметів за цим запитом'):t('Нічого не знайдено')
}
$('search').oninput=grid
$('filter').onclick=()=>{only=!only;grid()}
$('reset').onclick=()=>{
  if(drawing){layerChange(()=>layers[active].pixels={})}
  else{autoTint=false;tint='color';setEffects();controls.forEach((el,i)=>el.value=[168,0,100][i])}
  render()
}
async function update(next,message=t('Збережено в браузері'),undo=null){
  try{await storage('items',{...parked,...next})}catch(e){
    $('status').textContent=e.name==='QuotaExceededError'?t('Не вдалося зберегти. Перевір вільне місце у браузері.'):t('Не вдалося зберегти.')+' '+e.message
    return
  }
  for(const id of drafts.keys())if(saved[id]!==next[id])drafts.delete(id)
  saved=next
  beforeAll=undo
  $('undoAll').hidden=!beforeAll
  grid();select(current,false);$('status').textContent=message
}
$('save').onclick=()=>update({...saved,[current]:structuredClone(settings())})
$('remove').onclick=()=>{
  const next={...saved}
  delete next[current]
  update(next)
}
$('applyAll').onclick=()=>{
  const next={...saved}
  for(const id of ids){
    const previous=id===current?structuredClone(settings()):saved[id]
    next[id]=[...values(),previous?.[3]||{},tint,{...previous?.[5],fx:effects()}]
  }
  update(next,t('Збережено іконок: {n}. Твої малюнки на місці.',{n:ids.length}),saved)
}
$('undoAll').onclick=()=>{
  if(beforeAll)update(beforeAll,t('Повернув усе як було'))
}
// Збирає мод і віддає готовий файл та перелік того, що в ньому.
async function pack2vpk(){
  projectStatus(Object.keys(heroColors).length?t('Збираю мод. З ефектами це може тривати до хвилини…'):t('Компіляція текстур…'))
  {
    const body=menuActive()?{$menu:menu}:{}
    if(voice.count())body.$voices=await voice.export()
    if(partCount())body.$models=activeParts().map(p=>p.build)
    if(Object.keys(heroColors).length)body.$effects=heroColors
    if(Object.keys(land).length)body.$world=land
    if(rest)body.$rest=await Promise.all(rest.packs.map(base64))
    for(const [id,settings] of Object.entries(saved)){
      if(isCursor(id))continue
      if(!gallery[id]&&owners.has(id))await loadSpells(owners.get(id))
      const img=new Image(),canvas=document.createElement('canvas')
      img.src=gallery[id];await img.decode()
      paint(img,canvas,settings)
      body[id]=canvas.toDataURL().split(',')[1]
    }
    const res=await fetch('/build',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!res.ok)throw Error(fromServer(await res.text()))
    return {blob:await res.blob(),inside:[t('іконки {n}',{n:Object.keys(body).filter(k=>!k.startsWith('$')).length}),body.$voices&&t('звуки {n}',{n:body.$voices.reduce((n,v)=>n+v.ids.length,0)}),body.$menu&&t('меню'),body.$models&&t('3D-деталі {n}',{n:body.$models.length}),body.$effects&&t('ефекти героїв {n}',{n:Object.keys(heroColors).length}),body.$world&&t('карта'),rest&&t('інші файли {n}',{n:rest.count})].filter(Boolean)}
  }
}
async function whileBusy(action){
  busy=true;for(const id of ['build','install','uninstall'])$(id).disabled=true
  try{await action()}
  catch(e){projectStatus(t('Помилка збірки — {message}',{message:e.message}))}
  finally{busy=false;$('build').disabled=$('install').disabled=!canBuild();$('uninstall').disabled=false}
}
$('build').onclick=()=>whileBusy(async()=>{
  const {blob,inside}=await pack2vpk(),a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download='DotaCraft.vpk';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  projectStatus([t('DotaCraft.vpk готовий'),...inside].join(' · '))
})
// Мод можна покласти в гру одразу, без сторонніх програм.
const toGame=async(url,body)=>{
  const response=await fetch(url,{method:'POST',body})
  if(!response.ok)throw Error(fromServer(await response.text()))
  return response.json()
}
$('install').onclick=()=>whileBusy(async()=>{
  const {blob}=await pack2vpk(),{file,folder,over}=await toGame('/install',blob)
  $('uninstall').hidden=false
  projectStatus(t('Мод уже в грі: {file}. Запускай Доту.',{file:folder+'/'+file})+(over.length?' '+t('У {list} є такі самі файли, і гра візьме їх замість твоїх.',{list:over.join(', ')}):''))
})
$('uninstall').onclick=()=>whileBusy(async()=>{
  await toGame('/uninstall');$('uninstall').hidden=true
  projectStatus(t('Мод прибрано з гри.'))
})
fetch('/installed').then(r=>r.json()).then(s=>{$('uninstall').hidden=!s.installed}).catch(()=>{})
fetch('/update').then(r=>r.json()).then(v=>{
  if(!v)return
  $('updateText').textContent=t('Вийшла версія {v}.',{v:v.version});$('updateLink').href=v.url;$('updateBar').hidden=false
}).catch(()=>{})

// Колір ефектів героя
let shades=[]
function effectView(){
  const color=$('effectColor').value,key=selectedHero?.key
  $('effectShades').replaceChildren(...shades.map(c=>{
    const box=document.createElement('div'),before=document.createElement('i'),after=document.createElement('i')
    before.style.background='rgb('+c+')';after.style.background='rgb('+shade(c,parse(color))+')';box.append(before,after)
    return box
  }))
  $('effectSave').disabled=!shades.length||heroColors[key]===color
  $('effectSave').textContent=heroColors[key]?t('Оновити в моді'):t('Додати до мода')
  $('effectForget').hidden=!heroColors[key]
}
$('effectPresets').append(...['#a040ff','#ff3030','#ff8a1f','#ffd21f','#3ee05a','#22d3ee','#3b6cff','#ff4fc3'].map(color=>{
  const b=document.createElement('button')
  b.style.background=b.title=color;b.setAttribute('aria-label',color);b.onclick=()=>{$('effectColor').value=color;effectView()}
  return b
}))
$('effectColor').oninput=effectView
async function openEffects(h){
  const ticket=++requestId
  $('effectStudio').hidden=false;shades=[]
  $('effectColor').value=heroColors[h.key]||'#a040ff'
  $('effectCount').textContent=t('Читаю ефекти героя…');effectView()
  try{
    const response=await fetch('/effects/'+h.key)
    if(!response.ok)throw Error(fromServer(await response.text()))
    const {files,colors}=await response.json()
    if(ticket!==requestId)return
    shades=colors;$('effectCount').textContent=t('Зверху кольори зараз, знизу після зміни. Файлів ефектів: {n}.',{n:files});effectView()
  }catch(e){if(ticket===requestId)$('effectCount').textContent=e.message}
}
async function setEffect(color){
  const next={...heroColors}
  if(color)next[selectedHero.key]=color;else delete next[selectedHero.key]
  try{
    await storage('effects',next);heroColors=next;effectView()
    projectStatus(color?t('Колір додано до мода.'):t('Повернуто оригінал.'))
  }catch(e){projectStatus(e.name==='QuotaExceededError'?t('Не вистачає місця у браузері.'):e.message)}
}
$('effectSave').onclick=()=>setEffect($('effectColor').value)
$('effectForget').onclick=()=>setEffect(null)

// Карта: натискаєш на воду, ліс, землю чи будівлю, і відкривається потрібна вкладка. Кур'єр і варди мають власні розділи.
let mapped=null,mapTab='river',riverImage=null,pictured,inWorld=false
const worldModels=(layout.creatures.world||[]),byId=id=>worldModels.find(c=>c.id===id),ofKind=text=>worldModels.filter(c=>RegExp(text).test(c.file))
const tabModels={trees:ofKind('props_tree/'),towers:ofKind('_tower'),bases:ofKind('_ancient')}
const tabOf=id=>id==='ground'?'season':Object.keys(tabModels).find(k=>tabModels[k].some(c=>c.id===id))||id
const tabTexts={towers:t('Одна модель стане на всі 11 веж цієї сторони, побиті теж.'),bases:t('Модель стане замість головної будівлі. Сяйво навколо неї лишиться.'),trees:t('Одна модель стане замість усіх дерев цієї сторони. Бери просту, до 20 000 трикутників.')}
const madeIds=()=>new Set(worldModels.filter(c=>parts3d[c.file]).map(c=>c.id))
function mapPanel(){
  $('seasonBox').hidden=mapTab!=='season';$('riverBox').hidden=mapTab!=='river'
  for(const key of ['ground','trees'])$(key+'Seasons').replaceChildren(...[['',t('Як у грі')],['winter',t('Зима')],['autumn',t('Осінь')],['spring',t('Весна')],['desert',t('Пустеля')]].map(([v,name])=>{
    const b=document.createElement('button');b.textContent=name;b.setAttribute('aria-pressed',(land[key]||'')===v);b.onclick=()=>setLand({[key]:v});return b
  }))
  $('riverOn').checked=!!land.river;if(land.river)$('riverColor').value=land.river
  $('riverClear').hidden=$('riverSizeBox').hidden=$('riverNote').hidden=!land.picture
  if(land.picture)$('riverSize').value=land.picture.size
}
function markTab(tab){
  mapTab=tab;$('mapText').textContent=tabTexts[tab]||''
  for(const b of $('mapTabs').children)b.classList.toggle('active',b.dataset.tab===tab)
}
async function mapView(){
  mapPanel()
  if(!mapped)return
  if(pictured!==land.picture?.image){
    const picture=land.picture,made=await riverPicture(picture)
    if(picture?.image!==land.picture?.image)return
    pictured=picture?.image;riverImage=made
  }
  mapped.set(land,madeIds(),riverImage)
}
// id — те, на що натиснули: вкладка або конкретна модель на карті.
async function openPlace(id){
  const tab=tabOf(id),list=tabModels[tab]
  $('mapBar').hidden=false
  if(!list){markTab(tab);return openMap()}
  markTab(tab)
  const c=byId(id)||list.find(c=>shownModel==='world:'+c.id)||list[0]
  if(await openWorldModel(list,c)!==false)return
  // Людина не схотіла кидати незбережене, тож лишаємося там, де воно є.
  const before=byId(shownModel.slice(6)),old=before&&tabOf(before.id)
  return tabModels[old]?openPlace(before.id):openPlace('river')
}
async function setLand(change){
  const next={...land,...change}
  for(const key of Object.keys(next))if(!next[key])delete next[key]
  // Одразу, щоб дві швидкі зміни не затерли одна одну.
  const before=land;land=next
  try{
    const saving=storage('world',next);await mapView();await saving;projectStatus()
    $('mapStatus').textContent=Object.keys(land).length?t('Додано до мода.'):t('Повернуто оригінал.')
  }catch(e){land=before;$('mapStatus').textContent=e.name==='QuotaExceededError'?t('Не вистачає місця у браузері.'):e.message;mapView()}
}
async function openMap(){
  requestId++;inWorld=true
  viewer?.stop();$('modelStudio').hidden=$('start').hidden=true
  $('mapStudio').hidden=$('back').hidden=false
  $('back').title=t('Назад до головного меню');$('mapStatus').textContent=''
  mapPanel()
  try{
    if(!mapped){
      const image=await decode('/map.png')
      mapped??=mapViewer($('mapCanvas'),image,{pick:openPlace,hover:id=>{$('mapHint').textContent={river:t('Річка'),ground:t('Земля'),trees:t('Дерева')}[id]||byId(id)?.names[lang]||''}})
    }
    await mapView()
  }catch{$('mapStatus').textContent=t('Не вдалося відкрити карту.')}
}
// Кур'єрів чотири, тож над моделлю є перемикач. Варди всі однакові.
async function openWorldModel(list,c){
  $('modelModBox').hidden=true
  if(!await openStudio())return
  inWorld=true
  const who=$('modelWho'),show=c=>show3d('world:'+c.id,()=>viewer.hero('world',c.names[lang],c.id))
  $('mapStudio').hidden=true;$('back').title=t('Назад до головного меню')
  $('modelWhoBox').hidden=list.length<2
  who.replaceChildren(...list.map(c=>new Option((parts3d[c.file]?'✓ ':'')+c.names[lang],c.id)))
  who.onchange=async()=>{await show(byId(who.value));who.value=shownModel.slice(6)}
  if(shownModel!=='world:'+c.id&&await show(c)===false)return false
  who.value=c.id
}
$('riverOn').onchange=e=>setLand({river:e.target.checked?$('riverColor').value:''})
$('riverColor').onchange=e=>setLand({river:e.target.value})
$('riverPresets').append(...['#2f9be0','#16c7b0','#7a3cff','#ff3fa4','#d3141f','#ff7a18','#38c12f','#101820'].map(color=>{
  const b=document.createElement('button')
  b.style.background=b.title=color;b.setAttribute('aria-label',color);b.onclick=()=>{$('riverColor').value=color;setLand({river:color})}
  return b
}))
$('riverPick').onclick=()=>$('riverFile').click()
$('riverFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  if(file.size>60*1024*1024){$('mapStatus').textContent=t('Картинка більша за 60 МіБ.');return}
  $('mapStatus').textContent=t('Готую картинку…')
  try{await setLand({picture:{...await readRiverFile(file,t('Не вдалося відкрити картинку.')),size:land.picture?.size||1536}});if(land.picture&&file.type==='image/gif')$('mapStatus').textContent=t('Вода в Доті не вміє програвати гіфки, тому взято перший кадр.')}
  catch(e){$('mapStatus').textContent=e.message}
}
$('riverClear').onclick=()=>setLand({picture:null})
$('riverSize').onchange=e=>setLand({picture:{...land.picture,size:Number(e.target.value)}})
$('openMap').disabled=!layout.world||!layout.models
$('openCourier').disabled=$('openWards').disabled=$('openCreeps').disabled=!worldModels.length
$('openMap').onclick=()=>{window.scrollTo(0,0);openPlace('river')}
for(const b of $('mapTabs').children)b.onclick=()=>openPlace(b.dataset.tab)
for(const [id,text] of [['openCourier','donkey'],['openWards','default_ward'],['openCreeps','creeps/|sentinel']])$(id).onclick=()=>{const list=ofKind(text);openWorldModel(list,list.find(c=>shownModel==='world:'+c.id)||list[0]).then(ok=>{if(ok===false)leave()})}
if(layout.world)$('openMap').querySelector('.cover').style.backgroundImage='url(/map.png)'

function projectStatus(message){
  const count=iconCount()
  const skills=Object.keys(saved).filter(id=>owners.has(id)).length,own=Object.keys(saved).filter(isMod).length
  const cursorTotal=cursorIds.filter(k=>saved[k]).length
  // Для імпортованого мода нулі не показуються: замість них видно, що в ньому є.
  const edited=mod?[count-skills-own&&t('предмети {n}',{n:count-skills-own}),skills&&t('іконки героїв {n}',{n:skills}),own&&t('іконки мода {n}',{n:own}),voice.count()&&t('звуки {n}',{n:voice.count()}),cursorTotal&&t('курсори в ZIP {n}',{n:cursorTotal}),menuActive()&&t('меню'),partCount()&&t('3D-деталі {n}',{n:partCount()}),Object.keys(land).length&&t('карта')].filter(Boolean):[]
  $('startStatus').textContent=message||(mod?t('Для правки готово · {list}',{list:edited.join(' · ')||t('змін ще немає')}):t('У моді · предмети {items} · іконки героїв {skills} · звуки {sounds} · курсори в ZIP {cursors}',{items:count-skills,skills,sounds:voice.count(),cursors:cursorTotal})+(menuActive()?' · '+t('меню'):'')+(partCount()?' · '+t('3D-деталі {n}',{n:partCount()}):'')+(rest?' · '+t('інші файли {n}',{n:rest.count}):''))
  if(message){$('characterStatus').textContent=message;$('status').textContent=message;if(!$('voiceStudio').hidden)voice.status(message)}
  $('build').disabled=$('install').disabled=busy||!canBuild()
  $('landscape').classList.toggle('photo',!!menu.photo)
  $('landscape').style.backgroundImage=menu.photo?'url(data:image/png;base64,'+menu.photo+')':''
}
const remembered=new Map()
let selectedHero=null,view=''
function exitTab(){
  if(!$('voiceStudio').hidden&&!voice.leave())return false
  requestId++
  if(current){
    keepDraft()
    remembered.set(editorKey(),current)
    current=null
  }
  $('editor').hidden=true
  viewer?.stop();$('modelStudio').hidden=$('effectStudio').hidden=true
  view=''
  return true
}
function editorKey(){
  return cursorMode?'cursors':modMode?'mod':hero?hero.key+(faceMode?':portrait':''):'items'
}
async function characterTab(tab){
  // Після перегляду чужої моделі вкладка повертає самого героя.
  const lost=tab==='tabModel'&&shownModel.split('/')[0]!=='hero:'+selectedHero.key
  if(tab===view&&!lost||!exitTab())return
  const h=selectedHero
  view=tab
  for(const button of $('characterTabs').children)button.classList.toggle('active',button.id===tab)
  $('characterStatus').textContent=''
  if(tab==='tabModel')await openHeroModel(h)
  else if(tab==='tabEffects')await openEffects(h)
  else if(tab==='openVoice'||tab==='tabSfx')voice.open(h,tab==='tabSfx')
  else await openEditor(h,false,tab==='tabPortrait')
}
for(const button of $('characterTabs').children)button.onclick=()=>characterTab(button.id)
function customize(h){
  selectedHero=h
  $('heroPicker').hidden=true
  $('characterBar').hidden=false
  $('characterName').textContent=h.name
  $('face').src=portraits[h.key]
  $('back').title=t('Назад до героїв')
  $('tabPortrait').disabled=!Object.keys(h.faces||{}).length
  $('openVoice').disabled=!voice.has(h)
  $('tabModel').disabled=!layout.models
  $('tabEffects').disabled=!layout.effects.includes(h.key)
  $('tabSfx').disabled=!voice.has(h,true)
  characterTab('tabIcons')
}
function backToHeroes(){
  if(!exitTab())return
  selectedHero=null
  $('characterBar').hidden=true
  pickHero()
}
$('otherHero').onclick=backToHeroes

// Коментатор і серії вбивств: той самий запис, але замість героя вибирають набір.
let pack=null
if(Object.keys(modSounds).length)(layout.announcers??=[]).push({kind:'mod',key:'mod:sounds',name:t('Звуки мода')})
const packs=kind=>(layout.announcers||[]).filter(p=>p.kind===kind)
function packOptions(){
  if(!pack)return
  $('packList').replaceChildren(...packs(pack.kind).map(p=>new Option((voice.marked(p)?'✓ ':'')+(p.base?t('Стандартний')+' · ':'')+p.name,p.key)))
  $('packList').value=pack.key
}
function openPack(p){
  keepDraft();requestId++
  pack=p
  $('start').hidden=true
  $('announcerBar').hidden=$('back').hidden=false
  $('back').title=t('Назад до головного меню')
  $('packList').hidden=document.querySelector('label[for=packList]').hidden=p.kind==='mod'
  $('packTitle').textContent=p.kind==='mod'?p.name:p.kind==='kills'?t('Серії вбивств'):t('Коментатор')
  $('packHelp').textContent=p.kind==='mod'?t('Тут звуки, які не підійшли до жодного розділу. Їх можна послухати й замінити.'):p.kind==='kills'?t('First Blood, Rampage, Godlike та інші вигуки під час серій.'):t('Голос подій матчу: вежі, бараки, Рошан, вибір героїв.')
  packOptions();voice.open(p)
  window.scrollTo(0,0)
}
$('packList').onchange=()=>{
  const next=packs(pack.kind).find(p=>p.key===$('packList').value)
  if(voice.leave())openPack(next)
  else $('packList').value=pack.key
}
for(const [button,count,kind] of [['openKills','killsCount','kills'],['openAnnouncer','announcerCount','events']]){
  const list=packs(kind)
  $(button).disabled=!list.length
  $(count).textContent=list.length?t('Наборів: {n} · запис та імпорт',{n:list.length}):t('Озвучення недоступне')
  $(button).onclick=()=>openPack(list.find(p=>voice.marked(p))||list[0])
}

// Повний вміст імпортованого VPK. Назви файлів написав автор мода, тому це лише текст.
if(mod){
  const groups=contents(mod.files)
  $('modContents').hidden=false
  $('modTotal').textContent=t('Файлів у моді: {n}',{n:mod.files.length})+' · '+countText(groups.map(([name,files])=>[name,files.length]))
  $('modFiles').replaceChildren(...groups.map(([name,files])=>{
    const block=document.createElement('details'),head=document.createElement('summary'),list=document.createElement('pre')
    head.textContent=t(name)+' · '+files.length
    list.textContent=files.join('\n')
    block.append(head,list)
    return block
  }))
  const sound=packs('mod')[0]
  $('openModIcons').hidden=!modIcons.length
  $('openModIcons').textContent=t('Іконки мода')+' · '+modIcons.length
  $('openModIcons').onclick=()=>openEditor(null,false,false,true)
  $('openModSounds').hidden=!sound
  $('openModSounds').textContent=t('Звуки мода')+' · '+Object.keys(modSounds).length
  $('openModSounds').onclick=()=>openPack(sound)
}

// 3D-перегляд. Бібліотека завантажується під час першого відкриття.
let viewer=null
const modModels=(mod?.files||[]).filter(f=>f.endsWith('.vmdl_c'))
async function openStudio(){
  const mine=++requestId
  try{
    viewer??=(await import('./viewer.mjs')).createViewer({loadMod:()=>rest.packs[0],saved:()=>parts3d,store:async next=>{await storage('models',next);parts3d=next;projectStatus()}})
    if(mine!==requestId)return false
    $('start').hidden=true;$('modelStudio').hidden=$('back').hidden=false
    viewer.start();return true
  }catch{projectStatus(t('3D не запустилося. Глянь, чи ввімкнено WebGL у браузері.'));return false}
}
// Те, що зараз на полотні: герой, модель мода або свій файл.
let shownModel=''
async function show3d(id,open){
  const before=shownModel
  shownModel=id
  const opened=await open()
  if(opened===false)shownModel=before
  return opened
}
async function openHeroModel(h){
  $('modelModBox').hidden=true
  // Герой і його істоти: у кожного своя модель, тож міняти їх можна окремо.
  const list=layout.creatures?.[h.key]||[],who=$('modelWho')
  if(!await openStudio())return
  $('modelWhoBox').hidden=!list.length
  if(shownModel.split('/')[0]==='hero:'+h.key)return
  who.replaceChildren(new Option(h.name,''),...list.map(c=>new Option(c.names[lang],c.id)))
  who.onchange=async()=>{
    const c=list.find(c=>c.id===who.value)
    await show3d('hero:'+h.key+(c?'/'+c.id:''),()=>viewer.hero(h.key,c?h.name+' · '+c.names[lang]:h.name,c?.id))
    who.value=shownModel.split('/')[1]||''
  }
  // Якщо людина не схотіла кидати незбережене в іншого героя, повертаємося до іконок.
  if(await show3d('hero:'+h.key,()=>viewer.hero(h.key,h.name))===false&&selectedHero===h)characterTab('tabIcons')
}
$('openModModels').hidden=!modModels.length||!rest||!layout.models
$('openModModels').textContent=t('Моделі мода')+' · '+modModels.length
$('openModModels').onclick=async()=>{
  $('modelModBox').hidden=false;$('modelWhoBox').hidden=true
  $('back').title=t('Назад до головного меню')
  if(await openStudio()&&!shownModel.startsWith('mod:'))$('modelMod').value=''
}
$('modelMod').replaceChildren(new Option(t('Вибери модель'),''),...modModels.map(f=>new Option(f.replace(/^models\//,'').replace('.vmdl_c',''),f)))
$('modelMod').onchange=async e=>{
  const file=e.target.value
  if(file)await show3d('mod:'+file,()=>viewer.fromMod(file))
  e.target.value=shownModel.startsWith('mod:')?shownModel.slice(4):''
}
const ownModel=files=>show3d('own',()=>viewer.own(files))
$('importModel').onclick=()=>$('modelFile').click()
$('modelFile').onchange=async e=>{const files=[...e.target.files];e.target.value='';if(files.length)await ownModel(files)}
// Файл, кинутий повз полотно, не має замінити собою сторінку редактора.
$('modelStudio').ondragover=e=>{e.preventDefault();$('modelStage').classList.add('drop')}
$('modelStudio').ondragleave=()=>$('modelStage').classList.remove('drop')
$('modelStudio').ondrop=e=>{e.preventDefault();$('modelStage').classList.remove('drop');if(e.dataTransfer.files.length)viewer.active()?viewer.drop(e.dataTransfer.files):ownModel(e.dataTransfer.files)}

let requestId=0
function leave(){
  inWorld=false
  viewer?.stop();$('modelStudio').hidden=$('mapStudio').hidden=$('mapBar').hidden=true
  if(pack){
    if(!voice.leave())return
    pack=null;$('announcerBar').hidden=true
  }
  $('build').hidden=$('install').hidden=false
  $('heroPicker').hidden=true
  requestId++
  keepDraft()
  if(current)remembered.set(editorKey(),current)
  current=null
  $('start').hidden=false
  $('editor').hidden=$('back').hidden=$('shop').hidden=true
  projectStatus()
  window.scrollTo(0,0)
}
async function openEditor(nextHero,asCursor=false,asFace=false,asMod=false){
  const ticket=++requestId
  if(nextHero){
    try{await loadSpells(nextHero)}catch(e){projectStatus(e.message);return}
    if(ticket!==requestId)return
  }
  keepDraft()
  if(current)remembered.set(editorKey(),current)
  $('heroPicker').hidden=true
  $('back').title=nextHero?t('Назад до героїв'):t('Назад до головного меню')
  faceMode=asFace
  $('editor').classList.toggle('faces',faceMode)
  hero=nextHero
  cursorMode=asCursor
  modMode=asMod
  ids=cursorMode?cursorIds:modMode?modIcons:faceMode?Object.keys(hero.faces):hero?hero.keys:items
  $('cursorTools').hidden=!cursorMode
  $('editor').classList.toggle('cursors',cursorMode)
  $('preview').style.cursor=cursorMode?'crosshair':''
  $('build').hidden=$('install').hidden=cursorMode
  only=false
  $('start').hidden=true
  $('editor').hidden=$('back').hidden=false
  $('editor').classList.toggle('skills',!!hero||modMode)
  $('editor').classList.toggle('mods',modMode)
  $('heroPanel').hidden=true
  $('shop').hidden=!!hero||cursorMode||modMode
  $('heroInfo').textContent=hero?hero.name+' · '+t('іконки {n}',{n:hero.keys.length}):''
  $('sectionTitle').textContent=cursorMode?t('Курсори'):modMode?t('Іконки мода'):faceMode?t('Портрети'):hero?t('Здібності'):t('Магазин')
  $('search').value=''
  $('search').placeholder=cursorMode?t('Пошук курсора…'):modMode?t('Пошук іконки…'):faceMode?t('Пошук портрета…'):hero?t('Пошук здібності…'):t('Пошук предмета…')
  $('applyAll').textContent=faceMode?t('Тонувати всі портрети героя'):hero?t('Застосувати до всіх здібностей · {name}',{name:hero.name}):t('Застосувати до всіх іконок ({n})',{n:ids.length})
  beforeAll=null;$('undoAll').hidden=true
  const target=remembered.get(editorKey())||ids.find(id=>saved[id])||(cursorMode?(cursors.cursor_default?'cursor_default':ids[0]):hero||modMode?ids[0]:'blink')
  select(target,false);grid()
  $('status').textContent=cursorMode?t('Збережи курсор перед експортом ZIP'):t('Збережи, інакше у VPK це не піде')
  $('grid').scrollTop=0
  window.scrollTo(0,0)
}
let portraits,onlyHeroes=false,scrollHeroes=0
const heroMarked=h=>voice.marked(h)||!!heroColors[h.key]||Object.values(parts3d).some(p=>p.hero===h.key)||[...h.keys,...Object.keys(h.faces||{})].some(key=>saved[key])
function heroOptions(){
  const normalize=s=>s.toLowerCase().replace(/[\s_-]/g,'')
  const q=normalize($('heroSearch').value)
  const matches=heroes.filter(h=>(!onlyHeroes||heroMarked(h))&&[h.name,h.key,h.name.split(/[ -]+/).map(w=>w[0]).join('')].some(n=>normalize(n).includes(q)))

  $('heroCount').textContent=matches.length
  $('myHeroes').textContent=t('У моді · {n}',{n:heroes.filter(heroMarked).length})
  $('myHeroes').classList.toggle('active',onlyHeroes)
  $('heroGrid').replaceChildren(...matches.map(h=>{
    const button=document.createElement('button'),img=new Image(),label=document.createElement('span')
    button.id='hero-'+h.key
    button.classList.toggle('marked',heroMarked(h))
    img.src=portraits[h.key];img.alt=''
    label.textContent=button.title=h.name
    button.append(img,label)
    button.onclick=()=>{
      scrollHeroes=$('heroGrid').scrollTop
      customize(h)
    }
    return button
  }))
  if(!matches.length){
    const msg=document.createElement('p')
    msg.textContent=onlyHeroes?t('Немає збережених героїв за цим запитом'):t('Героя не знайдено')
    $('heroGrid').append(msg)
  }
}
async function pickHero(){
  const ticket=++requestId
  if(!portraits)portraits=await (await fetch('/portraits')).json()
  if(ticket!==requestId)return
  keepDraft()
  if(current)remembered.set(editorKey(),current)
  current=null
  $('editor').hidden=$('start').hidden=$('shop').hidden=true
  $('pickerTitle').textContent=t('Кастомізація персонажа · вибери героя')
  $('heroPicker').hidden=$('back').hidden=false
  $('back').title=t('Назад до головного меню')
  heroOptions()
  $('heroGrid').scrollTop=scrollHeroes
  window.scrollTo(0,0)
}
$('heroSearch').oninput=()=>{heroOptions();$('heroGrid').scrollTop=0}
$('myHeroes').onclick=()=>{onlyHeroes=!onlyHeroes;heroOptions()}
$('back').onclick=()=>selectedHero&&!pack?backToHeroes():leave()
$('openItems').onclick=()=>openEditor(null)
$('openSkills').onclick=()=>{
  $('heroSearch').value=''
  onlyHeroes=false;scrollHeroes=0
  pickHero()
}

function cover(id,keys){
  $(id).replaceChildren(...keys.map(key=>{
    const img=new Image();img.alt='';img.src=gallery[key];return img
  }))
}
$('itemCount').textContent=t('{n} іконок · перегляд магазину',{n:items.length})
$('skillCount').textContent=t('{n} героїв · іконки, портрети, озвучення та звуки',{n:heroes.length})
cover('itemCover',['blink','rapier','butterfly'])
if(layout.world)for(const [id,name] of [['courierCover','courier'],['creepCover','roshan']]){const img=new Image();img.alt='';img.src='/'+name+'.png';$(id).append(img)}
cover('wardCover',['ward_observer','ward_sentry'].filter(id=>gallery[id]))
projectStatus()
if(heroes.length){
  portraits=await (await fetch('/portraits')).json()
  for(const key of ['axe','invoker','crystal_maiden']){
    const image=new Image();image.src=portraits[key];image.alt='';$('skillCover').append(image)
  }
}else{
  $('openSkills').disabled=true
  $('skillCount').textContent=t(layout.skillError)
}

const unsaved=()=>{keepDraft();return drafts.size+(voice.unsaved()?1:0)+(viewer?.dirty()?1:0)}
const mayLeave=()=>{
  const n=unsaved()
  return !n||confirm(t('Є незбережені чернетки: {n}. Підеш далі, і вони зникнуть. Продовжити?',{n}))
}
$('language').value=lang
$('language').onchange=()=>{
  if(!busy&&mayLeave())setLanguage($('language').value)
  else $('language').value=lang
}
$('language').disabled=false
await projectsDialog(projects,{
  unsaved,mayLeave,
  busy:()=>busy,
  readIcon:(file,w,h)=>fitImage(file,w,h,false),readSound:pcm,
  readCover:async file=>(await fitImage(file,640,360,true)).split(',')[1],
  checkImage:async src=>{const img=new Image();img.src=src;await img.decode()}
})
$('projects').disabled=false
