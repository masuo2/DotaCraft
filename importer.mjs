import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {pack,unpack} from './vpk.mjs'
import {checkVideo} from './movie.mjs'

const run=promisify(execFile)
const limit=120*1024*1024
const manager='panorama/styles/dashboard_background_manager.vcss_c',layout='panorama/layout/dashboard_background_manager.vxml_c'
const front='panorama/styles/frontpage_contents.vcss_c',photo='panorama/images/dotacraft_home_png.vtex_c',movie='panorama/videos/dotacraft.webm'

// Іконки й звуки, яких немає в каталозі гри: альтернативні вигляди, аркани, власні звуки автора.
// Назва стає шляхом у папці збірки, тому дозволено лише прості частини.
const simple=s=>/^(?:[a-z0-9_-]+\/)+[a-z0-9_-]+$/.test(s)&&s.length<=150&&!/(?:^|\/)(?:con|prn|aux|nul|com\d|lpt\d)(?:\/|$)/.test(s)
export function modIcon(file){
  const asset=file.match(/^panorama\/images\/(.+)_png\.vtex_c$/)?.[1]
  return asset&&asset!=='dotacraft_home'&&simple(asset)?'mod:'+asset:''
}
export function modSound(file){
  const id=file.endsWith('.vsnd_c')?file.slice(0,-7):''
  return id.startsWith('sounds/')&&simple(id)?id:''
}
export const iconSize=b=>{
  if(!(b?.length>24&&b.readUInt32BE(0)===0x89504e47))return
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20)
  return width>0&&height>0&&width<=512&&height<=512?{width,height}:undefined
}

export async function readBody(req){
  const parts=[]
  let size=0
  for await(const part of req){
    size+=part.length
    if(size>limit)throw Error('Файл VPK більший за 120 МіБ.')
    parts.push(part)
  }
  return Buffer.concat(parts)
}
// Відоме стає правками, решта файлів повертається окремим VPK і потрапляє в збірку без змін.
export async function importVpk(data,{assets,png,voice,vrf,cache}){
  const files=unpack(data)
  if(!files.size)throw Error('У цьому VPK немає файлів.')
  const names=[...files.keys()].sort()
  const images=new Map(),sounds=[],menu={photo:'',movie:'',hideTop:false,hideBottom:false}
  for(const [id,asset] of assets){
    const file='panorama/images/'+asset+'_png.vtex_c'
    if(files.has(file)&&!images.has(file))images.set(file,id)
  }
  for(const file of files.keys())if(file.endsWith('.vsnd_c')&&voice?.allowed.has(file.slice(0,-7)))sounds.push(file)
  // Декодер отримує лише файли з відомими назвами, тому чужий VPK не може писати за межі папки.
  const extraIcons=names.filter(f=>modIcon(f)&&!images.has(f)),extraSounds=names.filter(f=>modSound(f)&&!sounds.includes(f))
  const wanted=[...images.keys(),...sounds,...extraIcons,...extraSounds,...[front,photo].filter(f=>files.has(f))]
  const folder=fs.mkdtempSync(path.join(cache,'import-')),out=path.join(folder,'out')
  const icons={},clips=new Map(),mod={files:names,icons:{},sounds:[]}
  try{
    if(wanted.length){
      if(!vrf)throw Error('Потрібен Source2Viewer-CLI')
      const input=path.join(folder,'input.vpk')
      fs.writeFileSync(input,pack(wanted.map(f=>[f,files.get(f)])))
      // Декодер пише журнал помилок у поточну папку, тому запускається в тимчасовій.
      // Один пошкоджений ресурс не має зупиняти імпорт: він лишиться серед інших файлів.
      await run(vrf,['-i',input,'-d','-o',out],{cwd:folder,windowsHide:true,timeout:180000,maxBuffer:64000000}).catch(e=>console.error(String(e.stderr||e.message).slice(-500)))
    }
    const read=file=>{try{return fs.readFileSync(path.join(out,file))}catch{}}
    const isPng=b=>b?.length>24&&b.readUInt32BE(0)===0x89504e47
    for(const [file,id] of images){
      const image=read(file.replace(/\.vtex_c$/,'.png'))
      if(!isPng(image)||image.length>20000000)continue
      const size=fs.readFileSync(png(id))
      icons[id]={png:image.toString('base64'),width:size.readUInt32BE(16),height:size.readUInt32BE(20)}
      files.delete(file)
    }
    for(const file of sounds){
      const id=file.slice(0,-7),audio=read(id+'.wav')||read(id+'.mp3')
      if(!audio?.length)continue
      const hash=createHash('sha256').update(audio).digest('hex')
      if(!clips.has(hash))clips.set(hash,{ids:[],audio,files:[]})
      const clip=clips.get(hash)
      clip.ids.push(id);clip.files.push([file,files.get(file)])
      files.delete(file)
    }
    // Ці файли лишаються серед інших, тож без правок потрапляють у збірку такими самими.
    for(const file of extraIcons){
      const image=read(file.replace(/\.vtex_c$/,'.png'))
      if(iconSize(image)&&image.length<=2000000)mod.icons[modIcon(file)]=image.toString('base64')
    }
    for(const file of extraSounds){
      const id=modSound(file),audio=read(id+'.wav')||read(id+'.mp3')
      if(audio?.length)mod.sounds.push({ids:[id],audio:audio.toString('base64')})
    }
    const wall=read(photo.replace(/\.vtex_c$/,'.png'))
    if(isPng(wall)&&wall.length<=10000000&&wall.readUInt32BE(16)===1920&&wall.readUInt32BE(20)===1080){
      menu.photo=wall.toString('base64')
      files.delete(photo);files.delete(manager)
    }else if(files.has(movie))try{
      checkVideo(files.get(movie))
      menu.movie=files.get(movie).toString('base64')
      for(const file of [movie,manager,layout])files.delete(file)
    }catch{}
    const css=read(front.replace('.vcss_c','.css'))?.toString()||''
    for(const cell of ['Top','Bottom'])menu['hide'+cell]=new RegExp('DOTAFrontpageContents\\s+\\.FrontpageCell\\.'+cell+'Cell\\s*\\{\\s*visibility:\\s*collapse').test(css)
    if(menu.hideTop||menu.hideBottom)files.delete(front)
  }finally{fs.rmSync(folder,{recursive:true,force:true,maxRetries:3})}
  return {
    icons,menu,mod,
    // Оригінал потрібен, якщо браузер не прийме звук, наприклад довший за 15 секунд.
    sounds:[...clips.values()].map(c=>({ids:c.ids,audio:c.audio.toString('base64'),original:pack(c.files).toString('base64')})),
    rest:files.size?pack([...files]).toString('base64'):'',restCount:files.size
  }
}
