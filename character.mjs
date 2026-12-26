import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'

const title=s=>s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_.]/g,' ').replace(/\b\w/g,c=>c.toUpperCase()).trim()
export function characters({cache,pak,vrf,heroes,assets,voice}){
  const faceTypes=[['','Верхня панель'],['icons/','Мала іконка'],['selection/','Вибір героя']]
  const sounds=path.join(cache,'soundevents/game_sounds_heroes')
  const read=(filter,extensions)=>execFileSync(vrf,['-i',pak,'-f',filter,'-e',extensions,'-d','-o',cache],{windowsHide:true,maxBuffer:64000000})
  if(!fs.existsSync(cache+'/character-ready')){
    read('soundevents/game_sounds_heroes/,panorama/images/heroes/icons/npc_dota_hero_,panorama/images/heroes/selection/npc_dota_hero_','vsndevts_c,vtex_c')
    fs.writeFileSync(cache+'/character-ready','')
  }
  const soundFiles=new Set(),users=new Map()
  if(voice){
    const index=path.join(cache,'character-sounds.json')
    if(!fs.existsSync(index)){
      const listing=execFileSync(vrf,['-i',pak,'-f','sounds/','-e','vsnd_c','--vpk_list'],{windowsHide:true,maxBuffer:64000000,encoding:'utf8'})
      fs.writeFileSync(index,JSON.stringify(listing.split(/\r?\n/).map(line=>line.split(' ')[0])))
    }
    for(const file of JSON.parse(fs.readFileSync(index)))soundFiles.add(file)
  }
  for(const h of heroes){
    const {key}=h
    h.faces={}
    for(const [folder,label] of faceTypes){
      const rel='heroes/'+folder+'npc_dota_hero_'+key
      if(!fs.existsSync(path.join(cache,'panorama/images',rel+'_png.png')))continue
      const id='portrait:'+rel
      assets.set(id,rel)
      h.faces[id]=label
    }
    if(!voice)continue
    const eventFile=[key,key.replaceAll('_','')].map(k=>path.join(sounds,'game_sounds_'+k+'.vsndevts')).find(f=>fs.existsSync(f))
    if(!eventFile)continue
    const rows=[]
    for(const [,event,body] of fs.readFileSync(eventFile,'utf8').matchAll(/^\t"?([^\s"=]+)"?\s*=\s*\{([\s\S]*?)^\t\}/gm)){
      const lines=[...new Set(Array.from(body.matchAll(/"(sounds\/[\w/.-]+)\.vsnd"/g),m=>m[1]))].filter(id=>
        !id.includes('..')&&!/^sounds\/(null$|vo\/|music\/)/.test(id)&&soundFiles.has(id+'.vsnd_c'))
      if(!lines.length)continue
      const label=title(event.replace(/^Hero_[^.]+\./i,''))
      rows.push({label,lines,sound:true})
      for(const id of lines){
        voice.allowed.add(id)
        if(!users.has(id))users.set(id,new Set())
        users.get(id).add(key)
      }
    }
    voice.groups['sfx:'+key]=rows
  }
  if(voice)for(const h of heroes)for(const row of voice.groups['sfx:'+h.key]||[]){
    row.shared=row.lines.some(id=>users.get(id).size>1)
  }
}
