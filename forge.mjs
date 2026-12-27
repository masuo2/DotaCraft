// Заміна деталей героя: зі сцени 3D-майстерні робить вихідні файли моделі для resourcecompiler.
import fs from 'node:fs'
import path from 'node:path'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'

const header='<!-- kv3 encoding:text:version{e21c7f3c-8a33-41c5-9977-a76d3a32aa0d} format:modeldoc28:version{fb63b6ca-f435-4aa0-a2c7-c66ddc651dca} -->\n'
export function parseKv(text){
  const token=/\s*(?:<!--[^]*?-->\s*)?("""[^]*?"""|\w+:"(?:[^"\\]|\\.)*"|"(?:[^"\\]|\\.)*"|[{}\[\],=]|[^\s{}\[\],="]+)/y
  const list=[]
  while(token.lastIndex<text.trimEnd().length){
    const m=token.exec(text)
    if(!m)throw Error('Не вдалося прочитати модель.')
    list.push(m[1])
  }
  let i=0
  const string=s=>s.startsWith('"""')?s.slice(3,-3):s.startsWith('"')?JSON.parse(s):s
  function value(){
    const s=list[i++]
    if(s==='{'){
      const out={}
      while(list[i]!=='}'){
        const key=string(list[i++])
        if(list[i++]!=='=')throw Error('Не вдалося прочитати модель.')
        out[key]=value()
        if(list[i]===',')i++
      }
      i++
      return out
    }
    if(s==='['){
      const out=[]
      while(list[i]!==']'){out.push(value());if(list[i]===',')i++}
      i++
      return out
    }
    if(s===undefined)throw Error('Не вдалося прочитати модель.')
    if(s.startsWith('"'))return string(s)
    if(s==='true'||s==='false')return s==='true'
    if(s==='null')return null
    // Значення з типом, наприклад soundevent:"…", лишається як є.
    if(/^\w+:"/.test(s))return {$typed:s}
    if(Number.isNaN(Number(s)))throw Error('Не вдалося прочитати модель.')
    return Number(s)
  }
  return value()
}
export function writeKv(value){
  const write=v=>Array.isArray(v)?'['+v.map(write).join(', ')+']':
    v?.$typed??(v&&typeof v==='object'?'{\n'+Object.entries(v).map(([k,x])=>(/^\w+$/.test(k)?k:JSON.stringify(k))+' = '+write(x)).join('\n')+'\n}':
    typeof v==='number'?(Number.isInteger(v)?String(v):v.toFixed(6)):JSON.stringify(v))
  return header+write(value)+'\n'
}
// Кути Source: нахил, поворот, крен у градусах.
function quaternion([pitch,yaw,roll]){
  const [p,y,r]=[pitch,yaw,roll].map(a=>a*Math.PI/360),[sp,cp,sy,cy,sr,cr]=[p,y,r].flatMap(a=>[Math.sin(a),Math.cos(a)])
  return [sr*cp*cy-cr*sp*sy,cr*sp*cy+sr*cp*sy,cr*cp*sy-sr*sp*cy,cr*cp*cy+sr*sp*sy]
}
// Модель у форматі DMX: кістки та одна сітка. Вершини тримає одна кістка або кілька кісток героя з вагами.
export function meshDmx({bones,bone,names:used,meshes,materials}){
  const elements=[]
  const add=(type,name,fields)=>{return elements.push({type,name,fields})-1}
  const array=(type,items)=>[type+'_array',items]
  const transform=(name,at=[0,0,0],turn=[0,0,0,1])=>add('DmeTransform',name,{position:['vector3',at],orientation:['quaternion',turn]})
  add('DmElement','root',{})
  const joints=[],names=[]
  function joint(b){
    const place=names.push(b.name)-1
    joints.push(null)
    const children=(b.children||[]).filter(c=>c._class==='Bone').map(joint)
    return joints[place]=add('DmeJoint',b.name,{transform:['element',transform(b.name,b.origin,quaternion(b.angles))],shape:['element',-1],visible:['bool',1],children:array('element',children)})
  }
  const roots=bones.map(joint),places=used?used.map(n=>names.indexOf(n)):[names.indexOf(bone)],size=used?4:1
  if(places.includes(-1))throw Error('У деталі немає потрібної кістки.')
  const position=[],normal=[],uv=[],sets=[],indices=[],weights=[]
  meshes.forEach((m,k)=>{
    const start=position.length,faces=[]
    // glTF: метри, вгору Y. Source: дюйми, вгору Z.
    for(let i=0;i<m.position.length;i+=3){
      const p=m.position,q=m.normal
      position.push([p[i+2]/.0254,p[i]/.0254,p[i+1]/.0254])
      normal.push([q[i+2],q[i],q[i+1]])
      uv.push([m.uv[i/3*2],m.uv[i/3*2+1]])
      for(let k=0;k<size;k++){indices.push(places[used?m.joints[i/3*4+k]:0]);weights.push(used?m.weights[i/3*4+k]:1)}
    }
    for(let i=0;i<m.index.length;i+=3)faces.push(start+m.index[i],start+m.index[i+1],start+m.index[i+2],-1)
    const material=add('DmeMaterial','material'+k,{mtlName:['string',materials[k]]})
    sets.push(add('DmeFaceSet','faces'+k,{faces:array('int',faces),material:['element',material]}))
  })
  const order=position.map((_,i)=>i),bind=add('DmeVertexData','bind',{
    vertexFormat:array('string',['position$0','texcoord$0','normal$0','blendindices$0','blendweights$0']),jointCount:['int',size],flipVCoordinates:['bool',0],
    position$0:array('vector3',position),position$0Indices:array('int',order),texcoord$0:array('vector2',uv),texcoord$0Indices:array('int',order),
    normal$0:array('vector3',normal),normal$0Indices:array('int',order),blendindices$0:array('int',indices),blendweights$0:array('float',weights)
  })
  const mesh=add('DmeMesh','dotacraft',{visible:['bool',1],bindState:['element',-1],currentState:['element',bind],baseStates:array('element',[bind]),deltaStates:array('element',[]),faceSets:array('element',sets),deltaStateWeights:array('vector2',[]),deltaStateWeightsLagged:array('vector2',[])})
  const dag=add('DmeDag','dotacraft',{transform:['element',transform('')],shape:['element',mesh],visible:['bool',1],children:array('element',[])})
  const axis=add('DmeAxisSystem','',{upAxis:['int',3],forwardParity:['int',1],coordSys:['int',0]})
  const base=add('DmeTransformsList','',{transforms:array('element',[transform('')])})
  const model=add('DmeModel','dotacraft',{transform:['element',transform('')],shape:['element',-1],visible:['bool',1],children:array('element',[...roots,dag]),jointList:array('element',[...joints,dag]),baseStates:array('element',[base]),axisSystem:['element',axis]})
  elements[0].fields={skeleton:['element',model],model:['element',model]}
  return writeDmx(elements)
}
const kinds={element:1,int:2,float:3,bool:4,string:5,vector2:9,vector3:10,quaternion:13}
// Двійковий DMX версії 9, у якому Source2Viewer віддає моделі Valve.
function writeDmx(elements){
  const strings=new Map(),parts=[]
  const id=s=>{if(!strings.has(s))strings.set(s,strings.size);return strings.get(s)}
  const int=v=>{const b=Buffer.alloc(4);b.writeInt32LE(v);return b},text=s=>Buffer.from(s+'\0'),real=list=>Buffer.from(new Float32Array(list).buffer)
  const put=(kind,v)=>kind==='element'||kind==='int'?int(v):kind==='bool'?Buffer.from([v]):kind==='float'?real([v]):real(v)
  for(const e of elements)parts.push(int(id(e.type)),int(id(e.name)),randomBytes(16))
  for(const e of elements){
    const fields=Object.entries(e.fields)
    parts.push(int(fields.length))
    for(const [name,[type,v]] of fields){
      const list=type.endsWith('_array'),kind=type.replace('_array','')
      parts.push(int(id(name)),Buffer.from([kinds[kind]+(list?32:0)]))
      // У детальній моделі понад сто тисяч чисел: стільки аргументів за раз push не приймає.
      if(list){parts.push(int(v.length));for(const x of v)parts.push(kind==='string'?text(x):put(kind,x))}
      else parts.push(kind==='string'?int(id(v)):put(kind,v))
    }
  }
  return Buffer.concat([text('<!-- dmx encoding binary 9 format model 22 -->\n'),int(0),int(strings.size),...[...strings.keys()].map(text),int(elements.length),...parts])
}
const unit=v=>Math.max(0,Math.min(1,Number(v)||0))
export function vmat(color,{shine=.3,glow=0,mask,two}={}){
  const s=unit(shine),g=unit(glow)
  return `"Layer0"
{
	"shader"	"hero.vfx"
	"F_USE_STATUS_EFFECTS_PROXY"	"1"
${mask?`	"F_ALPHA_TEST"	"1"
	"TextureTranslucency"	"${color.replace('_color.png','_trans.png')}"
`:''}${two?`	"F_RENDER_BACKFACES"	"1"
`:''}${g?`	"F_MASKS_1"	"1"
	"TextureDetailMask"	"[0.000000 0.000000 0.000000 0.000000]"
	"TextureDiffuseWarpMask"	"[0.000000 0.000000 0.000000 0.000000]"
	"TextureMetalnessMask"	"[0.000000 0.000000 0.000000 0.000000]"
	"TextureSelfIllumMask"	"[${g.toFixed(6)} ${g.toFixed(6)} ${g.toFixed(6)} 0.000000]"
`:''}	"g_flSpecularExponent"	"${(4+s*36).toFixed(2)}"
	"g_flSpecularScale"	"${(s*1.6).toFixed(3)}"
	"g_flRimLightScale"	"0.5"
	"g_vRimLightColor"	"[1.000000 1.000000 1.000000 0.000000]"
	"TextureColor"	"${color}"
	"TextureFresnelWarpRim"	"materials/default/default_fresnelwarprim.tga"
}
`
}
function floats(text,limit){
  const b=Buffer.from(String(text),'base64')
  if(b.length%4||b.length>limit)throw Error('Невірна 3D-модель.')
  return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))
}
// Дані приходять із браузера, тому індекси, числа й розміри перевіряються.
export function readMesh(m,bones){
  const position=floats(m.position,3600000),normal=floats(m.normal,3600000),uv=floats(m.uv,2400000),count=position.length/3
  const raw=Buffer.from(String(m.index),'base64'),index=new Uint32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length-raw.length%4))
  const image=Buffer.from(String(m.image),'base64'),mask=m.mask===undefined?null:Buffer.from(String(m.mask),'base64')
  if(!count||position.length%3||normal.length!==position.length||uv.length!==count*2||!index.length||index.length%3||index.length>900000||index.some(i=>i>=count)||
    [position,normal,uv].some(a=>a.some(v=>!Number.isFinite(v)||Math.abs(v)>10000)))throw Error('Невірна 3D-модель.')
  if([image,mask].some(b=>b&&(b.length>6000000||b.length<24||b.readUInt32BE(0)!==0x89504e47||b.readUInt32BE(16)>1024||b.readUInt32BE(20)>1024)))throw Error('Невірна текстура 3D-моделі.')
  const mesh={position,normal,uv,index,image,mask,two:m.two===true,shine:m.shine,glow:m.glow}
  if(bones){
    const j=Buffer.from(String(m.joints),'base64')
    mesh.joints=new Uint16Array(j.buffer.slice(j.byteOffset,j.byteOffset+j.length-j.length%2));mesh.weights=floats(m.weights,4800000)
    if(mesh.joints.length!==count*4||mesh.weights.length!==count*4||mesh.joints.some(i=>i>=bones)||mesh.weights.some(w=>!(w>=0&&w<=1)))throw Error('Невірна 3D-модель.')
  }
  return mesh
}
const nothing={position:new Float32Array(9),normal:new Float32Array([0,1,0,0,1,0,0,1,0]),uv:new Float32Array(6),index:new Uint32Array([0,1,2])}
nothing.position[3]=nothing.position[7]=.0001
function writeMaterials(list,src,folder){
  fs.mkdirSync(path.join(src,folder),{recursive:true})
  // Порожня сітка теж має матеріал: один прозорий для ока трикутник.
  return (list.length?list:[{}]).map((m,i)=>{
    const file=folder+'/m'+i+'.vmat',color=folder+'/m'+i+'_color.png'
    if(m.image)fs.writeFileSync(path.join(src,color),m.image)
    if(m.mask)fs.writeFileSync(path.join(src,color.replace('_color.png','_trans.png')),m.mask)
    fs.writeFileSync(path.join(src,file),vmat(m.image?color:'[0.000000 0.000000 0.000000 0.000000]',m))
    return file
  })
}
const decompile=(files,{src,pak,vrf})=>execFileSync(vrf,['-i',pak,'-f',files.join(','),'-d','-o',src],{cwd:src,windowsHide:true,timeout:120000,maxBuffer:64000000})
// Готує одну деталь. Повертає файл .vmdl, який треба скомпілювати.
export function modelSource({file,bone,hide,meshes},{src,pak,vrf}){
  const source=file.replace(/_c$/,''),folder='materials/dotacraft/'+source.replace(/\.vmdl$/,'').replace(/^models\//,'').replaceAll('/','_')
  const vmdl=path.join(src,source)
  // Цілого героя розпаковано однією командою.
  if(!fs.existsSync(vmdl))decompile([file],{src,pak,vrf})
  if(!fs.existsSync(vmdl))throw Error('Не вдалося прочитати модель.')
  const root=parseKv(fs.readFileSync(vmdl,'utf8')),nodes=root.rootNode.children,node=type=>nodes.find(n=>n._class===type)
  const list=meshes.map(m=>readMesh(m))
  if(list.reduce((n,m)=>n+m.index.length/3,0)>100000)throw Error('Завелика 3D-модель: понад 100 000 трикутників.')
  if(!list.length&&!hide)throw Error('У деталі немає змін.')
  const materials=writeMaterials(list,src,folder)
  const mesh=source.replace(/\.vmdl$/,'_dotacraft.dmx'),bones=(node('Skeleton')?.children||[]).filter(b=>b._class==='Bone')
  fs.writeFileSync(path.join(src,mesh),meshDmx({bones,bone,meshes:list.length?list:[nothing],materials}))
  const own={_class:'RenderMeshFile',name:'dotacraft',filename:mesh}
  if(hide){
    const keep=nodes.filter(n=>['BoneMarkupList','AttachmentList','HitboxSetList','Skeleton'].includes(n._class))
    root.rootNode.children=[...keep,{_class:'RenderMeshList',children:[own]},{_class:'MaterialGroupList',children:[{_class:'DefaultMaterialGroup',name:'default',remaps:[]}]}]
  }else{
    // Коли сітка й анімація речі мають одну назву, Source2Viewer затирає сітку анімацією.
    if(node('RenderMeshList').children.some(m=>!fs.readFileSync(path.join(src,m.filename)).includes('DmeMesh')))throw Error('Оригінал цієї речі не можна залишити, тож сховай його: '+path.basename(source,'.vmdl'))
    node('RenderMeshList').children.push(own)
    for(const lod of node('LODGroupList')?.children||[])if(lod.mesh_references)lod.mesh_references.push({mesh_name:'dotacraft'})
  }
  fs.writeFileSync(vmdl,writeKv(root))
  return {vmdl,folder}
}
const invisible=`"Layer0"
{
	"shader"	"hero.vfx"
	"F_ALPHA_TEST"	"1"
	"F_USE_STATUS_EFFECTS_PROXY"	"1"
	"TextureColor"	"[0.000000 0.000000 0.000000 0.000000]"
	"TextureTranslucency"	"[0.000000 0.000000 0.000000 0.000000]"
	"TextureFresnelWarpRim"	"materials/default/default_fresnelwarprim.tga"
}
`
// Ланцюжки, які гойдаються: волосся, спідниця, плащ. Дані з браузера, тож усе перевіряється.
export function readSway(sway,names){
  if(sway===undefined)return []
  if(!Array.isArray(sway)||sway.length>64||sway.some(c=>!names.includes(c?.bone)||!Array.isArray(c.points)||c.points.length<2||c.points.length>6||
    c.points.some(p=>!Array.isArray(p)||p.length!==3||p.some(v=>typeof v!=='number'||!(Math.abs(v)<1000)))))throw Error('Невірна 3D-модель.')
  return sway.map(({bone,points},i)=>({bone,names:points.map((_,k)=>'dc_'+i+'_'+k),points:points.map(([x,y,z])=>[z/.0254,x/.0254,y/.0254])}))
}
// Матриця повороту Source з кутів: нахил, поворот, крен. І назад.
const spin=([pitch,yaw,roll])=>{
  const [p,y,r]=[pitch,yaw,roll].map(a=>a*Math.PI/180),[sp,cp,sy,cy,sr,cr]=[p,y,r].flatMap(a=>[Math.sin(a),Math.cos(a)])
  return [cp*cy,sr*sp*cy-cr*sy,cr*sp*cy+sr*sy,cp*sy,sr*sp*sy+cr*cy,cr*sp*sy-sr*cy,-sp,sr*cp,cr*cp]
}
const anglesOf=m=>[Math.asin(Math.max(-1,Math.min(1,-m[6]))),Math.atan2(m[3],m[0]),Math.atan2(m[7],m[8])].map(a=>a*180/Math.PI)
const turned=(m,v)=>[0,3,6].map(i=>m[i]*v[0]+m[i+1]*v[1]+m[i+2]*v[2]),product=(a,b)=>[0,3,6].flatMap(i=>[0,1,2].map(k=>a[i]*b[k]+a[i+1]*b[k+3]+a[i+2]*b[k+6]))
const back=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]],long=v=>Math.hypot(...v)||1
// Нові кістки ростуть від кісток героя. Вісь X кожної дивиться на наступний суглоб.
export function addSway(roots,chains){
  const world=new Map()
  const walk=(b,m,at)=>{
    const here=m?at.map((v,i)=>v+turned(m,b.origin)[i]):b.origin,own=m?product(m,spin(b.angles)):spin(b.angles)
    world.set(b.name,{b,m:own,at:here})
    for(const c of b.children||[])if(c._class==='Bone')walk(c,own,here)
  }
  for(const b of roots)if(b._class==='Bone')walk(b)
  for(const {bone,names,points} of chains){
    let up=world.get(bone)
    if(!up)throw Error('У деталі немає потрібної кістки.')
    points.forEach((p,k)=>{
      const next=k<points.length-1?points[k+1].map((v,i)=>v-p[i]):null
      let m=up.m
      if(next){
        const x=next.map(v=>v/long(next)),side=Math.abs(x[2])<.9?[0,0,1]:[1,0,0]
        let y=[side[1]*x[2]-side[2]*x[1],side[2]*x[0]-side[0]*x[2],side[0]*x[1]-side[1]*x[0]];y=y.map(v=>v/long(y))
        const z=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]]
        m=[x[0],y[0],z[0],x[1],y[1],z[1],x[2],y[2],z[2]]
      }
      const b={_class:'Bone',name:names[k],origin:turned(back(up.m),p.map((v,i)=>v-up.at[i])),angles:anglesOf(product(back(up.m),m)),do_not_discard:true,children:[]}
      ;(up.b.children??=[]).push(b);up={b,m,at:p}
    })
  }
}
// Перший суглоб тримає герой, далі що ближче до кінця, то вільніше.
// Компілятор приймає пружність тільки дробом: на «1» замість «1.0» він зупиняється.
const float=n=>({$typed:n.toFixed(6)})
// stray_radius не дає суглобу відлетіти від анімації далі, ніж на третину відстані до початку ланцюжка.
// Без цієї межі на різкому русі волосся розтягувалося смугами через пів екрана.
export const clothChain=({names,points})=>{
  const far=points.map((p,k)=>k?long(p.map((v,i)=>v-points[k-1][i])):0).map((_,k,all)=>all.slice(0,k+1).reduce((a,b)=>a+b,0))
  return {_class:'ClothChain',root_bone:names[0],chain:{joints:names.map((name,k)=>({joint_name:name,...k?{joint_parent:names[k-1],stray_radius:float(Math.max(.5,far[k]/3)),stray_radius_stretchiness:float(0)}:{simulate:false},
    stretch_spring:float(1),bend_spring:float(.3),goal_strength:float(k?Math.max(.35,.7-.1*k):1),goal_damping:float(.2)}))}}
}
// Замінює цілого героя. Модель тіла лишається Valve, бо в ній анімації: невидимим стає лише її матеріал.
// Нову сітку з усім скелетом героя несе перша стандартна річ, решта речей порожні.
export function heroSource({names:own0,meshes,sway},[body,...items],tools){
  const {src}=tools,own=path.basename(body,'.vmdl_c')
  if(!items.length)throw Error('У цього героя немає стандартних речей, тож повністю його не заміниш.')
  const chains=readSway(sway,own0),names=[...own0,...chains.flatMap(c=>c.names)],list=meshes.map(m=>readMesh(m,names.length))
  if(!list.length)throw Error('У деталі немає змін.')
  if(list.reduce((n,m)=>n+m.index.length/3,0)>100000)throw Error('Завелика 3D-модель: понад 100 000 трикутників.')
  decompile([body,...items],tools)
  const open=f=>parseKv(fs.readFileSync(path.join(src,f.replace(/_c$/,'')),'utf8')).rootNode.children
  const nodes=open(body),node=type=>nodes.find(n=>n._class===type)
  const hidden=new Set(node('RenderMeshList').children.flatMap(m=>fs.readFileSync(path.join(src,m.filename),'latin1').match(/materials\/[\w/.-]+?\.vmat(?=\0)/g)||[]))
  if(!hidden.size||[...hidden].some(f=>f.includes('..')))throw Error('Не вдалося прочитати модель.')
  for(const f of hidden){
    fs.mkdirSync(path.join(src,path.dirname(f)),{recursive:true})
    fs.writeFileSync(path.join(src,f),invisible)
  }
  addSway(node('Skeleton').children,chains)
  const parts=items.slice(1).map(file=>{
    const bone=open(file).find(n=>n._class==='Skeleton')?.children.find(b=>b._class==='Bone')?.name
    return modelSource({file,bone,hide:true,meshes:[]},tools)
  })
  const carrier=items[0].replace(/_c$/,''),folder='materials/dotacraft/hero_'+own,mesh=carrier.replace(/\.vmdl$/,'_dotacraft.dmx')
  fs.writeFileSync(path.join(src,mesh),meshDmx({bones:node('Skeleton').children.filter(b=>b._class==='Bone'),names,meshes:list,materials:writeMaterials(list,src,folder)}))
  fs.writeFileSync(path.join(src,carrier),writeKv({rootNode:{_class:'RootNode',children:[
    ...nodes.filter(n=>n._class==='BoneMarkupList'),{_class:'RenderMeshList',children:[{_class:'RenderMeshFile',name:'dotacraft',filename:mesh}]},
    {_class:'MaterialGroupList',children:[{_class:'DefaultMaterialGroup',name:'default',remaps:[]}]},node('Skeleton'),...chains.map(clothChain)]}}))
  return {sources:[path.join(src,carrier),...parts.map(p=>p.vmdl),...[...hidden].map(f=>path.join(src,f))],files:items,folders:[folder,...parts.map(p=>p.folder)],hidden:[...hidden]}
}
// Для деяких моделей Source2Viewer зберігає рухи, але забуває вписати їх у .vmdl. Перелік беремо з блока ASEQ.
const askMoves=(files,{src,pak,vrf})=>execFileSync(vrf,['-i',pak,'-f',files.join(','),'-b','ASEQ'],{cwd:src,windowsHide:true,timeout:120000,maxBuffer:256000000,encoding:'utf8'})
// Декомпілятор щоразу довго відкриває архів гри, тому всі істоти дістаємо за один раз.
export function unpackCreatures(files,tools){
  if(files.length<2)return tools
  decompile(files,tools)
  const parts=askMoves(files,tools).split(/^\[\d+\/\d+\] (\S+)\s*$/m),moves=new Map()
  for(let i=1;i<parts.length;i+=2)moves.set(parts[i],parts[i+1])
  return {...tools,moves}
}
function readSequences(file,tools){
  const text=tools.moves?.get(file)??askMoves([file],tools),at=text.indexOf('<!-- kv3')
  if(at<0)throw Error('Не вдалося прочитати модель.')
  return parseKv(text.slice(at))
}
function sequences(file,game,src){
  const list=game.m_localS1SeqDescArray.map(s=>{
    const source=file.replace(/\.vmdl_c$/,'_'+s.m_sName+'.dmx'),act=s.m_activityArray[0]
    return fs.existsSync(path.join(src,source))&&{_class:'AnimFile',name:s.m_sName,source_filename:source,fade_in_time:s.m_transition.m_flFadeInTime,fade_out_time:s.m_transition.m_flFadeOutTime,looping:s.m_flags.m_bLooping,delta:false,worldSpace:false,hidden:s.m_flags.m_bHidden,
      ...act&&{activity_name:act.m_name,activity_weight:act.m_nWeight},...s.m_footMotion.length||/run|walk/i.test(s.m_sName)?{children:[{_class:'ExtractMotion',extract_tx:true,extract_ty:false,extract_tz:false,extract_rz:false,linear:false,quadratic:false,motion_type:'uniform'}]}:{}}
  }).filter(Boolean)
  if(!list.length)throw Error('Не вдалося прочитати модель.')
  return list
}
// Сервер Доти називає анімації номерами зі своєї моделі, тому порядок має бути такий самий, як у грі.
// Декомпілятор ставить частини поворотів у кінець і губить позначки на зразок injured, тут це повертаємо.
export function orderMoves(moves,game){
  const flat=n=>n._class==='Folder'?n.children.flatMap(flat):[n],nodes=moves.children.flatMap(flat),pose=nodes.find(n=>n._class==='AnimBindPose'),left=new Set(nodes),same=(a,b)=>a?.toLowerCase()===b.toLowerCase()
  const names=game.m_localSequenceNameArray,last=names.findLastIndex(name=>nodes.some(n=>same(n.name,name))),acts=new Map(game.m_localS1SeqDescArray.map(s=>[s.m_sName.toLowerCase(),s.m_activityArray]))
  const list=names.slice(0,last+1).map(name=>{
    const node=nodes.find(n=>left.has(n)&&same(n.name,name))
    if(!node)return {...pose,_class:'AnimBindPose',name}
    left.delete(node)
    // Для бігу з шаром поворотів компілятор сам додає ще одну анімацію. Якщо в грі вона не поруч, шар прибираємо, інакше номери з'їдуть.
    if(names.includes('@@'+name)&&names[names.indexOf(name)+1]!=='@@'+name)node.children=node.children?.filter(c=>c._class!=='AnimAddLayer')
    const have=new Set((node.children||[]).filter(c=>c._class==='ActivityModifier').map(c=>c.activity_name)),extra=(acts.get(name.toLowerCase())||[]).slice(1).filter(a=>!have.has(a.m_name))
    if(extra.length)node.children=[...node.children||[],...extra.map(a=>({_class:'ActivityModifier',activity_name:a.m_name,activity_weight:a.m_nWeight}))]
    return node
  })
  moves.children=[...list,...left]
}
// Істота не має окремих речей, тому сітку міняємо в самій її моделі. Кістки, рухи, звуки й точки ефектів лишаються.
export function creatureSource({file,names,meshes},tools,still=false){
  const {src}=tools
  const list=meshes.map(m=>readMesh(m,names.length))
  if(!list.length)throw Error('У деталі немає змін.')
  if(list.reduce((n,m)=>n+m.index.length/3,0)>100000)throw Error('Завелика 3D-модель: понад 100 000 трикутників.')
  const source=file.replace(/_c$/,''),vmdl=path.join(src,source)
  if(!tools.moves)decompile([file],tools)
  const root=parseKv(fs.readFileSync(vmdl,'utf8')),nodes=root.rootNode.children
  const bones=nodes.find(n=>n._class==='Skeleton')?.children.filter(b=>b._class==='Bone')
  const moves=nodes.find(n=>n._class==='AnimationList'),any=n=>n._class==='AnimFile'||n.children?.some(any)
  // Головна база стоїть нерухомо, рухів у її моделі немає зовсім.
  if(!bones?.length||!moves&&!/_ancient/.test(file))throw Error('Не вдалося прочитати модель.')
  if(moves){
    const game=readSequences(file,tools)
    if(!any(moves))moves.children=sequences(file,game,src)
    orderMoves(moves,game)
  }
  // У побитої вежі інший скелет, тож модель тримається за його першу кістку. У мегакріпа він такий самий.
  const own=new Map(),look=b=>{own.set(b.name.toLowerCase(),b.name);b.children?.forEach(look)};bones.forEach(look)
  const same=n=>own.get(n.toLowerCase())||own.get(n.toLowerCase().replace(/_0$/,''))
  if(still&&names.every(same))names=names.map(same)
  else if(still){names=[bones[0].name];for(const m of list){m.joints.fill(0);m.weights=m.weights.map((_,i)=>i%4?0:1)}}
  const folder='materials/dotacraft/'+source.replace(/\.vmdl$/,'').replace(/^models\//,'').replaceAll('/','_'),mesh=source.replace(/\.vmdl$/,'_dotacraft.dmx')
  fs.writeFileSync(path.join(src,mesh),meshDmx({bones,names,meshes:list,materials:writeMaterials(list,src,folder)}))
  root.rootNode.children=[...nodes.filter(n=>!['RenderMeshList','LODGroupList','MaterialGroupList'].includes(n._class)),
    {_class:'RenderMeshList',children:[{_class:'RenderMeshFile',name:'dotacraft',filename:mesh}]},{_class:'MaterialGroupList',children:[{_class:'DefaultMaterialGroup',name:'default',remaps:[]}]}]
  fs.writeFileSync(vmdl,writeKv(root))
  return {vmdl,folder}
}
// Дерево стоїть на одній кістці й має пеньок. Міняємо стовбур із кроною, пеньок лишається.
// Одна модель іде замість усіх дерев своєї сторони, тож матеріали в них спільні.
export function treeSources({file,also,names,meshes},tools){
  const {src}=tools
  const list=meshes.map(m=>readMesh(m,names.length))
  if(!list.length)throw Error('У деталі немає змін.')
  if(list.reduce((n,m)=>n+m.index.length/3,0)>20000)throw Error('Завелике дерево: понад 20 000 трикутників. На карті їх сотні, і гра почне гальмувати.')
  for(const m of list){m.joints.fill(0);m.weights=m.weights.map((_,i)=>i%4?0:1)}
  const files=[file,...also],folder='materials/dotacraft/'+file.split('/').pop().replace('.vmdl_c','')
  if(!tools.moves)decompile(files,tools)
  const materials=writeMaterials(list,src,folder)
  return {folder,files,sources:files.map(f=>{
    const source=f.replace(/_c$/,''),vmdl=path.join(src,source),root=parseKv(fs.readFileSync(vmdl,'utf8')),nodes=root.rootNode.children
    const bones=nodes.find(n=>n._class==='Skeleton')?.children.filter(b=>b._class==='Bone'),shapes=nodes.find(n=>n._class==='RenderMeshList')?.children.filter(m=>!/stump/.test(m.name))
    if(!bones?.length||!shapes?.length)throw Error('Не вдалося прочитати модель.')
    const mesh=source.replace(/\.vmdl$/,'_dotacraft.dmx')
    fs.writeFileSync(path.join(src,mesh),meshDmx({bones,names:[bones[0].name],meshes:list,materials}))
    for(const s of shapes)s.filename=mesh
    const moves=nodes.find(n=>n._class==='AnimationList')
    if(moves)orderMoves(moves,readSequences(f,tools))
    fs.writeFileSync(vmdl,writeKv(root))
    return vmdl
  })}
}
