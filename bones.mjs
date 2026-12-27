// Редактор кісток і форми 3D-моделі. Відкривається поверх майстерні та повертає їй готовий .glb.
import * as THREE from 'three'
import {OrbitControls} from './vendor/three/controls/OrbitControls.js'
import {TransformControls} from './vendor/three/controls/TransformControls.js'
import {RoomEnvironment} from './vendor/three/environments/RoomEnvironment.js'
import {GLTFLoader} from './vendor/three/loaders/GLTFLoader.js'
import {FBXLoader} from './vendor/three/loaders/FBXLoader.js'
import {GLTFExporter} from './vendor/three/exporters/GLTFExporter.js'
import {t,translatePage} from './i18n.mjs'
translatePage()
const $=id=>document.getElementById(id),all=(s,root=document)=>[...root.querySelectorAll(s)]
const V=(...a)=>new THREE.Vector3(...a),M=()=>new THREE.Matrix4()
const status=text=>$('status').textContent=text

const stage=$('stage'),canvas=$('canvas'),paper=$('names').getContext('2d')
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.autoClear=false
// Кістки й ручки малюються другим шаром, тому їх видно крізь модель.
const scene=new THREE.Scene(),above=new THREE.Scene(),camera=new THREE.PerspectiveCamera(35,1,.01,1000)
const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true
const generator=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment()
scene.environment=generator.fromScene(room,.04).texture;room.dispose();generator.dispose()
for(const s of [scene,above]){const sun=new THREE.DirectionalLight('#fff',2);sun.position.set(3,5,4);s.add(sun)}
above.add(new THREE.AmbientLight('#fff',1.4))
const gizmo=new TransformControls(camera,canvas);gizmo.size=.8;above.add(gizmo.getHelper())
const proxy=new THREE.Object3D();scene.add(proxy)
const ring=new THREE.Mesh(new THREE.RingGeometry(.97,1,64),new THREE.MeshBasicMaterial({color:'#fff',side:THREE.DoubleSide,depthTest:false}))
ring.visible=false;above.add(ring)

let model=null,meshes=[],bones=[],skeletons=[],guests=[],base=new Map(),clips=[],mixer=null,playing=null,title='',vrm=null,extent=1,grid=null
let mode='look',bone=null,part=null,tool='rotate',brush='grab',paint='add',hover=null,changed=false,ticket=0
const label=o=>o.userData.name||o.name||'—'

// ---- Відкриття ----
// Файл користувача не має права звертатися в мережу: лише власні дані та вибрані поруч файли.
async function read(data,near,kind){
  const manager=new THREE.LoadingManager()
  let missing=0
  manager.setURLModifier(url=>{
    if(/^(blob|data):/.test(url))return url
    const file=near.get(decodeURIComponent(url).split(/[\\/]/).pop().toLowerCase())
    if(file)return file
    missing++
    return 'data:,'
  })
  const buffer=data instanceof ArrayBuffer?data:await data.arrayBuffer()
  if(kind==='fbx'){
    let root
    try{root=new FBXLoader(manager).parse(buffer,'')}catch{throw Error(t('Не вдалося прочитати модель.'))}
    // FBX рахує в сантиметрах, а .glb у метрах.
    root.scale.multiplyScalar((root.userData.unitScaleFactor||1)/100)
    root.traverse(o=>{if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(standard):standard(o.material)})
    single(root)
    return {scene:root,animations:root.animations||[]}
  }
  try{
    const made=await new GLTFLoader(manager).parseAsync(buffer,'')
    if(made.parser.json.extensions?.VRM||made.parser.json.extensions?.VRMC_vrm)made.scene.traverse(o=>{if(o.isMesh){o.geometry.deleteAttribute('color');for(const m of [o.material].flat())m.vertexColors=false}})
    return made
  }
  catch(e){
    if(/DRACO|meshopt|KTX2/i.test(e.message))throw Error(t('Модель стиснена, такі поки не відкриваються. Збережи її без Draco, Meshopt і KTX2.'))
    if(missing)throw Error(t('Бракує файлів. Вибери .gltf разом із .bin і текстурами або збережи модель як .glb.'))
    throw Error(t('Не вдалося прочитати модель.'))
  }
}
// Коли у FBX кілька частин, завантажувач робить копію кожної кістки всередині неї самої.
function single(root){
  const swap=new Map(),still=b=>b.position.length()<1e-4&&Math.abs(b.quaternion.w)>1-1e-6&&b.scale.distanceTo({x:1,y:1,z:1})<1e-4
  root.traverse(o=>{if(o.isBone&&o.parent?.isBone&&o.name===o.parent.name&&still(o))swap.set(o,o.parent)})
  const real=b=>{while(swap.has(b))b=swap.get(b);return b}
  root.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.bones=o.skeleton.bones.map(real)})
  for(const b of swap.keys()){for(const c of [...b.children])real(b).add(c);b.removeFromParent()}
}
const standard=m=>new THREE.MeshStandardMaterial({name:m.name,color:m.color,map:m.map,normalMap:m.normalMap,emissive:m.emissive,emissiveMap:m.emissiveMap,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,side:m.side,roughness:.8})
// Речі героя мають кістки з тими самими назвами, тому сідають на скелет тіла.
function wear(body,item){
  const joints=new Map(),own=[],swap=new Map()
  body.traverse(o=>{if(o.isBone&&!joints.has(o.name))joints.set(o.name,o)})
  item.traverse(o=>{if(o.isBone)own.push(o)})
  for(const b of own)if(joints.has(b.name))swap.set(b,joints.get(b.name))
  for(const b of own)if(!swap.has(b)&&swap.has(b.parent))swap.get(b.parent).add(b)
  item.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.bones=o.skeleton.bones.map(b=>swap.get(b)||b)})
  // Зайві копії кісток, які вже замінено, лише плутали б список.
  for(const b of own)if(swap.has(b)&&!swap.has(b.parent))b.removeFromParent()
  body.add(item)
}
// Кожна частина отримує лише свої вершини: у VRM один список буває спільним для десятків частин.
function compact(mesh){
  const g=mesh.geometry,at=g.attributes.position,source=g.index?g.index.array:Uint32Array.from({length:at.count-at.count%3},(_,i)=>i)
  const place=new Int32Array(at.count).fill(-1),from=[],index=new Uint32Array(source.length)
  for(let i=0;i<source.length;i++){let v=place[source[i]];if(v<0){v=place[source[i]]=from.length;from.push(source[i])}index[i]=v}
  const take=(a,Type)=>{const n=a.itemSize,b=new Type(from.length*n);from.forEach((f,to)=>{for(let k=0;k<n;k++)b[to*n+k]=a.getComponent(f,k)});return new THREE.BufferAttribute(b,n)}
  const out=new THREE.BufferGeometry()
  for(const [name,a] of Object.entries(g.attributes))if(name!=='tangent')out.setAttribute(name,take(a,name==='skinIndex'?Uint16Array:Float32Array))
  for(const [name,list] of Object.entries(g.morphAttributes))if(name!=='tangent')out.morphAttributes[name]=list.map(a=>Object.assign(take(a,Float32Array),{name:a.name}))
  out.morphTargetsRelative=g.morphTargetsRelative;out.name=g.name
  for(const p of g.groups)out.addGroup(p.start,p.count,p.materialIndex)
  out.setIndex(new THREE.BufferAttribute(from.length>65535?index:Uint16Array.from(index),1))
  const w=out.attributes.skinWeight?.array
  if(w)for(let i=0;i<w.length;i+=4){const sum=w[i]+w[i+1]+w[i+2]+w[i+3];if(sum>0)for(let k=0;k<4;k++)w[i+k]/=sum;else w[i]=1}
  if(!out.attributes.normal)out.computeVertexNormals()
  mesh.geometry=out;mesh.frustumCulled=false
}
function dispose(){
  playing?.stop();mixer?.stopAllAction();gizmo.detach();heatOff()
  model?.traverse(o=>{
    o.geometry?.dispose();o.skeleton?.dispose()
    for(const m of [o.material].flat().filter(Boolean)){for(const v of Object.values(m))if(v?.isTexture){v.source?.data?.close?.();v.dispose()}m.dispose()}
  })
  if(model)scene.remove(model)
  if(grid){scene.remove(grid);grid.geometry.dispose();grid.material.dispose()}
}
async function show(name,parts,files=[]){
  const mine=++ticket,near=new Map(files.map(f=>[f.name.toLowerCase(),URL.createObjectURL(f)]))
  status(t('Завантажую модель…'))
  try{
    const kind=name.split('.').pop().toLowerCase(),loaded=[]
    for(const p of parts)loaded.push({...await read(p.data,near,kind),weapon:p.weapon})
    if(mine!==ticket)return
    const next=new THREE.Scene(),[body,...items]=loaded;next.name=body.scene.name
    if(kind==='fbx')next.add(body.scene);else next.add(...body.scene.children)
    let found=0;next.traverse(o=>{if(o.isMesh)found++})
    if(!found)throw Error(t('У файлі немає 3D-моделі.'))
    dispose()
    model=next;guests=[]
    for(const item of items){if(item.weapon)guests.push(item.scene);wear(model,item.scene)}
    vrm=await human(body);clips=body.animations||[];title=name.replace(/\.\w+$/,'')
    model.updateMatrixWorld(true)
    meshes=[];bones=[];skeletons=[];base=new Map()
    model.traverse(o=>{
      if(o.isMesh){compact(o);meshes.push(o);if(o.isSkinnedMesh&&!skeletons.includes(o.skeleton))skeletons.push(o.skeleton)}
      if(o.isBone)bones.push(o)
      base.set(o,[o.position.clone(),o.quaternion.clone(),o.scale.clone()])
    })
    // Кожна частина знає всі кістки, інакше пензель не зміг би прив'язати її до нової.
    for(const s of new Set(meshes.filter(m=>m.isSkinnedMesh&&!isGuest(m)).map(m=>m.skeleton))){
      const seen=new Set(s.bones),like=s.bones[0].matrixWorld.clone().multiply(s.boneInverses[0])
      for(const b of bones)if(!seen.has(b)&&!isGuest(b)){s.bones.push(b);s.boneInverses.push(b.matrixWorld.clone().invert().multiply(like))}
      s.dispose();s.init()
    }
    scene.add(model);mixer=new THREE.AnimationMixer(model);playing=null
    past.length=future.length=0;changed=false;bone=part=hover=null;D=null
    drawBones();listBones();listParts();tellHistory()
    $('clip').replaceChildren(new Option(t('Без анімації'),''),...clips.map((c,i)=>new Option(c.name||'#'+(i+1),i)))
    $('title').textContent=title;$('save').disabled=$('done').disabled=false
    const d=mesh3d(),box=new THREE.Box3().setFromArray(d.pos);extent=box.getSize(V()).length()||1
    grid=new THREE.GridHelper(extent*2,20,'#71edc3','#3a4757');grid.position.set(...box.getCenter(V()).setY(box.min.y));scene.add(grid)
    $('info').textContent=info()
    view('front');setMode('look');look()
    status(bones.length?t('Готово. Клацни на модель, і побачиш, яка кістка рухає це місце.'):t('Готово, але в моделі немає кісток. Зроби їх у «Суглобах».'))
  }catch(e){if(mine===ticket)status(e.message)}
  finally{for(const url of near.values())URL.revokeObjectURL(url)}
}
const info=()=>t('Трикутників: {a} · вершин: {b} · кісток: {c} · частин: {d}',{a:meshes.reduce((n,m)=>n+m.geometry.index.count/3,0),b:meshes.reduce((n,m)=>n+m.geometry.attributes.position.count,0),c:bones.length,d:meshes.length})
// Підписи кісток людини з VRM: без них майстерня не впізнає модель після збереження.
async function human(file){
  const x=file.parser?.json.extensions||{},node=i=>Number.isInteger(i)&&file.parser.json.nodes[i]?file.parser.getDependency('node',i):null
  const key=x.VRM?'VRM':x.VRMC_vrm?'VRMC_vrm':'',from=x[key]
  if(!from?.humanoid?.humanBones)return null
  const list=key==='VRM'?from.humanoid.humanBones.map(b=>[b.bone,b.node]):Object.entries(from.humanoid.humanBones).map(([k,b])=>[k,b?.node])
  const found=[];for(const [name,i] of list){const o=await node(i);if(o)found.push([name,o])}
  const {texture,thumbnailImage,...meta}=from.meta||{}
  return {key,found,meta,version:from.specVersion}
}
function openFiles(list){
  const files=[...list],main=files.find(f=>/\.(glb|gltf|vrm|fbx)$/i.test(f.name))
  if(!main)return status(files.some(f=>/\.blend$/i.test(f.name))?t('Файл .blend уміє відкривати тільки Blender. Збережи звідти як glTF 2.0: File → Export.'):t('Вибери модель .glb, .gltf, .vrm або .fbx.'))
  if(files.reduce((n,f)=>n+f.size,0)>300*1024*1024)return status(t('Файли моделі більші за 300 МіБ.'))
  if(changed&&!confirm(t('Є незбережені зміни. Відкрити іншу модель?')))return
  return show(main.name,[{data:main}],files.filter(f=>f!==main))
}

// ---- Вершини у просторі сцени ----
// Для кожної вершини тримаємо матрицю її кісток: правка форми працює і в позі.
let D=null
const skins=()=>{const map=new Map();for(const m of meshes)if(m.isSkinnedMesh)map.set(m,m.skeleton.bones.map((b,i)=>M().multiplyMatrices(m.matrixWorld,m.bindMatrixInverse).multiply(b.matrixWorld).multiply(m.skeleton.boneInverses[i]).multiply(m.bindMatrix).elements));return map}
const shown=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true}
function put(d,i,r,skin){
  const k=i-r.start,g=r.mesh.geometry.attributes,at=i*12,m=d.mat
  if(skin){
    const j=g.skinIndex.array,w=g.skinWeight.array
    for(let c=0;c<12;c++)m[at+c]=0
    for(let s=0;s<4;s++){const v=w[k*4+s];if(!v)continue;const e=skin[j[k*4+s]];if(e)for(let row=0;row<3;row++)for(let col=0;col<4;col++)m[at+row*4+col]+=v*e[col*4+row]}
  }else{const e=r.mesh.matrixWorld.elements;for(let row=0;row<3;row++)for(let col=0;col<4;col++)m[at+row*4+col]=e[col*4+row]}
  const p=g.position.array,x=p[k*3],y=p[k*3+1],z=p[k*3+2]
  for(let row=0;row<3;row++)d.pos[i*3+row]=m[at+row*4]*x+m[at+row*4+1]*y+m[at+row*4+2]*z+m[at+row*4+3]
}
function mesh3d(){
  if(D)return D
  model.updateMatrixWorld(true)
  const list=meshes.filter(shown),ranges=[];let n=0,tris=0
  for(const mesh of list){const count=mesh.geometry.attributes.position.count;ranges.push({mesh,start:n,count});n+=count;tris+=mesh.geometry.index.count}
  const d={n,ranges,pos:new Float32Array(n*3),mat:new Float32Array(n*12),tri:new Uint32Array(tris),weld:null},skin=skins()
  let at=0
  for(const r of ranges){
    for(let i=0;i<r.count;i++)put(d,r.start+i,r,skin.get(r.mesh))
    const index=r.mesh.geometry.index.array;for(let i=0;i<index.length;i++)d.tri[at++]=index[i]+r.start
  }
  return D=d
}
const rangeOf=(d,i)=>d.ranges.find(r=>i<r.start+r.count)
// Шви текстур розрізають сітку, тому вершини в одній точці мають рухатися разом.
function weld(d){
  if(d.weld)return d.weld
  const box=new THREE.Box3().setFromArray(d.pos),k=131000/(Math.max(...box.getSize(V()).toArray())||1),seen=new Map(),out=new Uint32Array(d.n)
  for(let i=0;i<d.n;i++){
    const key=Math.round((d.pos[i*3]-box.min.x)*k)+Math.round((d.pos[i*3+1]-box.min.y)*k)*131072+Math.round((d.pos[i*3+2]-box.min.z)*k)*17179869184
    let id=seen.get(key);if(id===undefined)seen.set(key,id=seen.size)
    out[i]=id
  }
  d.groups=seen.size
  return d.weld=out
}
function hit(ray){
  const d=mesh3d(),{pos:p,tri}=d,{x:ox,y:oy,z:oz}=ray.origin,{x:dx,y:dy,z:dz}=ray.direction
  let best=Infinity,face=-1
  for(let f=0;f<tri.length;f+=3){
    const a=tri[f]*3,b=tri[f+1]*3,c=tri[f+2]*3,ax=p[a],ay=p[a+1],az=p[a+2]
    const e1=p[b]-ax,e2=p[b+1]-ay,e3=p[b+2]-az,g1=p[c]-ax,g2=p[c+1]-ay,g3=p[c+2]-az
    const px=dy*g3-dz*g2,py=dz*g1-dx*g3,pz=dx*g2-dy*g1,det=e1*px+e2*py+e3*pz
    if(det===0)continue
    const tx=ox-ax,ty=oy-ay,tz=oz-az,u=(tx*px+ty*py+tz*pz)/det
    if(u<0||u>1)continue
    const qx=ty*e3-tz*e2,qy=tz*e1-tx*e3,qz=tx*e2-ty*e1,v=(dx*qx+dy*qy+dz*qz)/det
    if(v<0||u+v>1)continue
    const s=(g1*qx+g2*qy+g3*qz)/det
    if(s>0&&s<best){best=s;face=f}
  }
  if(face<0)return null
  const at=i=>V().fromArray(p,tri[face+i]*3),a=at(0),normal=at(1).sub(a).cross(at(2).sub(a)).normalize()
  if(normal.dot(ray.direction)>0)normal.negate()
  return {point:ray.at(best,V()),normal,vertex:tri[face]}
}
// Нова точка сцени → координати у файлі.
const back=M()
function writeAt(d,i,x,y,z){
  const r=rangeOf(d,i),m=d.mat,a=i*12
  back.set(m[a],m[a+1],m[a+2],m[a+3],m[a+4],m[a+5],m[a+6],m[a+7],m[a+8],m[a+9],m[a+10],m[a+11],0,0,0,1)
  if(Math.abs(back.determinant())<1e-12)return
  back.invert();const e=back.elements,at=r.mesh.geometry.attributes.position,k=(i-r.start)*3
  at.array[k]=e[0]*x+e[4]*y+e[8]*z+e[12];at.array[k+1]=e[1]*x+e[5]*y+e[9]*z+e[13];at.array[k+2]=e[2]*x+e[6]*y+e[10]*z+e[14]
  at.needsUpdate=true;d.pos[i*3]=x;d.pos[i*3+1]=y;d.pos[i*3+2]=z
}
function smoothNormals(d){
  const w=weld(d),out=new Float32Array(d.groups*3),p=d.pos,tri=d.tri
  for(let f=0;f<tri.length;f+=3){
    const a=tri[f]*3,b=tri[f+1]*3,c=tri[f+2]*3,x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],u=p[c]-p[a],v=p[c+1]-p[a+1],s=p[c+2]-p[a+2]
    const nx=y*s-z*v,ny=z*u-x*s,nz=x*v-y*u
    for(const i of [tri[f],tri[f+1],tri[f+2]]){const g=w[i]*3;out[g]+=nx;out[g+1]+=ny;out[g+2]+=nz}
  }
  return out
}

// ---- Скасування ----
const past=[],future=[]
function tellHistory(){$('undo').disabled=!past.length;$('redo').disabled=!future.length}
function remember(undo,redo){past.push({undo,redo});if(past.length>60)past.shift();future.length=0;changed=true;tellHistory()}
function step(from,to,way){
  if(stroke||gizmo.dragging||!from.length)return
  stopClip();heatOff();const s=from.pop();s[way]();to.push(s);D=null;drawBones();heatOn();listParts();tellBone();aim();tellHistory()
}
const undo=()=>step(past,future,'undo'),redo=()=>step(future,past,'redo')
// Стан скелета: місце кожної кістки, прив'язка до моделі та початкова поза.
function skeletonState(){
  const nodes=bones.map(b=>[b,b.position.clone(),b.quaternion.clone(),b.scale.clone(),base.get(b)])
  const loose=meshes.map(m=>[m,m.position.clone(),m.quaternion.clone(),m.scale.clone(),base.get(m)])
  const binds=[...new Set(skeletons.flatMap(s=>s.boneInverses))].map(m=>[m,m.clone()])
  return ()=>{
    for(const [o,p,q,s,b] of [...nodes,...loose]){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s);base.set(o,b)}
    for(const [m,v] of binds)m.copy(v)
  }
}
const keep=(list,names)=>{
  const saved=list.map(m=>[m,names.map(n=>m.geometry.attributes[n]?.array.slice())])
  return only=>()=>{for(const [m,arrays] of saved)if(only.has(m))names.forEach((n,i)=>{if(arrays[i]){m.geometry.attributes[n].array.set(arrays[i]);m.geometry.attributes[n].needsUpdate=true}})}
}

// Увесь склад скелета: хто на чому тримається, які сітки й кістки є. Історія лінійна, тому досить посилань.
function structure(){
  const nodes=[];model.traverse(o=>nodes.push([o,o.children.slice(),o.position.clone(),o.quaternion.clone(),o.scale.clone(),base.get(o)]))
  const sets=skeletons.map(s=>[s,s.bones.slice(),s.boneInverses.map(m=>m.clone())]),skin=meshes.map(m=>[m,m.geometry.attributes.skinIndex,m.geometry.attributes.skinWeight]),b=bones.slice()
  return ()=>{
    const now=[];model.traverse(o=>now.push(o));for(const o of now)if(o!==model){o.parent=null;o.children=[]}
    for(const [o,kids,p,q,s,start] of nodes){o.children=kids.slice();for(const k of kids)k.parent=o;o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s);if(start)base.set(o,start)}
    bones=b.slice();meshes=skin.map(x=>x[0]);skeletons=sets.map(x=>x[0])
    for(const [m,j,w] of skin)for(const [name,a] of [['skinIndex',j],['skinWeight',w]])if(a)m.geometry.setAttribute(name,a);else m.geometry.deleteAttribute(name)
    for(const [s,list,inverses] of sets){s.bones=list.slice();s.boneInverses=inverses.map(m=>m.clone())}
    settle()
  }
}
function settle(){
  model.updateMatrixWorld(true);D=null
  for(const s of skeletons){s.dispose();s.init()}
  // Програвач пам'ятає старі вузли, тому після зміни складу потрібен новий.
  mixer=new THREE.AnimationMixer(model)
  if(bone&&!bones.includes(bone))bone=null
  hover=null;listBones()
}
function remake(work){
  if(!model||stroke||gizmo.dragging)return
  stopClip();heatOff();gizmo.detach()
  const before=structure()
  rest(bones);model.updateMatrixWorld(true);D=null
  let next
  try{next=work()}catch(e){before();heatOn();drawBones();aim();return status(e.message)}
  settle();remember(before,structure())
  drawBones();listParts();chooseBone(next===undefined?bone:next)
  $('info').textContent=info()
}

// ---- Скелет: додати, витягнути, поділити, віддзеркалити, видалити ----
const at=o=>V().setFromMatrixPosition(o.matrixWorld)
const isGuest=o=>{for(;o;o=o.parent)if(guests.includes(o))return true;return false}
function freeName(name){let n=name,i=1;while(bones.some(b=>label(b)===n||b.name===n))n=name+'_'+ ++i;return n}
function makeBone(name,parent,point){
  const b=new THREE.Bone();b.name=freeName(name);(parent||model).add(b)
  b.position.copy((parent||model).worldToLocal(point.clone()));b.updateMatrixWorld(true)
  base.set(b,[b.position.clone(),b.quaternion.clone(),b.scale.clone()]);bones.push(b)
  for(const s of skeletons){
    const j=s.bones.indexOf(parent);if(j<0)continue
    // У початковій позі нова кістка не має зсувати модель.
    s.bones.push(b);s.boneInverses.push(b.matrixWorld.clone().invert().multiply(parent.matrixWorld).multiply(s.boneInverses[j]))
  }
  return b
}
// Суглоб стає в нову точку, а сусідні кістки й модель лишаються на місці.
function seat(b,point){
  const old=b.matrixWorld.clone(),kids=b.children.map(c=>[c,c.matrixWorld.clone()]),saved=binds(b)
  b.position.copy(b.parent.worldToLocal(point.clone()));b.updateMatrixWorld(true);const inverse=b.matrixWorld.clone().invert()
  for(const [c,world] of kids){X.multiplyMatrices(inverse,world).decompose(c.position,c.quaternion,c.scale);c.updateMatrixWorld(true)}
  X.multiplyMatrices(inverse,old);for(const [m,v] of saved)m.multiplyMatrices(X,v)
  for(const o of [b,...b.children])base.set(o,[o.position.clone(),o.quaternion.clone(),o.scale.clone()])
}
function tail(b){
  const kid=b.children.find(c=>c.isBone);if(kid)return at(kid)
  const way=b.parent?.isBone?at(b).sub(at(b.parent)):V(0,extent*.08,0);if(way.length()<extent*.01)way.set(0,extent*.08,0)
  return at(b).add(way.clampLength(extent*.02,extent*.12))
}
function needBone(){if(bone)return bone;throw Error(t('Спочатку вибери кістку.'))}
// Модель без кісток отримує перший скелет: кожна частина тримається на ньому цілком.
function rig(first){
  const s=new THREE.Skeleton([first],[first.matrixWorld.clone().invert()]);skeletons.push(s)
  meshes=meshes.map(m=>{
    if(m.isSkinnedMesh)return m
    const g=m.geometry,n=g.attributes.position.count,w=new Float32Array(n*4),next=new THREE.SkinnedMesh(g,m.material),home=m.parent,world=m.matrixWorld.clone()
    for(let i=0;i<n;i++)w[i*4]=1
    g.setAttribute('skinIndex',new THREE.BufferAttribute(new Uint16Array(n*4),4));g.setAttribute('skinWeight',new THREE.BufferAttribute(w,4))
    next.name=m.name;next.userData={...m.userData};next.visible=m.visible;next.frustumCulled=false
    next.position.copy(m.position);next.quaternion.copy(m.quaternion);next.scale.copy(m.scale)
    if(m.morphTargetInfluences)next.morphTargetInfluences=m.morphTargetInfluences.slice()
    base.set(next,base.get(m));if(part===m)part=next
    home.children[home.children.indexOf(m)]=next;next.parent=home;m.parent=null
    for(const k of [...m.children])next.add(k)
    next.updateMatrixWorld(true);next.bind(s,world);return next
  })
  D=null
}
$('addBone').onclick=()=>remake(()=>{
  if(!bones.length){
    const box=new THREE.Box3().setFromArray(mesh3d().pos),b=makeBone('root',null,box.getCenter(V()).setY(box.min.y));rig(b)
    status(t('Скелет почато. Додай наступні кістки, а потім розстав ваги.'));return b
  }
  const from=needBone(),b=makeBone('bone',from,tail(from).lerp(at(from),from.children.some(c=>c.isBone)?.5:0))
  status(t('Кістку додано. Постав її стрілками на місце й розстав ваги.'));return b
})
$('extrude').onclick=()=>remake(()=>{
  const from=needBone();let end=from;while(end.children.some(c=>c.isBone))end=end.children.find(c=>c.isBone)
  const b=makeBone('bone',end,tail(end));status(t('Кістку додано. Постав її стрілками на місце й розстав ваги.'));return b
})
$('splitBone').onclick=()=>remake(()=>{
  const from=needBone(),kids=from.children.filter(c=>c.isBone);if(kids.length!==1)throw Error(t('Цю не поділиш: з кістки має виходити рівно одна наступна.'))
  const b=makeBone(label(from),from,at(from).lerp(at(kids[0]),.5));hang(kids[0],b);status(t('Кістку поділено навпіл.'));return b
})
function hang(b,parent){
  parent.attach(b);b.updateMatrixWorld(true);base.set(b,[b.position.clone(),b.quaternion.clone(),b.scale.clone()])
}
const sides2=[[/left/,'right'],[/Left/,'Right'],[/LEFT/,'RIGHT'],[/right/,'left'],[/Right/,'Left'],[/RIGHT/,'LEFT']]
function otherSide(n){
  for(const [from,to] of sides2)if(from.test(n))return n.replace(from,to)
  const swap={l:'r',L:'R',r:'l',R:'L'},m=n.replace(/(^|[_.\- ])([lr])(?=$|[_.\- ]|\d)/i,(_,a,b)=>a+swap[b])
  return m===n?null:m
}
$('mirrorBone').onclick=()=>remake(()=>{
  const top=needBone(),list=[];top.traverse(b=>{if(b.isBone)list.push(b)})
  if(Math.abs(at(top).x)<extent*.004)throw Error(t('Ця кістка посередині, дзеркалити нічого. Вибери руку, ногу чи щось збоку.'))
  const pair=new Map()
  for(const b of list){
    const p=at(b),point=V(-p.x,p.y,p.z);let name=otherSide(label(b))
    if(!name){const l=p.x>0;b.userData.name=freeName(label(b)+(l?'_L':'_R'));name=otherSide(label(b))}
    const there=bones.find(x=>label(x)===name)
    if(there){seat(there,point);pair.set(b,there);continue}
    const up=pair.get(b.parent)||bones.find(x=>x!==b.parent&&label(x)===otherSide(label(b.parent)))||b.parent
    const made=makeBone('bone',up.isBone?up:null,point);made.userData.name=name;pair.set(b,made)
  }
  status(t('Кістки віддзеркалено на другий бік.'));return top
})
$('dropBone').onclick=()=>remake(()=>{
  const b=needBone(),kept=skeletons.filter(s=>s.bones.includes(b))
  if(bones.length<2||kept.some(s=>s.bones.length<2))throw Error(t('Це остання кістка скелета.'))
  // Вагу забирає найближчий предок, а без нього перша з дітей.
  const heir=s=>{for(let p=b.parent;p;p=p.parent){const j=s.bones.indexOf(p);if(j>=0)return j}const kid=s.bones.findIndex(x=>x!==b&&b.children.includes(x));return kid>=0?kid:s.bones.findIndex(x=>x!==b)}
  for(const m of meshes)if(m.isSkinnedMesh&&kept.includes(m.skeleton)){
    const j=m.skeleton.bones.indexOf(b),to=heir(m.skeleton),g=m.geometry,s=g.attributes.skinIndex.array.slice(),w=g.attributes.skinWeight.array.slice(),fix=i=>i>j?i-1:i
    for(let i=0;i<s.length;i+=4){
      for(let k=0;k<4;k++)if(s[i+k]===j){
        const same=[0,1,2,3].find(x=>x!==k&&s[i+x]===to&&w[i+x]>0)
        if(same===undefined)s[i+k]=to;else{w[i+same]+=w[i+k];w[i+k]=0;s[i+k]=to}
      }
      for(let k=0;k<4;k++)s[i+k]=fix(s[i+k])
    }
    g.setAttribute('skinIndex',new THREE.BufferAttribute(s,4));g.setAttribute('skinWeight',new THREE.BufferAttribute(w,4))
  }
  for(const s of kept){const j=s.bones.indexOf(b);s.bones.splice(j,1);s.boneInverses.splice(j,1)}
  const home=b.parent
  for(const c of [...b.children]){home.attach(c);c.updateMatrixWorld(true);if(base.has(c))base.set(c,[c.position.clone(),c.quaternion.clone(),c.scale.clone()])}
  home.remove(b);bones.splice(bones.indexOf(b),1);status(t('Кістку видалено. Її вагу забрала сусідня.'));return home.isBone?home:null
})
$('parent').onchange=e=>{const to=bones[e.target.value];remake(()=>{const b=needBone();hang(b,to||model);status(t('Кістку перевішено.'));return b})}
// Місця суглобів людини за пропорціями тіла: руки шукаємо за найдальшими точками, ноги за найнижчими.
$('human').onclick=()=>remake(()=>{
  const p=mesh3d().pos,box=new THREE.Box3().setFromArray(p),size=box.getSize(V()),mid=box.getCenter(V()),H=size.y,y=k=>box.min.y+H*k
  const middle=test=>{const s=V();let n=0;for(let i=0;i<p.length;i+=3)if(test(p[i],p[i+1],p[i+2])){s.x+=p[i];s.y+=p[i+1];s.z+=p[i+2];n++}return n?s.divideScalar(n):null}
  const chest=middle((a,b)=>b>y(.6)&&b<y(.75)&&Math.abs(a-mid.x)<H*.1)||mid,cx=chest.x,cz=chest.z,point=(x,h,z=cz)=>V(x,y(h),z)
  const make=(name,parent,where)=>makeBone('mixamorig'+name,parent,where)
  const hips=make('Hips',null,point(cx,.53));rig(hips)
  let spine=hips;for(const [name,h] of [['Spine',.59],['Spine1',.65],['Spine2',.72],['Neck',.83],['Head',.87]]){spine=make(name,spine,point(cx,h));if(name==='Spine2')hips.chest=spine}
  const top=hips.chest;delete hips.chest
  for(const [name,s] of [['Left',1],['Right',-1]]){
    const reach=s>0?box.max.x-cx:cx-box.min.x,tip=middle((a,b)=>(a-cx)*s>reach*.93&&b>y(.25))||point(cx+s*reach,.8)
    const shoulder=point(cx+s*H*.03,.8),arm=point(cx+s*Math.min(H*.1,reach*.5),.8),hand=arm.clone().lerp(tip,.86)
    let b=top;for(const [part,where] of [['Shoulder',shoulder],['Arm',arm],['ForeArm',arm.clone().lerp(hand,.5)],['Hand',hand]])b=make(name+part,b,where)
    const foot=middle((a,b)=>b<y(.05)&&(a-cx)*s>H*.005)||point(cx+s*H*.06,.02),hip=point(cx+s*H*.055,.5),ankle=V(foot.x,y(.05),Math.min(foot.z,cz+H*.02))
    b=hips;for(const [part,where] of [['UpLeg',hip],['Leg',hip.clone().lerp(ankle,.5).add(V(0,0,H*.006))],['Foot',ankle],['ToeBase',V(foot.x,y(.01),ankle.z+H*.06)]])b=make(name+part,b,where)
  }
  spread();status(t('Скелет є. Підправ суглоби, щоб стали на місця, і ще раз натисни «Розставити ваги автоматично».'));return hips
})
// Вагу ділять чотири найближчі кістки: що ближче вершина, то сильніший вплив.
function spread(){
  const d=mesh3d()
  let done=0
  for(const r of d.ranges){
    const m=r.mesh;if(!m.isSkinnedMesh||isGuest(m))continue
    const list=m.skeleton.bones,segments=[],k=r.count*4,s=new Uint16Array(k),w=new Float32Array(k)
    list.forEach((b,j)=>{const a=at(b),kids=b.children.filter(c=>list.includes(c));for(const e of kids.length?kids.map(at):[tail(b)])segments.push([j,a.x,a.y,a.z,e.x-a.x,e.y-a.y,e.z-a.z])})
    const best=new Float64Array(4),who=new Int32Array(4),tiny=(extent*.002)**2
    for(let i=0;i<r.count;i++){
      const o=(r.start+i)*3,x=d.pos[o],y=d.pos[o+1],z=d.pos[o+2];best.fill(Infinity);who.fill(-1)
      for(const [j,ax,ay,az,ux,uy,uz] of segments){
        const vx=x-ax,vy=y-ay,vz=z-az,l=ux*ux+uy*uy+uz*uz,f=l?Math.max(0,Math.min(1,(vx*ux+vy*uy+vz*uz)/l)):0,q=(vx-f*ux)**2+(vy-f*uy)**2+(vz-f*uz)**2
        let c=who.indexOf(j);if(c>=0){if(q>=best[c])continue}else{if(q>=best[3])continue;c=3}
        for(;c>0&&best[c-1]>q;c--){best[c]=best[c-1];who[c]=who[c-1]}
        best[c]=q;who[c]=j
      }
      let sum=0;for(let c=0;c<4;c++)if(who[c]>=0){const v=(1/(best[c]+tiny))**2;s[i*4+c]=who[c];w[i*4+c]=v;sum+=v}
      for(let c=0;c<4;c++)w[i*4+c]/=sum
    }
    m.geometry.setAttribute('skinIndex',new THREE.BufferAttribute(s,4));m.geometry.setAttribute('skinWeight',new THREE.BufferAttribute(w,4));done++
  }
  if(!done)throw Error(t('Спочатку додай кістки.'))
}
$('autoWeights').onclick=()=>remake(()=>{spread();status(t('Ваги розставлено. Покрути кістки в «Позі»: де гнеться криво, підмалюй пензлем.'))})

// ---- Кістки на екрані ----
const shape=(()=>{
  // Восьмигранник, як у Blender: широкий біля суглоба, гострий у кінці.
  const g=new THREE.BufferGeometry(),p=[[0,0,0],[.1,.1,0],[0,.1,.1],[-.1,.1,0],[0,.1,-.1],[0,1,0]],f=[]
  for(let i=1;i<5;i++){const n=i%4+1;f.push(p[0],p[n],p[i],p[5],p[i],p[n])}
  g.setAttribute('position',new THREE.Float32BufferAttribute(f.flat(),3));g.computeVertexNormals();return g
})()
let sticks=null,links=[],useful=new Set()
// Службові кістки, які не рухають жодної вершини, сірі й не заважають клікати.
function findUseful(){
  useful=new Set()
  for(const m of meshes)if(m.isSkinnedMesh){const {skinIndex:s,skinWeight:w}=m.geometry.attributes;for(let i=0;i<w.array.length;i++)if(w.array[i]>0)useful.add(m.skeleton.bones[s.array[i]])}
}
function drawBones(){
  findUseful()
  if(sticks){above.remove(sticks);sticks.dispose();sticks.material.dispose();sticks=null}
  links=[]
  for(const b of bones){
    const kids=b.children.filter(c=>c.isBone)
    for(const c of kids)links.push([b,c]);if(!kids.length)links.push([b,null])
  }
  if(!links.length)return
  sticks=new THREE.InstancedMesh(shape,new THREE.MeshLambertMaterial({transparent:true,opacity:.85}),links.length)
  sticks.frustumCulled=false;above.add(sticks)
}
const up=V(0,1,0),A=V(),B=V(),Q=new THREE.Quaternion(),S=V(),X=M(),tint=new THREE.Color()
function moveBones(){
  if(!sticks)return
  const on=$('showBones').checked&&mode!=='shape'&&mode!=='parts';sticks.visible=on
  if(!on)return
  links.forEach(([b,c],i)=>{
    A.setFromMatrixPosition(b.matrixWorld)
    if(c)B.setFromMatrixPosition(c.matrixWorld).sub(A)
    else{
      if(b.parent?.isBone)B.copy(A).sub(S.setFromMatrixPosition(b.parent.matrixWorld)).multiplyScalar(.5);else B.set(0,extent*.03,0)
      B.clampLength(extent*.006,extent*.03)
    }
    const l=B.length(),wide=Math.min(l,extent*.12)
    Q.setFromUnitVectors(up,l?B.divideScalar(l):B.copy(up));X.compose(A,Q,S.set(wide,Math.max(l,1e-9),wide));sticks.setMatrixAt(i,X)
    // У вагах заважали б усі, крім вибраної.
    if(mode==='weights'&&b!==bone)sticks.setMatrixAt(i,X.makeScale(0,0,0))
    sticks.setColorAt(i,tint.set(b===bone?'#ff9d3c':b===hover?'#ffffff':useful.has(b)?'#71edc3':'#66727f'))
  })
  sticks.instanceMatrix.needsUpdate=sticks.instanceColor.needsUpdate=true;sticks.boundingSphere=null
}
function moveNames(){
  const w=stage.clientWidth,h=stage.clientHeight;paper.clearRect(0,0,w,h)
  if(!model||mode==='shape'||mode==='parts')return
  const list=$('showNames').checked&&mode!=='weights'?bones:[...new Set([hover,bone])].filter(Boolean)
  paper.font='12px "Segoe UI",sans-serif';paper.lineWidth=3;paper.strokeStyle='#0c1016'
  for(const b of list){
    A.setFromMatrixPosition(b.matrixWorld).project(camera);if(A.z>1)continue
    const x=(A.x+1)/2*w+8,y=(1-A.y)/2*h-6;paper.strokeText(label(b),x,y);paper.fillStyle=b===bone?'#ff9d3c':'#ebeff6';paper.fillText(label(b),x,y)
  }
}
function listBones(){
  const find=$('search').value.trim().toLowerCase(),depth=b=>{let n=0;for(let p=b.parent;p?.isBone;p=p.parent)n++;return n}
  $('boneList').replaceChildren(...bones.filter(b=>label(b).toLowerCase().includes(find)).map(b=>{
    const x=document.createElement('button');x.textContent=label(b);x.style.paddingLeft=8+(find?0:depth(b)*11)+'px';x.classList.toggle('active',b===bone)
    x.onclick=()=>chooseBone(b);x.onmouseenter=()=>hover=b;x.onmouseleave=()=>hover=null;x.bone=b;return x
  }))
  if(!bones.length)$('boneList').textContent=t('У цій моделі немає кісток.')
}
function chooseBone(b){
  bone=b;for(const x of $('boneList').children){x.classList.toggle('active',x.bone===b);if(x.bone===b)x.scrollIntoView({block:'nearest'})}
  heatOn();tellBone();aim()
}
const euler=new THREE.Euler()
function tellBone(){
  $('human').hidden=!!bones.length;for(const id of ['extrude','splitBone','mirrorBone','dropBone'])$(id).disabled=!bone
  $('parentBox').hidden=!bone;$('autoWeights').disabled=!bones.length
  if(bone&&mode==='joints'){
    const inside=new Set();bone.traverse(o=>inside.add(o))
    $('parent').replaceChildren(new Option(t('Ні на чому'),''),...bones.flatMap((b,i)=>inside.has(b)?[]:[new Option(label(b),i)]));$('parent').value=bone.parent?.isBone?bones.indexOf(bone.parent):''
  }
  $('chosen').hidden=!bone||mode==='shape'||mode==='parts';if(!bone)return
  let count=0
  for(const m of meshes)if(m.isSkinnedMesh){
    const j=m.skeleton.bones.indexOf(bone);if(j<0)continue
    const {skinIndex:s,skinWeight:w}=m.geometry.attributes
    for(let i=0;i<s.count;i++)for(let k=0;k<4;k++)if(s.array[i*4+k]===j&&w.array[i*4+k]>0){count++;break}
  }
  if(document.activeElement!==$('boneName'))$('boneName').value=label(bone)
  $('boneInfo').textContent=t('Рухає вершин: {n}. Тримається на: {parent}',{n:count,parent:bone.parent?.isBone?label(bone.parent):'—'})
  tellTurn()
}
function tellTurn(){
  if(!bone)return
  euler.setFromQuaternion(Q.copy(base.get(bone)[1]).invert().multiply(bone.quaternion))
  for(const [id,v] of [['rx',euler.x],['ry',euler.y],['rz',euler.z]])if(document.activeElement!==$(id))$(id).value=Math.round(v*1800/Math.PI)/10||0
}
$('boneName').onchange=e=>{
  const b=bone,before=b.userData.name,next=e.target.value.trim()
  if(!next||bones.some(x=>x!==b&&label(x)===next)){status(next?t('Кістка з такою назвою вже є.'):t('Назва не може бути порожньою.'));e.target.value=label(b);return}
  if(next===label(b))return
  const set=v=>()=>{if(v===undefined)delete b.userData.name;else b.userData.name=v;listBones()}
  set(next)();remember(set(before),set(next));status(t('Кістку перейменовано.'))
}
for(const [id,axis] of [['rx','x'],['ry','y'],['rz','z']])$(id).onchange=()=>{
  stopClip();const before=skeletonState(),v=k=>(Number($(k).value)||0)*Math.PI/180
  bone.quaternion.copy(base.get(bone)[1]).multiply(Q.setFromEuler(euler.set(v('rx'),v('ry'),v('rz'))));D=null;remember(before,skeletonState())
}
const rest=list=>{for(const o of list){const [p,q,s]=base.get(o);o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s)}}
const posed=()=>bones.some(b=>{const [p,q,s]=base.get(b);return p.distanceTo(b.position)>1e-7||1-Math.abs(q.dot(b.quaternion))>1e-7||s.distanceTo(b.scale)>1e-6})
const reset=list=>{stopClip();if(!posed())return;const before=skeletonState();rest(list);D=null;remember(before,skeletonState());tellTurn()}
$('resetBone').onclick=()=>reset([bone]);$('resetPose').onclick=()=>reset(bones)

// ---- Вплив кістки кольором ----
let heated=null
const ramp=['#2440b8','#1fb5c9','#4fd35a','#ffd23e','#f0352b'].map(c=>new THREE.Color(c))
function heatOff(){
  if(!heated)return
  for(const [m,look,color] of heated.list){m.material=look;if(color)m.geometry.setAttribute('color',color);else m.geometry.deleteAttribute('color')}
  heated.material.dispose();heated=null
}
function heatOn(){
  heatOff();if(!model||mode!=='weights')return
  const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,wireframe:$('wire').checked})
  heated={material,list:meshes.map(m=>{
    const old=[m,m.material,m.geometry.attributes.color];m.geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count*3),3))
    m.material=Array.isArray(m.material)?m.material.map(()=>material):material;heat(m);return old
  })}
}
function heat(m){
  const c=m.geometry.attributes.color,j=m.isSkinnedMesh&&bone?m.skeleton.bones.indexOf(bone):-1,s=m.geometry.attributes.skinIndex?.array,w=m.geometry.attributes.skinWeight?.array
  for(let i=0;i<c.count;i++){
    let v=0;if(j>=0)for(let k=0;k<4;k++)if(s[i*4+k]===j)v+=w[i*4+k]
    const f=Math.min(v,.9999)*4,k=Math.floor(f);tint.lerpColors(ramp[k],ramp[k+1],f-k).toArray(c.array,i*3)
  }
  c.needsUpdate=true
}

// ---- Частини ----
function listParts(){
  if(part&&!meshes.includes(part))part=null
  $('partList').replaceChildren(...meshes.map((m,i)=>{
    const row=document.createElement('div'),name=document.createElement('button'),eye=document.createElement('button');row.className='part';row.classList.toggle('off',!m.visible)
    name.textContent=label(m)==='—'?t('Частина {n}',{n:i+1}):label(m);name.classList.toggle('active',m===part);name.onclick=()=>choosePart(m)
    eye.textContent=m.visible?t('Сховати'):t('Показати');eye.onclick=()=>{const v=!m.visible,set=x=>()=>{m.visible=x;D=null;listParts();aim()};set(v)();remember(set(!v),set(v))}
    row.append(name,eye);return row
  }))
  $('partLook').hidden=!part
  const c=part&&[part.material].flat()[0]?.color;if(c)$('color').value='#'+c.getHexString()
}
function choosePart(m){part=m;listParts();aim()}
$('remove').onclick=()=>{
  if(meshes.length<2)return status(t('Це остання частина моделі.'))
  // Частина може тримати інші вузли, тому зі сцени зникає лише її сітка.
  const m=part,at=meshes.indexOf(m),kids=[...m.children],home=m.parent
  const go=()=>{for(const k of kids)home.add(k);home.remove(m);meshes.splice(at,1);part=null},come=()=>{home.add(m);for(const k of kids)m.add(k);meshes.splice(at,0,m)}
  if(kids.length)return status(t('На цій частині тримаються інші, видалити не вийде. Просто сховай, у файл вона не піде.'))
  go();D=null;remember(come,go);listParts();aim()
}
let colorBefore=null
$('color').oninput=()=>{
  if(!part)return
  if(!colorBefore){colorBefore=part.material;part.material=Array.isArray(part.material)?part.material.map(m=>m.clone()):part.material.clone()}
  for(const m of [part.material].flat())m.color?.set($('color').value)
}
$('color').onchange=()=>{if(!colorBefore)return;const m=part,a=colorBefore,b=m.material;colorBefore=null;remember(()=>m.material=a,()=>m.material=b)}

// ---- Ручки: рухати, крутити, розмір ----
function aim(){
  gizmo.detach();if(!model)return
  if(mode==='pose'&&bone){gizmo.setMode(tool);gizmo.setSpace('local');gizmo.attach(bone)}
  else if(mode==='joints'&&bone){gizmo.setMode('translate');gizmo.setSpace('world');gizmo.attach(bone)}
  else if(mode==='parts'&&part&&shown(part)){
    const d=mesh3d(),r=d.ranges.find(r=>r.mesh===part),box=new THREE.Box3().setFromArray(d.pos.subarray(r.start*3,(r.start+r.count)*3))
    box.getCenter(proxy.position);proxy.quaternion.identity();proxy.scale.setScalar(1);proxy.updateMatrixWorld(true)
    gizmo.setMode(tool);gizmo.setSpace('world');gizmo.attach(proxy)
  }
}
let drag=null
gizmo.addEventListener('dragging-changed',e=>{
  orbit.enabled=!e.value
  if(e.value){
    model.updateMatrixWorld(true)
    if(gizmo.object===proxy){
      const d=mesh3d(),r=d.ranges.find(r=>r.mesh===part);drag={d,r,from:proxy.matrixWorld.clone().invert(),pos:d.pos.slice(r.start*3,(r.start+r.count)*3),normal:worldNormals(d,r),before:keep([part],['position','normal'])}
    }else drag={before:skeletonState(),old:mode==='joints'&&{world:bone.matrixWorld.clone(),kids:bone.children.map(c=>[c,c.matrixWorld.clone()]),binds:binds(bone)}}
    return
  }
  if(!drag)return
  if(drag.r){const m=part,only=new Set([m]);remember(drag.before(only),keep([m],['position','normal'])(only));aim()}
  else{
    if(mode==='joints')for(const o of [bone,...bone.children])if(base.has(o))base.set(o,[o.position.clone(),o.quaternion.clone(),o.scale.clone()])
    D=null;remember(drag.before,skeletonState());tellBone()
  }
  drag=null
})
const binds=b=>{const found=new Map();for(const s of skeletons)s.bones.forEach((x,i)=>{if(x===b)found.set(s.boneInverses[i],s.boneInverses[i].clone())});return found}
gizmo.addEventListener('objectChange',()=>{
  if(!drag)return
  if(drag.r){
    proxy.updateMatrixWorld(true);const move=M().multiplyMatrices(proxy.matrixWorld,drag.from),n=new THREE.Matrix3().getNormalMatrix(move),{d,r}=drag
    for(let i=0;i<r.count;i++){A.fromArray(drag.pos,i*3).applyMatrix4(move);writeAt(d,r.start+i,A.x,A.y,A.z);A.fromArray(drag.normal,i*3).applyMatrix3(n);writeNormal(d,r,i,A)}
    return
  }
  if(drag.old){
    // Рухається лише суглоб: модель і сусідні кістки лишаються на місці.
    bone.updateMatrixWorld(true);const inverse=bone.matrixWorld.clone().invert()
    for(const [c,world] of drag.old.kids){X.multiplyMatrices(inverse,world).decompose(c.position,c.quaternion,c.scale);c.updateMatrixWorld(true)}
    X.multiplyMatrices(inverse,drag.old.world);for(const [m,v] of drag.old.binds)m.multiplyMatrices(X,v)
  }else tellTurn()
})
function worldNormals(d,r){
  const out=new Float32Array(r.count*3),a=r.mesh.geometry.attributes.normal,n=new THREE.Matrix3()
  for(let i=0;i<r.count;i++){const m=d.mat,k=(r.start+i)*12;n.set(m[k],m[k+1],m[k+2],m[k+4],m[k+5],m[k+6],m[k+8],m[k+9],m[k+10]).invert().transpose();B.fromBufferAttribute(a,i).applyMatrix3(n).normalize().toArray(out,i*3)}
  return out
}
function writeNormal(d,r,i,n){
  const m=d.mat,k=(r.start+i)*12,a=r.mesh.geometry.attributes.normal
  B.set(m[k]*n.x+m[k+4]*n.y+m[k+8]*n.z,m[k+1]*n.x+m[k+5]*n.y+m[k+9]*n.z,m[k+2]*n.x+m[k+6]*n.y+m[k+10]*n.z).normalize().toArray(a.array,i*3);a.needsUpdate=true
}

// ---- Пензлі ----
const pointer=new THREE.Vector2(),caster=new THREE.Raycaster()
function ray(e){const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);caster.setFromCamera(pointer,camera);return caster.ray}
const radius=()=>extent*(.004+.2*(Number($('size').value)/100)**2),force=()=>Number($('power').value)/100
const brushing=()=>mode==='shape'||mode==='weights'
function near(d,point,r){
  const found=[],r2=r*r,p=d.pos
  for(let i=0;i<d.n;i++){const x=p[i*3]-point.x,y=p[i*3+1]-point.y,z=p[i*3+2]-point.z,l=x*x+y*y+z*z;if(l<r2)found.push([i,(1-l/r2)**2])}
  return found
}
const sides=(v,flip)=>flip?V(-v.x,v.y,v.z):v.clone()
let stroke=null
function begin(e,h){
  const d=mesh3d(),flips=$('mirror').checked?[false,true]:[false]
  if(mode==='weights'){
    if(!bone){status(t('Спочатку вибери кістку у списку або клацни на модель із Shift.'));return false}
    if(!meshes.some(m=>m.isSkinnedMesh&&m.skeleton.bones.includes(bone))){status(t('Ця кістка нічого не рухає. Вибери іншу.'));return false}
    stroke={d,flips:[false],touched:new Set(),before:keep(d.ranges.map(r=>r.mesh),['skinIndex','skinWeight']),names:['skinIndex','skinWeight'],skin:skins()}
  }else{
    weld(d)
    stroke={d,flips,touched:new Set(),before:keep(d.ranges.map(r=>r.mesh),['position','normal']),names:['position','normal'],smooth:smoothNormals(d),normals:new Map(d.ranges.map(r=>[r,worldNormals(d,r)]))}
    if(brush==='grab'){
      stroke.plane=new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(V()),h.point);stroke.start=h.point.clone();stroke.from=d.pos.slice()
      stroke.grips=flips.map(f=>[f,near(d,sides(h.point,f),radius())])
    }
  }
  return true
}
function dab(e,h){
  const {d}=stroke
  if(mode==='shape'&&brush==='grab'){
    const at=ray(e).intersectPlane(stroke.plane,V());if(!at)return
    at.sub(stroke.start);const sum=new Map()
    for(const [f,list] of stroke.grips){const v=sides(at,f);for(const [i,w] of list){const s=sum.get(i)||V();sum.set(i,s.addScaledVector(v,w))}}
    for(const [i,v] of sum)writeAt(d,i,stroke.from[i*3]+v.x,stroke.from[i*3+1]+v.y,stroke.from[i*3+2]+v.z)
    return renormal(sum.keys())
  }
  if(!h)return
  if(mode==='weights')return paintWeights(near(d,h.point,radius()))
  for(const f of stroke.flips){
    const list=near(d,sides(h.point,f),radius())
    if(brush==='smooth')relax(d,list)
    else{const n=sides(h.normal,f).multiplyScalar(radius()*force()*.08*(brush==='grow'?1:-1));for(const [i,w] of list)writeAt(d,i,d.pos[i*3]+n.x*w,d.pos[i*3+1]+n.y*w,d.pos[i*3+2]+n.z*w)}
    renormal(list.map(x=>x[0]))
  }
}
function relax(d,list){
  const w=weld(d),mine=new Set(list.map(([i])=>w[i])),sum=new Map()
  const add=(g,i)=>{const s=sum.get(g)||[0,0,0,0];s[0]+=d.pos[i*3];s[1]+=d.pos[i*3+1];s[2]+=d.pos[i*3+2];s[3]++;sum.set(g,s)}
  for(let f=0;f<d.tri.length;f+=3)for(let k=0;k<3;k++){const i=d.tri[f+k];if(mine.has(w[i])){add(w[i],d.tri[f+(k+1)%3]);add(w[i],d.tri[f+(k+2)%3])}}
  const next=list.map(([i,v])=>{const s=sum.get(w[i]);if(!s)return null;const k=v*force()*.6;return [i,...[0,1,2].map(c=>d.pos[i*3+c]+(s[c]/s[3]-d.pos[i*3+c])*k)]})
  for(const x of next)if(x)writeAt(d,...x)
}
// Нормаль повертається разом із поверхнею, тож ручні нормалі моделі не губляться.
function renormal(list){
  const {d}=stroke,now=smoothNormals(d),w=weld(d)
  for(const i of list){
    const r=rangeOf(d,i),g=w[i]*3;stroke.touched.add(r.mesh)
    A.fromArray(stroke.smooth,g).normalize();S.fromArray(now,g).normalize();if(!A.lengthSq()||!S.lengthSq())continue
    Q.setFromUnitVectors(A,S);writeNormal(d,r,i-r.start,A.fromArray(stroke.normals.get(r),(i-r.start)*3).applyQuaternion(Q))
  }
}
function paintWeights(list){
  const {d,skin}=stroke
  for(const [i,v] of list){
    const r=rangeOf(d,i),m=r.mesh;if(!m.isSkinnedMesh)continue
    const j=m.skeleton.bones.indexOf(bone);if(j<0)continue
    const s=m.geometry.attributes.skinIndex,w=m.geometry.attributes.skinWeight,k=(i-r.start)*4,slots=[0,1,2,3]
    let at=slots.find(x=>s.array[k+x]===j&&w.array[k+x]>0)
    const now=at===undefined?0:w.array[k+at],next=THREE.MathUtils.clamp(now+v*force()*.15*(paint==='add'?1:-1),0,1)
    if(next===now)continue
    if(at===undefined){at=slots.reduce((a,b)=>w.array[k+b]<w.array[k+a]?b:a);s.array[k+at]=j;w.array[k+at]=0}
    const others=slots.filter(x=>x!==at),sum=others.reduce((n,x)=>n+w.array[k+x],0)
    if(sum>1e-6)for(const x of others)w.array[k+x]*=(1-next)/sum
    else if(next<1){
      // Вершину тримала лише ця кістка: решту ваги бере її найближчий предок.
      let p=bone.parent,q=-1;while(p&&(q=m.skeleton.bones.indexOf(p))<0)p=p.parent
      if(q<0)continue
      s.array[k+others[0]]=q;w.array[k+others[0]]=1-next
    }
    w.array[k+at]=next;s.needsUpdate=w.needsUpdate=true;put(d,i,r,skin.get(m));stroke.touched.add(m)
  }
  for(const m of stroke.touched)heat(m)
}
function finish(){
  const s=stroke;stroke=null;orbit.enabled=true
  if(!s?.touched.size)return
  remember(s.before(s.touched),keep([...s.touched],s.names)(s.touched));if(mode==='weights'){findUseful();tellBone()}
}

// ---- Мишка ----
let down=null
canvas.addEventListener('pointerdown',e=>{
  if(!model||e.button!==0||gizmo.axis)return
  down={x:e.clientX,y:e.clientY};if(!brushing()||e.shiftKey||e.altKey)return
  const h=hit(ray(e));if(!h||!begin(e,h))return
  orbit.enabled=false;down=null;canvas.setPointerCapture(e.pointerId);dab(e,h)
},true)
let last=null
canvas.addEventListener('pointermove',e=>{last=e})
function follow(){
  const e=last;last=null;if(!e||!model)return
  if(stroke){const h=mode==='shape'&&brush==='grab'?null:hit(ray(e));dab(e,h);if(h)place(h);return}
  if(e.buttons||playing)return
  if(brushing()){const h=hit(ray(e));ring.visible=!!h;if(h)place(h)}
  else if(sticks?.visible)hover=stickAt(e)
}
function place(h){ring.position.copy(h.point);ring.quaternion.setFromUnitVectors(V(0,0,1),h.normal);ring.scale.setScalar(radius())}
canvas.addEventListener('pointerleave',()=>{ring.visible=false;hover=null})
const stickAt=e=>{ray(e);const found=sticks?.visible?caster.intersectObject(sticks).map(x=>links[x.instanceId][0]):[];return found.find(b=>useful.has(b))||null}
for(const name of ['pointerup','pointercancel'])canvas.addEventListener(name,e=>{
  if(stroke){if(last)follow();finish();return}
  const d=down;down=null;if(!d||Math.hypot(e.clientX-d.x,e.clientY-d.y)>4||name==='pointercancel')return
  if(mode==='shape')return
  if(playing)D=null
  const h=hit(ray(e))
  if(mode==='parts')return h&&choosePart(rangeOf(mesh3d(),h.vertex).mesh)
  const b=mode!=='weights'&&stickAt(e)
  if(b)return chooseBone(b)
  if(!h)return
  // Клік по тілу вибирає кістку, яка найбільше його рухає.
  const r=rangeOf(mesh3d(),h.vertex),m=r.mesh,k=(h.vertex-r.start)*4
  if(m.isSkinnedMesh){const w=m.geometry.attributes.skinWeight.array,s=[0,1,2,3].reduce((a,b)=>w[k+b]>w[k+a]?b:a);chooseBone(m.skeleton.bones[m.geometry.attributes.skinIndex.array[k+s]])}
  else for(let p=m.parent;p;p=p.parent)if(p.isBone)return chooseBone(p)
})

// ---- Режими й вигляд ----
const help={
  look:()=>t('Крути мишкою, наближай коліщатком, пересувай правою кнопкою. Клацнеш на модель, і покаже кістку.'),
  pose:()=>t('Клацни на кістку й покрути, щоб глянути, чи гарно все гнеться. У гру ця поза не піде, там рухає герой.'),
  joints:()=>t('Тут додаєш, видаляєш і пересуваєш кістки. Сама модель не зрушиться.'),
  weights:()=>t('Вибери кістку й замалюй те, що вона має рухати. Shift і клік вибирає іншу.'),
  shape:()=>t('Веди пензлем по моделі. Треба покрутити камеру? Тягни повз модель або тримай Shift.'),
  parts:()=>t('Клацни на частину, а далі пересувай, фарбуй або прибирай. Сховане у файл не піде.')
}
function setMode(next){
  mode=next;finish();ring.visible=false
  for(const b of all('[data-mode]')){b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',b.dataset.mode===mode)}
  for(const b of all('[data-for]'))b.hidden=!b.dataset.for.split(' ').includes(mode)
  $('help').textContent=help[mode]()
  if(mode!=='look')stopClip()
  // Суглоби ставлять у початковій позі, як у режимі Edit у Blender.
  if(mode==='joints'&&model&&posed()){reset(bones);status(t('Позу скинуто, щоб суглоби стали на свої місця.'))}
  if(model){heatOn();tellBone();aim()}
}
function choice(name,get,set){const tell=()=>{for(const b of all('[data-'+name+']'))b.classList.toggle('active',b.dataset[name]===get())};for(const b of all('[data-'+name+']'))b.onclick=()=>{set(b.dataset[name]);tell()};tell()}
choice('tool',()=>tool,v=>{tool=v;aim()});choice('brush',()=>brush,v=>brush=v);choice('paint',()=>paint,v=>paint=v)
for(const b of all('[data-mode]'))b.onclick=()=>setMode(b.dataset.mode)
function look(){
  for(const m of meshes)for(const x of [heated?.list.find(l=>l[0]===m)?.[1]||m.material].flat()){
    x.wireframe=$('wire').checked;x.userData.solid??=[x.transparent,x.opacity,x.depthWrite]
    ;[x.transparent,x.opacity,x.depthWrite]=$('ghost').checked?[true,.35,false]:x.userData.solid;x.needsUpdate=true
  }
  if(heated)heated.material.wireframe=$('wire').checked
  if(grid)grid.visible=$('floor').checked
}
for(const id of ['wire','ghost','floor'])$(id).onchange=look
$('search').oninput=listBones
function view(side){
  if(!model)return
  const d=mesh3d(),box=new THREE.Box3().setFromArray(d.pos),size=box.getSize(V()),c=box.getCenter(V()),far=size.length()/2/Math.sin(camera.fov*Math.PI/360)/Math.min(1,camera.aspect)
  const way=side==='side'?V(1,0,0):side==='top'?V(0,1,.001):side==='front'?V(0,.05,1):camera.position.clone().sub(orbit.target)
  camera.near=far/200;camera.far=far*50;camera.updateProjectionMatrix();orbit.target.copy(c);camera.position.copy(c).addScaledVector(way.normalize(),far);orbit.update()
}
for(const b of all('[data-view]'))b.onclick=()=>view(b.dataset.view)
$('focus').onclick=()=>view()
function stopClip(){if(!playing)return;playing=null;mixer.stopAllAction();$('clip').value='';D=null}
$('clip').onchange=e=>{const v=e.target.value;stopClip();e.target.value=v;if(v!==''){playing=mixer.clipAction(clips[v]);playing.reset().play()}}
addEventListener('keydown',e=>{
  if(/INPUT|SELECT/.test(e.target.tagName)&&!/checkbox|range|color/.test(e.target.type))return
  const k=e.code
  if(e.ctrlKey||e.metaKey){if(k==='KeyZ'){e.preventDefault();e.shiftKey?redo():undo()}else if(k==='KeyY'){e.preventDefault();redo()}return}
  if(mode==='joints'&&(k==='Delete'||k==='KeyX'))return $('dropBone').disabled||$('dropBone').click()
  if(mode==='joints'&&k==='KeyE')return $('extrude').disabled||$('extrude').click()
  if(mode==='joints'&&k==='KeyA'&&e.shiftKey)return $('addBone').click()
  if(k==='KeyF')view();else if(k==='Digit1'||k==='Numpad1')view('front');else if(k==='Digit3'||k==='Numpad3')view('side');else if(k==='Digit7'||k==='Numpad7')view('top')
  else if(k==='KeyW'||k==='KeyG')$$('translate');else if(k==='KeyE')$$('rotate');else if(k==='KeyR')$$(e.shiftKey?'rotate':'scale')
})
const $$=v=>document.querySelector('[data-tool="'+v+'"]').click()
$('undo').onclick=undo;$('redo').onclick=redo

// ---- Збереження ----
async function pack(){
  stopClip();heatOff();const wasGhost=$('ghost').checked,wasWire=$('wire').checked;$('ghost').checked=$('wire').checked=false;look()
  const hidden=guests.filter(g=>g.visible);for(const g of hidden)g.visible=false
  try{
    if(!meshes.some(shown))throw Error(t('Усі частини сховано. Покажи хоча б одну.'))
    model.updateMatrixWorld(true)
    const exporter=new GLTFExporter()
    exporter.register(w=>({afterParse(){
      // Завантажувач спрощує назви вузлів, а у файл мають піти справжні.
      for(const [o,i] of w.nodeMap)if(w.json.nodes[i]){const n=w.json.nodes[i];n.name=label(o);if(n.extras){delete n.extras.name;if(!Object.keys(n.extras).length)delete n.extras}}
      for(const m of w.json.materials||[])if(m.extras){delete m.extras.solid;if(!Object.keys(m.extras).length)delete m.extras}
      if(!vrm)return
      const list=vrm.found.map(([k,o])=>[k,w.nodeMap.get(o)]).filter(x=>x[1]!==undefined)
      w.json.extensions={...w.json.extensions,[vrm.key]:{specVersion:vrm.version,meta:vrm.meta,humanoid:{humanBones:vrm.key==='VRM'?list.map(([bone,node])=>({bone,node})):Object.fromEntries(list.map(([k,node])=>[k,{node}]))}}}
      w.extensionsUsed[vrm.key]=true
    }}))
    // Рухи видалених кісток у файл не йдуть.
    const moves=clips.map(c=>{const n=c.clone();n.tracks=n.tracks.filter(x=>THREE.PropertyBinding.findNode(model,THREE.PropertyBinding.parseTrackName(x.name).nodeName));return n}).filter(c=>c.tracks.length)
    return await exporter.parseAsync(model,{binary:true,animations:moves,onlyVisible:true})
  }finally{for(const g of hidden)g.visible=true;$('ghost').checked=wasGhost;$('wire').checked=wasWire;look();heatOn()}
}
async function busy(work){
  for(const id of ['save','done'])$(id).disabled=true
  try{await work()}catch(e){status(e.message)}finally{for(const id of ['save','done'])$(id).disabled=!model}
}
$('save').onclick=()=>busy(async()=>{
  status(t('Зберігаю модель…'));const url=URL.createObjectURL(new Blob([await pack()],{type:'model/gltf-binary'})),a=document.createElement('a')
  a.href=url;a.download=(title.replace(/[^\p{L}\p{N}_-]+/gu,'_')||'model')+'.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);changed=false
  status(t('Збережено. Файл відкриється і тут, і в Blender.'))
})
const tell=data=>parent.postMessage(data,location.origin)
$('done').onclick=()=>busy(async()=>{
  status(t('Зберігаю модель…'));reset(bones);const buffer=await pack();changed=false;tell({type:'bones-done',buffer,name:title})
})
$('close').onclick=()=>{if(!changed||confirm(t('Є незбережені зміни. Закрити редактор?')))tell({type:'bones-close'})}
addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin||e.data?.type!=='bones-open')return
  if(e.data.view)$('done').textContent=t('Показати в майстерні')
  show(e.data.name,e.data.parts,e.data.files)
})
$('open').onclick=()=>$('file').click()
$('file').onchange=e=>{const f=[...e.target.files];e.target.value='';if(f.length)openFiles(f)}
addEventListener('dragover',e=>{e.preventDefault();stage.classList.add('drop')})
addEventListener('dragleave',e=>{if(!e.relatedTarget)stage.classList.remove('drop')})
addEventListener('drop',e=>{e.preventDefault();stage.classList.remove('drop');if(e.dataTransfer.files.length)openFiles(e.dataTransfer.files)})

new ResizeObserver(()=>{
  const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
  const k=Math.min(devicePixelRatio,2);$('names').width=w*k;$('names').height=h*k;paper.setTransform(k,0,0,k,0,0)
}).observe(stage)
const timer=new THREE.Timer()
renderer.setAnimationLoop(time=>{
  timer.update(time);orbit.autoRotate=$('spin').checked&&mode==='look';orbit.update()
  if(playing)mixer.update(timer.getDelta())
  if(model)model.updateMatrixWorld()
  follow();moveBones();moveNames()
  renderer.clear();renderer.render(scene,camera);renderer.clearDepth();renderer.render(above,camera)
})
setMode('look');tell({type:'bones-ready'})
