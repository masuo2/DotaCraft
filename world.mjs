// Світ Доти: пора року для землі й дерев та колір річки. Карту не чіпаємо, підміняємо лише її матеріали й моделі.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {isColor,parse} from './effects.mjs'
import {listVpk} from './particles.mjs'

const run=promisify(execFile)
export const seasons=['winter','autumn','spring','desert']
const styles=['','winter','autumn','spring','desert']
const ground='materials/blends/',nature='materials/nature/',trees='models/props_tree/'
// Назва шару землі: сторона, вид і номер. У пустелі префікс інший, тому назви складаємо самі.
const sides=['radiant_dire','radiant','dire']
const kinds=['','path_','riverbed_path_','path_cracked_','path_angled_','base_angled_','path_destruction_']
const near={path_cracked_:['path_'],path_angled_:['path_'],base_angled_:['path_angled_',''],path_destruction_:['path_'],riverbed_path_:['path_']}
const layer=(side,style,kind,n)=>(style==='desert'?'':'mod_')+side+'_'+(style?style+'_':'')+kind+n
// Чим у новій порі року замінити цей шар. Якщо такого самого немає, береться найближчий.
export function groundFor(side,kind,style,has){
  for(const k of [kind,...near[kind]||[]])for(const n of ['000','001','002','003']){const f=ground+layer(side,style,k,n)+'.vmat_c';if(has.has(f))return f}
}
const oaks={'':['tree_oak_01','tree_oak_01b','tree_oak_02'],winter:['tree_oak_snow_01','tree_oak_snow_01b','tree_oak_snow_02'],autumn:['tree_oak_autumn_01','tree_oak_autumn_01b','tree_oak_autumn_02'],spring:['tree_oak_spring_01','tree_oak_spring_01b','tree_oak_spring_02'],desert:['palm_02b','palm_02d','palm_02e']}
const pines={'':['tree_pine_01','tree_pine_02','tree_pine_03b'],winter:['tree_pine_01_heavysnow','tree_pine_02_heavysnow','tree_pine_snow_03b'],desert:['palm_03','palm_03a','palm_03']}
const bamboo={'':['tree_bamboo_01','tree_bamboo_02'],winter:['tree_bamboo_snow_01','tree_bamboo_snow_02'],desert:['palm_02b','palm_02d']}
const grass={winter:'card_grass_winter_003',autumn:'card_grass_autumn_001',spring:'card_grass_default_001',desert:'card_grass_autumn_002'}

// Які файли чим замінити: [куди, звідки]. Підміняємо й інші пори року, щоб працювало з будь-яким ландшафтом.
export function landPlan(style,all){
  if(!seasons.includes(style))throw Error('Невідомий ландшафт.')
  const has=new Set(all),out=new Map()
  for(const side of sides)for(const kind of kinds){
    const from=groundFor(side,kind,style,has)
    if(from)for(const s of styles)for(const n of ['000','001','002','003']){
      const to=ground+layer(side,s,kind,n)+'.vmat_c'
      if(s!==style&&has.has(to))out.set(to,from)
    }
  }
  const from=nature+grass[style]+'.vmat_c'
  if(has.has(from))for(const f of all)if(/card_grass_(default|winter|autumn)_\d+\.vmat_c$/.test(f)&&f!==from&&!f.includes('_'+style+'_'))out.set(f,from)
  return out
}
export function treePlan(style,all){
  if(!seasons.includes(style))throw Error('Невідомий ландшафт.')
  const has=new Set(all),out=new Map()
  for(const kind of [oaks,pines,bamboo]){
    const next=kind[style]||kind['']
    for(const [s,list] of Object.entries(kind))if(s!==style&&s!=='desert')list.forEach((name,i)=>{
      for(const tail of ['','_destruction']){
        const to=trees+name+tail+'.vmdl_c',from=trees+next[i]+tail+'.vmdl_c'
        if(to!==from&&has.has(to)&&has.has(from))out.set(to,from)
      }
    })
  }
  return out
}
export const riverFiles=all=>all.filter(f=>/^materials\/water\/water_(generic|autumn|spring|desert|dire_desert|ice_generic|carnival|coloseum|journey|journey_slope|ti10|temple|mines|darkmoon)_000(_slope)?\.vmat_c$|^maps\/\w+_assets\/(materials\/)?water\/water_\w+\.vmat_c$/.test(f))
const mix=(color,n)=>'['+[...parse(color).map(c=>(c/255*n).toFixed(6)),'1.000000'].join(' ')+']'
// Вода Доти бере колір із кількох полів: глибина, заломлення й простий вигляд для слабких ПК.
export function paintRiver(text,color){
  const next={g_vWaterFogColor:mix(color,.55),g_vRefractionTint:mix(color,1),g_vLowEndSurfaceColor:mix(color,.8),g_vReflectionColor:mix(color,.35),g_vLowEndReflectionColor:mix(color,.9),g_flWaterDepth:'18'}
  for(const [key,value] of Object.entries(next)){
    const field=new RegExp('("'+key+'"\\s+)"[^"]*"')
    if(!field.test(text))throw Error('Не вдалося прочитати файли гри.')
    text=text.replace(field,(_,name)=>name+'"'+value+'"')
  }
  return text.replace(/\n\s*"Compiled Textures"\s*\{[^}]*\}/,'')
}
// Шейдер води бере кольорову текстуру за координатами карти й множить їх на це число.
const spread=.23499999940395355
const crc=b=>zlib.crc32(b),chunk=(type,data)=>{const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(body.length+8);out.writeUInt32BE(data.length);body.copy(out,4);out.writeUInt32BE(crc(body),body.length+4);return out}
export function fillPng(png,back){
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20),row=w*4,parts=[]
  if(png[24]!==8||png[25]!==6||png[28])throw Error('Невірна картинка для річки.')
  for(let at=8;at<png.length;){const n=png.readUInt32BE(at);if(png.toString('latin1',at+4,at+8)==='IDAT')parts.push(png.subarray(at+8,at+8+n));at+=n+12}
  const raw=zlib.inflateSync(Buffer.concat(parts),{maxOutputLength:(row+1)*h}),out=Buffer.alloc((row+1)*h)
  if(raw.length!==(row+1)*h)throw Error('Невірна картинка для річки.')
  let above=Buffer.alloc(row)
  for(let y=0;y<h;y++){
    const kind=raw[y*(row+1)],line=raw.subarray(y*(row+1)+1,(y+1)*(row+1))
    for(let x=0;x<row;x++){
      const a=x<4?0:line[x-4],b=above[x],c=x<4?0:above[x-4]
      if(kind===1)line[x]+=a
      else if(kind===2)line[x]+=b
      else if(kind===3)line[x]+=a+b>>1
      else if(kind===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);line[x]+=pa<=pb&&pa<=pc?a:pb<=pc?b:c}
    }
    // Шейдер води не знає прозорості, тому під прозорі місця підкладаємо колір води.
    const solid=Buffer.from(line)
    for(let x=0;x<row;x+=4){const a=line[x+3]/255;if(a<1){for(let k=0;k<3;k++)solid[x+k]=Math.round(line[x+k]*a+back[k]*(1-a));solid[x+3]=255}}
    solid.copy(out,y*(row+1)+1)
    above=line
  }
  return Buffer.concat([png.subarray(0,8),chunk('IHDR',png.subarray(16,29)),chunk('IDAT',zlib.deflateSync(out,{level:1})),chunk('IEND',Buffer.alloc(0))])
}
export function pictureRiver(text,{size},file){
  const next={g_flColorFlowUvScale:(size*spread).toFixed(4),g_flColorFlowLerpExp:'1',g_flColorFlowTimeIntervalInSeconds:'1',g_flColorFlowUvScrollDistance:'0',g_flFlowTimeScale:'0',g_flNoiseStrength:'0',g_flBumpStrength:'0',
    TextureColor:file,TextureNoise:'[1.000000 1.000000 1.000000 1.000000]',TextureFlow:'[0.500000 0.500000 0.000000 0.000000]'}
  for(const key of Object.keys(next))text=text.replace(new RegExp('\\n\\s*"'+key+'"[^\\n]*'),'')
  const lines=['F_FLOW_COLOR','1',...Object.entries(next).flat()]
  return text.replace(/("shader"[^\n]*)/,(all)=>all+lines.map((v,i)=>i%2?'\t"'+v+'"':'\n\t"'+v+'"').join(''))
}
export function readPicture(v){
  const image=Buffer.from(typeof v?.image==='string'?v.image:'','base64'),number=(n,a,b)=>typeof n==='number'&&n>=a&&n<=b
  if(image.length<33||image.length>16000000||image.readUInt32BE(0)!==0x89504e47||!number(v.size,256,8192))throw Error('Невірна картинка для річки.')
  if(image.readUInt32BE(16)!==1024||image.readUInt32BE(20)!==1024)throw Error('Невірна картинка для річки.')
  return {image,size:v.size}
}
export function readWorld(v){
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Невідомий ландшафт.')
  const out={}
  for(const key of ['ground','trees'])if(v[key]){if(!seasons.includes(v[key]))throw Error('Невідомий ландшафт.');out[key]=v[key]}
  if(v.river){if(!isColor(v.river))throw Error('Невідомий ландшафт.');out.river=v.river}
  if(v.picture)out.picture=readPicture(v.picture)
  return out
}
const pictures={map:['materials/overviews/dota.vmat_c','materials/overviews/dota.png'],courier:['panorama/images/econ/courier/donkey_radiant_default_png.vtex_c','panorama/images/econ/courier/donkey_radiant_default_png.png'],roshan:['panorama/images/heroes/npc_dota_hero_roshan_png.vtex_c','panorama/images/heroes/npc_dota_hero_roshan_png.png']}
export function worldLibrary({pak,cache,vrf}){
  const all=listVpk(pak,f=>/^(materials\/(blends|nature|water)\/.*\.vmat_c|models\/props_tree\/.*\.vmdl_c|maps\/\w+_assets\/.*water\/.*\.vmat_c)$/.test(f))
  const folder=path.join(cache,'world'),river=folder+'/water',options={windowsHide:true,timeout:120000,maxBuffer:64000000}
  const waters=riverFiles(all),sample='materials/water/water_generic_000.vmat'
  if(!waters.length)throw Error('Не вдалося прочитати файли гри.')
  return {
    // Мінікарта гри, на якій редактор показує, що де міняється, і малюнки для обкладинок.
    async picture(name){
      const [from,to]=pictures[name],file=path.join(folder,'map',to)
      if(!fs.existsSync(file)){
        fs.mkdirSync(folder+'/map',{recursive:true})
        await run(vrf,['-i',pak,'-f',from,'-d','-o',folder+'/map'],{...options,cwd:folder})
      }
      return fs.readFileSync(file)
    },
    // Готові файли гри дістаємо заздалегідь: збірка потім лише кладе їх під іншими назвами.
    async ready(world){
      const need=[...new Set([...world.ground?landPlan(world.ground,all).values():[],...world.trees?treePlan(world.trees,all).values():[]])].filter(f=>!fs.existsSync(path.join(folder,f)))
      fs.mkdirSync(folder,{recursive:true})
      if(need.length)await run(vrf,['-i',pak,'-f',need.join(','),'-o',folder],{...options,cwd:folder})
      if((world.river||world.picture)&&!fs.existsSync(path.join(river,sample))){
        fs.mkdirSync(river,{recursive:true})
        await run(vrf,['-i',pak,'-f',sample+'_c','-d','-o',river],{...options,cwd:river})
      }
    },
    // copies: готові файли мода. source: матеріал річки, який ще треба зібрати.
    write(world,src){
      const copies=new Map()
      for(const [to,from] of [...world.ground?landPlan(world.ground,all):[],...world.trees?treePlan(world.trees,all):[]])copies.set(to,fs.readFileSync(path.join(folder,from)))
      if(!world.river&&!world.picture)return {copies}
      const place='materials/dotacraft/river',from=path.join(river,'materials/water')
      fs.mkdirSync(path.join(src,place),{recursive:true});fs.mkdirSync(path.join(src,'materials/water'),{recursive:true})
      for(const f of fs.readdirSync(from))if(f.endsWith('.png'))fs.copyFileSync(path.join(from,f),path.join(src,'materials/water',f))
      const source=path.join(src,place,'river.vmat')
      let text=fs.readFileSync(path.join(river,sample),'utf8').replace(/\n\s*"Compiled Textures"\s*\{[^}]*\}/,'')
      if(world.river)text=paintRiver(text,world.river)
      if(world.picture){
        const {image}=world.picture,file=place+'/picture_color.png'
        fs.writeFileSync(path.join(src,file),fillPng(image,parse(world.river||'#2c5a68')))
        text=pictureRiver(text,world.picture,file)
      }
      fs.writeFileSync(source,text)
      return {copies,source,folder:place,waters}
    }
  }
}
