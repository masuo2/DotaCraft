import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'

// Use only pictures already on the user's machine. Cache keys match D2MM's
// assets/previews convention. Never serve a path supplied by the browser.
export function localBackgrounds(cache,vrf){
  const root=path.join(process.env.APPDATA,'Dota 2 Mod Manager')
  const catalog=path.join(root,'catalog-cache/mods.json')
  const backgrounds=[],files=new Map()
  if(fs.existsSync(catalog))try{
    for(const entry of JSON.parse(fs.readFileSync(catalog,'utf8')).modsData.backgrounds){
      if(!entry.preview||!(entry.tags?.image||entry.tags?.video))continue
      const rel=entry.preview.startsWith('assets/previews/')?entry.preview:'assets/previews/backgrounds/'+entry.preview
      const id=createHash('sha1').update(rel.split('/').map(encodeURIComponent).join('/')).digest('hex')
      const preview=path.join(root,'preview-cache',id)
      if(files.has(id)||!fs.existsSync(preview))continue
      const ext=path.extname(entry.preview).toLowerCase()
      const type={'.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif'}[ext]
      if(!type)continue
      let movie
      if(vrf&&entry.tags.video&&typeof entry.file==='string'&&/^[^\\/:*?"<>|]+\.zip$/i.test(entry.file)){
        const file=path.join(root,'downloads/backgrounds',entry.file)
        if(fs.existsSync(file))movie=file
      }
      files.set(id,{preview,type,movie})
      backgrounds.push({id,name:entry.name,original:!!movie,author:entry.links?.find(l=>l.type==='author')?.url||''})
    }
    backgrounds.sort((a,b)=>Number(b.original)-Number(a.original)||a.name.localeCompare(b.name))
  }catch(err){console.warn('Dota 2 Mod Manager:',err.message)}
  function serve(url,res){
    const [,kind,id]=url.split('/')
    const entry=files.get(id)
    if(!entry)return res.writeHead(404).end()
    if(kind==='wall'){
      const bytes=fs.readFileSync(entry.preview)
      return res.writeHead(200,{'Content-Type':entry.type,'X-Content-Type-Options':'nosniff'}).end(bytes)
    }
    if(!entry.movie)return res.writeHead(404).end()
    // Read only a single video from a local mod. No scripts or layouts are installed.
    const folder=path.join(cache,'backgrounds',id)
    const video=path.join(folder,'original.webm')
    if(!fs.existsSync(video)){
      fs.mkdirSync(folder,{recursive:true})
      const tar=path.join(process.env.SystemRoot,'System32/tar.exe')
      const opts={windowsHide:true,timeout:25000,maxBuffer:96000000}
      const member=execFileSync(tar,['-tf',entry.movie],opts).toString().split(/\r?\n/).find(s=>/^pak\d+_dir\.vpk$/.test(s))
      if(!member)return res.writeHead(404).end()
      const pak=path.join(folder,'source_dir.vpk')
      fs.writeFileSync(pak,execFileSync(tar,['-xOf',entry.movie,member],opts))
      try{
        execFileSync(vrf,['-i',pak,'-f','zxc/zxc.webm','-o',video],opts)
      }finally{fs.unlinkSync(pak)}
    }
    const data=fs.readFileSync(video)
    return res.writeHead(200,{'Content-Type':'video/webm','Content-Length':data.length}).end(data)
  }
  return {backgrounds,serve}
}
