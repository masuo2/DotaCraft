// Заміна деталей героя: зі сцени 3D-майстерні робить вихідні файли моделі для resourcecompiler.
import fs from 'node:fs'
import path from 'node:path'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'

const header='<!-- kv3 encoding:text:version{e21c7f3c-8a33-41c5-9977-a76d3a32aa0d} format:modeldoc28:version{fb63b6ca-f435-4aa0-a2c7-c66ddc651dca} -->\n'
export function parseKv(text){
  const token=/\s*(?:<!--[^]*?-->\s*)?("""[^]*?"""|"(?:[^"\\]|\\.)*"|[{}\[\],=]|[^\s{}\[\],="]+)/y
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
    if(Number.isNaN(Number(s)))throw Error('Не вдалося прочитати модель.')
    return Number(s)
  }
  return value()
}
export function writeKv(value){
  const write=v=>Array.isArray(v)?'['+v.map(write).join(', ')+']':
    v&&typeof v==='object'?'{\n'+Object.entries(v).map(([k,x])=>(/^\w+$/.test(k)?k:JSON.stringify(k))+' = '+write(x)).join('\n')+'\n}':
    typeof v==='number'?(Number.isInteger(v)?String(v):v.toFixed(6)):JSON.stringify(v)
  return header+write(value)+'\n'
}
// Кути Source: нахил, поворот, крен у градусах.
function quaternion([pitch,yaw,roll]){
  const [p,y,r]=[pitch,yaw,roll].map(a=>a*Math.PI/360),[sp,cp,sy,cy,sr,cr]=[p,y,r].flatMap(a=>[Math.sin(a),Math.cos(a)])
  return [sr*cp*cy-cr*sp*sy,cr*sp*cy+sr*cp*sy,cr*cp*sy-sr*sp*cy,cr*cp*cy+sr*sp*sy]
}
// Модель у форматі DMX: кістки деталі та одна сітка, повністю прив'язана до однієї кістки.
export function meshDmx({bones,bone,meshes,materials}){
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
  const roots=bones.map(joint),index=names.indexOf(bone)
  if(index<0)throw Error('У деталі немає потрібної кістки.')
  const position=[],normal=[],uv=[],sets=[]
  meshes.forEach((m,k)=>{
    const start=position.length,faces=[]
    // glTF: метри, вгору Y. Source: дюйми, вгору Z.
    for(let i=0;i<m.position.length;i+=3){
      const p=m.position,q=m.normal
      position.push([p[i+2]/.0254,p[i]/.0254,p[i+1]/.0254])
      normal.push([q[i+2],q[i],q[i+1]])
      uv.push([m.uv[i/3*2],m.uv[i/3*2+1]])
    }
    for(let i=0;i<m.index.length;i+=3)faces.push(start+m.index[i],start+m.index[i+1],start+m.index[i+2],-1)
    const material=add('DmeMaterial','material'+k,{mtlName:['string',materials[k]]})
    sets.push(add('DmeFaceSet','faces'+k,{faces:array('int',faces),material:['element',material]}))
  })
  const order=position.map((_,i)=>i),bind=add('DmeVertexData','bind',{
    vertexFormat:array('string',['position$0','texcoord$0','normal$0','blendindices$0','blendweights$0']),jointCount:['int',1],flipVCoordinates:['bool',0],
    position$0:array('vector3',position),position$0Indices:array('int',order),texcoord$0:array('vector2',uv),texcoord$0Indices:array('int',order),
    normal$0:array('vector3',normal),normal$0Indices:array('int',order),blendindices$0:array('int',order.map(()=>index)),blendweights$0:array('float',order.map(()=>1))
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
      if(list)parts.push(int(v.length),...v.map(x=>kind==='string'?text(x):put(kind,x)))
      else parts.push(kind==='string'?int(id(v)):put(kind,v))
    }
  }
  return Buffer.concat([text('<!-- dmx encoding binary 9 format model 22 -->\n'),int(0),int(strings.size),...[...strings.keys()].map(text),int(elements.length),...parts])
}
const unit=v=>Math.max(0,Math.min(1,Number(v)||0))
export function vmat(color,{shine=.3,glow=0}={}){
  const s=unit(shine),g=unit(glow)
  return `"Layer0"
{
	"shader"	"hero.vfx"
	"F_USE_STATUS_EFFECTS_PROXY"	"1"
${g?`	"F_MASKS_1"	"1"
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
export function readMesh(m){
  const position=floats(m.position,3600000),normal=floats(m.normal,3600000),uv=floats(m.uv,2400000),count=position.length/3
  const raw=Buffer.from(String(m.index),'base64'),index=new Uint32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length-raw.length%4))
  const image=Buffer.from(String(m.image),'base64')
  if(!count||position.length%3||normal.length!==position.length||uv.length!==count*2||!index.length||index.length%3||index.length>900000||index.some(i=>i>=count)||
    [position,normal,uv].some(a=>a.some(v=>!Number.isFinite(v)||Math.abs(v)>10000)))throw Error('Невірна 3D-модель.')
  if(image.length>6000000||image.length<24||image.readUInt32BE(0)!==0x89504e47||image.readUInt32BE(16)>1024||image.readUInt32BE(20)>1024)throw Error('Невірна текстура 3D-моделі.')
  return {position,normal,uv,index,image,shine:m.shine,glow:m.glow}
}
const nothing={position:new Float32Array(9),normal:new Float32Array([0,1,0,0,1,0,0,1,0]),uv:new Float32Array(6),index:new Uint32Array([0,1,2])}
nothing.position[3]=nothing.position[7]=.0001
// Готує одну деталь. Повертає файл .vmdl, який треба скомпілювати.
export function modelSource({file,bone,hide,meshes},{src,pak,vrf}){
  const source=file.replace(/_c$/,''),folder='materials/dotacraft/'+source.replace(/\.vmdl$/,'').replace(/^models\//,'').replaceAll('/','_')
  execFileSync(vrf,['-i',pak,'-f',file,'-d','-o',src],{cwd:src,windowsHide:true,timeout:60000,maxBuffer:64000000})
  let vmdl=path.join(src,source)
  // Один файл Source2Viewer може покласти без папок.
  if(!fs.existsSync(vmdl))throw Error('Не вдалося прочитати модель.')
  const root=parseKv(fs.readFileSync(vmdl,'utf8')),nodes=root.rootNode.children,node=type=>nodes.find(n=>n._class===type)
  const list=meshes.map(readMesh)
  if(list.reduce((n,m)=>n+m.index.length/3,0)>100000)throw Error('Завелика 3D-модель: понад 100 000 трикутників.')
  if(!list.length&&!hide)throw Error('У деталі немає змін.')
  const materials=(list.length?list:[nothing]).map((_,i)=>folder+'/m'+i+'.vmat')
  fs.mkdirSync(path.join(src,folder),{recursive:true})
  // Порожня сітка теж має матеріал: один прозорий для ока трикутник.
  ;(list.length?list:[{}]).forEach((m,i)=>{
    if(m.image)fs.writeFileSync(path.join(src,folder,'m'+i+'_color.png'),m.image)
    fs.writeFileSync(path.join(src,materials[i]),vmat(m.image?folder+'/m'+i+'_color.png':'[0.000000 0.000000 0.000000 0.000000]',m))
  })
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
