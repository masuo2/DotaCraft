import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'

const aliases={bex:'bex_bogg',obsidian_destroyer:'outworld_destroyer',pangolier:'pangolin'}
const categories=[
 ['Поява','spawn|pick'],['Рух','move|moving'],['Атака','attack|attacking'],
 ['Добивання','lasthit|last_hit'],['Добивання союзника','deny|denied'],
 ['Новий рівень','level|levelup|level_up'],['Вбивство','kill'],
 ['Смерть','death|death_defeat'],['Відродження','respawn|spawn_respawn'],
 ['Сміх','laugh'],['Подяка','thanks|thankyou'],['Перемога','win|victory'],['Поразка','lose|defeat']
].map(([label,re])=>[label,new RegExp('(?:^|_)(?:'+re+')(?:_?\\d+)*$','i')])

export function voiceLibrary({heroes,pak,cache,vrf}){
  const folder=path.join(cache,'soundevents/voscripts')
  const index=path.join(cache,'voice-index.json')
  if(!fs.existsSync(index)){
    const opts={windowsHide:true,maxBuffer:64000000,encoding:'utf8'}
    if(!vrf)throw Error('Потрібен Source2Viewer')
    execFileSync(vrf,['-i',pak,'-f','soundevents/voscripts/game_sounds_vo_','-e','vsndevts_c','-d','-o',cache],opts)
    const paths=execFileSync(vrf,['-i',pak,'-f','sounds/vo/','-e','vsnd_c','--vpk_list'],opts)
    fs.writeFileSync(index,JSON.stringify(paths.split(/\r?\n/).map(s=>s.split(' ')[0])))
  }
  const available=new Set(JSON.parse(fs.readFileSync(index)))
  const russianPak=path.resolve(path.dirname(pak),'../dota_russian/pak01_dir.vpk')
  const ru=new Set()
  let version
  if(fs.existsSync(russianPak)&&vrf)try{
    version=String(fs.statSync(russianPak).mtimeMs)
    const ruIndex=path.join(cache,'voice-ru-'+version+'.json')
    if(!fs.existsSync(ruIndex)){
      const listing=execFileSync(vrf,['-i',russianPak,'-f','sounds/vo/','-e','vsnd_c','--vpk_list'],{windowsHide:true,maxBuffer:64000000,encoding:'utf8'})
      const names=Array.from(listing.matchAll(/^(sounds\/vo\/[\w/]+)\.vsnd_c\s/gm),m=>m[1])
      if(!names.length)throw Error('Порожній каталог російських реплік')
      fs.writeFileSync(ruIndex,JSON.stringify(names))
    }
    for(const id of JSON.parse(fs.readFileSync(ruIndex)))ru.add(id)
  }catch(e){console.warn('RU:',e.message)}
  const groups={},allowed=new Set()
  for(const {key} of heroes){
    const filename=[key,aliases[key],key.replaceAll('_','')].filter(Boolean)
      .map(k=>path.join(folder,'game_sounds_vo_'+k+'.vsndevts')).find(f=>fs.existsSync(f))
    if(!filename)continue
    const data=fs.readFileSync(filename,'utf8')
    const records=Array.from(new Set(Array.from(data.matchAll(/"(sounds\/vo\/[a-z0-9_]+\/[a-z0-9_]+)\.vsnd"/gi),m=>m[1])))
      .filter(id=>available.has(id+'.vsnd_c')&&!/\/(auto_|jung_|econ_)|arcana|persona|announcer|_under_attack|_first_kill|_ability_/i.test(id))
    groups[key]=[]
    for(const [label,re] of categories){
      const lines=records.filter(id=>re.test(path.posix.basename(id)))
      if(!lines.length)continue
      lines.sort((a,b)=>Number(ru.has(b))-Number(ru.has(a)))
      groups[key].push({label,lines,ruCount:lines.filter(id=>ru.has(id)).length})
      for(const id of lines)allowed.add(id)
    }
  }
  function preview(id,res,base=false){
    if(!allowed.has(id))return res.writeHead(404).end()
    if(!base&&!ru.has(id))return res.writeHead(404).end()
    const output=path.join(cache,base?'voice-preview':'voice-ru-'+version,id+'.audio')
    if(!fs.existsSync(output)){
      fs.mkdirSync(path.dirname(output),{recursive:true})
      execFileSync(vrf,['-i',base?pak:russianPak,'-f',id+'.vsnd_c','-d','-o',output],{windowsHide:true,timeout:20000})
    }
    const b=fs.readFileSync(output)
    return res.writeHead(200,{'Content-Type':b.toString('ascii',0,4)==='RIFF'?'audio/wav':'audio/mpeg','Content-Length':b.length,'Content-Language':base?'en':'ru','Cache-Control':'no-store'}).end(b)
  }
  return {groups,allowed,available,ru,preview}
}

// Only accept the exact mono PCM format emitted by the editor.
export function compileVoices(voices,allowed,src,exe,game,files){
  const inputs=[],seen=new Set()
  let size=0
  for(const {ids,wav} of voices){
    const b=Buffer.from(wav,'base64')
    if(!Array.isArray(ids)||!ids.length||b.length<46||b.length>44100*2*15+44||b.length%2||
      b.toString('ascii',0,4)!=='RIFF'||b.readUInt32LE(4)!==b.length-8||
      b.toString('ascii',8,16)!=='WAVEfmt '||b.readUInt32LE(16)!==16||
      b.readUInt16LE(20)!==1||b.readUInt16LE(22)!==1||b.readUInt32LE(24)!==44100||
      b.readUInt32LE(28)!==88200||b.readUInt16LE(32)!==2||b.readUInt16LE(34)!==16||
      b.toString('ascii',36,40)!=='data'||b.readUInt32LE(40)!==b.length-44)throw Error('Невірний формат репліки')
    for(const id of ids){
      if(!allowed.has(id)||seen.has(id))throw Error('Невідома або повторна репліка')
      seen.add(id)
      size+=b.length
      if(size>512*1024*1024)throw Error('Більше 512 МБ озвучення за одну збірку')
      const file=path.join(src,id+'.wav')
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file,b)
      inputs.push(file)
      files.push(id+'.vsnd_c')
    }
  }
  for(let i=0;i<inputs.length;i+=60){
    const batch=inputs.slice(i,i+60).flatMap(file=>['-i',file])
    execFileSync(exe,['-nop4','-f','-game',path.join(game,'dota'),...batch],{cwd:path.dirname(exe),windowsHide:true,timeout:180000,maxBuffer:32000000})
  }
}
