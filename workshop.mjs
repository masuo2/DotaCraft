// 3D-майстерня: фігури та власні моделі на деталі героя, переміщення, приховування оригіналу.
import * as THREE from 'three'
import {TransformControls} from './vendor/three/controls/TransformControls.js'
import {limbs,transfer} from './skin.mjs'
import {fitHuman,isHuman,heroBones,moveVertex,straighten} from './fit.mjs'
import {findChains} from './sway.mjs'
import {t,fromServer} from './i18n.mjs'

const $=id=>document.getElementById(id)
const shapes={
  box:()=>new THREE.BoxGeometry(1,1,1),sphere:()=>new THREE.SphereGeometry(.5,32,20),cylinder:()=>new THREE.CylinderGeometry(.5,.5,1,32),
  cone:()=>new THREE.ConeGeometry(.5,1,32),torus:()=>new THREE.TorusGeometry(.38,.12,16,40)
}
const shapeName=type=>({box:t('Куб'),sphere:t('Куля'),cylinder:t('Циліндр'),cone:t('Конус'),torus:t('Кільце')})[type]
const encode=a=>{
  const b=new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
  let s=''
  for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000))
  return btoa(s)
}
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer
// Текстура для гри: до 1024 пікселів, помножена на колір. Прозорість лишається тільки в матеріалах, які її мають.
const side=n=>Math.max(4,Math.min(1024,2**Math.round(Math.log2(n))))
const png=c=>c.toDataURL('image/png').split(',')[1]
function sheet(width,height){
  const c=document.createElement('canvas')
  c.width=width;c.height=height
  return [c,c.getContext('2d',{willReadFrequently:true})]
}
function paint(image,color,cut){
  const [c,x]=image?sheet(side(image.width),side(image.height)):sheet(16,16)
  if(cut){
    // Множення шарами підмішувало б до напівпрозорих країв колір тла.
    x.drawImage(image,0,0,c.width,c.height)
    const all=x.getImageData(0,0,c.width,c.height),d=all.data,tint=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
    for(let i=0;i<d.length;i++)if(i%4<3)d[i]*=tint[i%4]
    x.putImageData(all,0,0)
    return png(c)
  }
  x.fillStyle=color;x.fillRect(0,0,c.width,c.height)
  if(image){x.globalCompositeOperation='multiply';x.drawImage(image,0,0,c.width,c.height)}
  return png(c)
}
// Гра бере колір і прозорість із двох різних текстур. Колір країв продовжено під прозорі місця, щоб не було облямівки.
function split(image,color){
  const [c,x]=sheet(image.width,image.height),[w,h]=[c.width,c.height]
  x.drawImage(image,0,0)
  const all=x.getImageData(0,0,w,h),d=all.data,tint=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
  const alpha=Uint8Array.from({length:w*h},(_,i)=>d[i*4+3]),done=alpha.map(v=>v>127?1:0)
  for(let turn=0;turn<8;turn++){
    const ready=done.slice()
    for(let y=0;y<h;y++)for(let q=0;q<w;q++){
      const i=y*w+q
      if(ready[i])continue
      let n=0,sum=[0,0,0]
      for(const [e,r] of [[q-1,y],[q+1,y],[q,y-1],[q,y+1]])if(e>=0&&r>=0&&e<w&&r<h&&ready[r*w+e]){n++;for(let k=0;k<3;k++)sum[k]+=d[(r*w+e)*4+k]}
      if(n){for(let k=0;k<3;k++)d[i*4+k]=sum[k]/n;done[i]=1}
    }
  }
  for(let i=0;i<w*h;i++){for(let k=0;k<3;k++)d[i*4+k]=done[i]?d[i*4+k]*tint[k]:0;d[i*4+3]=255}
  x.putImageData(all,0,0)
  const result={image:png(c)}
  for(let i=0;i<w*h;i++){d[i*4]=d[i*4+1]=d[i*4+2]=alpha[i]}
  x.putImageData(all,0,0)
  return {...result,mask:png(c)}
}
// Модель людини стає в позу героя: руки, ноги й голова сходяться з його кістками.
function poseFor(root,human,hero,springs){
  root.updateMatrixWorld(true)
  const world=o=>o.getWorldPosition(new THREE.Vector3()),raw=Object.fromEntries(Object.entries(human).map(([k,o])=>[k,world(o)]))
  if(!isHuman(raw))return null
  // Ліва рука має бути з боку +X: одні програми повертають модель обличчям до -Z, інші до +Z.
  const side=raw.leftUpperArm.clone().sub(raw.rightUpperArm),spin=new THREE.Matrix4().makeRotationY(Math.atan2(side.z,side.x))
  const at=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,v.applyMatrix4(spin).toArray()]))
  at.floor=new THREE.Box3().setFromObject(root,true).min.y
  const fit=fitHuman(at,hero)
  if(!fit)return null
  const names=new Map(Object.entries(human).filter(([k])=>fit.place[k]).map(([k,o])=>[o,k]))
  const owner=o=>{for(let p=o;p;p=p.parent)if(names.has(p))return names.get(p);return 'hips'}
  // Волосся, спідниця й плащ мають власні кістки. У грі вони гойдатимуться.
  const skins=[]
  root.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.attributes.skinIndex)skins.push(o)})
  const {chains,swing}=findChains({skins,people:new Set(names.keys()),springs,room:230-hero.names.length})
  const start=[]
  let total=hero.names.length
  const sway=chains.map(({root:first,points})=>{
    start.push(total);total+=points.length
    const role=owner(first),put=b=>moveVertex(fit,world(b).applyMatrix4(spin).toArray(),[0,1,0],[[role,1]])
    return {bone:hero.names[put(first).bones[0][0]],points:points.map(b=>put(b).at)}
  })
  const place=b=>{const s=swing.get(b);return s?start[s[0]]+s[1]:-1}
  const pose=(o,flat,normal,count)=>{
    const joints=new Uint16Array(count*4),weights=new Float32Array(count*4),p=new THREE.Vector3(),q=new THREE.Vector3(),m=new THREE.Matrix4(),n3=new THREE.Matrix3()
    const {skinIndex:j,skinWeight:w}=o.geometry.attributes,skinned=o.isSkinnedMesh&&j&&w,near=skinned?o.skeleton.bones.map(owner):[owner(o)],loose=skinned?o.skeleton.bones.map(place):[-1]
    const rest=skinned&&o.skeleton.bones.map((b,i)=>new THREE.Matrix4().multiplyMatrices(b.matrixWorld,o.skeleton.boneInverses[i]).elements)
    const source=o.geometry.attributes.normal
    for(let i=0;i<count;i++){
      const list=[],sum=new Array(16).fill(0),hang=new Map(),rest4=[]
      if(skinned)for(let k=0;k<4;k++){
        const v=w.getComponent(i,k),b=j.getComponent(i,k)
        if(v>0&&near[b]){list.push([near[b],v]);if(loose[b]<0)rest4.push([near[b],v]);else hang.set(loose[b],(hang.get(loose[b])||0)+v);for(let e=0;e<16;e++)sum[e]+=v*rest[b][e]}
      }
      const all=list.reduce((s,x)=>s+x[1],0)
      if(!all){list.length=0;list.push([skinned?'hips':near[0],1])}
      else for(const x of list)x[1]/=all
      p.fromArray(flat,i*3).applyMatrix4(spin)
      if(source){
        q.fromBufferAttribute(source,i)
        n3.getNormalMatrix(all?m.fromArray(sum):o.matrixWorld);q.applyMatrix3(n3).normalize().transformDirection(spin)
      }else q.set(0,1,0)
      const made=moveVertex(fit,p.toArray(),q.toArray(),list)
      flat.set(made.at,i*3);normal.set(made.normal,i*3)
      let bones=made.bones
      if(hang.size){
        const free=rest4.reduce((s,x)=>s+x[1],0)
        bones=[...[...hang].map(([b,v])=>[b,v/all]),...free?moveVertex(fit,p.toArray(),q.toArray(),rest4.map(([n,v])=>[n,v/free])).bones.map(([b,v])=>[b,v*free/all]):[]].sort((a,b)=>b[1]-a[1]).slice(0,4)
        const sum4=bones.reduce((s,x)=>s+x[1],0)
        bones=bones.map(([b,v])=>[b,v/sum4])
      }
      bones.forEach(([b,v],k)=>{joints[i*4+k]=b;weights[i*4+k]=v})
    }
    return {joints,weights}
  }
  return Object.assign(pose,{sway,names:sway.flatMap((c,i)=>c.points.map((_,k)=>'dc_'+i+'_'+k))})
}
// Нерухома копія чужої моделі: поза й розміри вже враховані у вершинах.
function flatten(root,pose,heroNames){
  root.updateMatrixWorld(true)
  const out=[],p=new THREE.Vector3(),names=pose?[...heroNames,...pose.names]:[]
  root.traverse(o=>{
    if(!o.isMesh||!o.geometry.attributes.position)return
    let g=o.geometry.clone()
    const at=g.attributes.position,flat=new Float32Array(at.count*3)
    for(let i=0;i<at.count;i++)o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld).toArray(flat,i*3)
    const skinned=o.isSkinnedMesh||o.morphTargetInfluences?.length
    if(g.attributes.normal&&!skinned)g.attributes.normal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(o.matrixWorld))
    const count=at.count,turned=new Float32Array(count*3),posed=pose?.(o,flat,turned,count)
    g.setAttribute('position',new THREE.BufferAttribute(flat,3))
    if(posed&&g.attributes.normal)g.setAttribute('normal',new THREE.BufferAttribute(turned,3))
    else if(!g.attributes.normal||skinned)g.computeVertexNormals()
    const all=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:count-count%3},(_,i)=>i)
    if(o.matrixWorld.determinant()<0)for(let i=0;i<all.length;i+=3)[all[i+1],all[i+2]]=[all[i+2],all[i+1]]
    // Власні ваги моделі стануть у пригоді, якщо її кістки названо так само, як у героя.
    let own=posed
    if(!pose&&o.isSkinnedMesh){
      const {skinIndex:j,skinWeight:w}=g.attributes,joints=new Uint16Array(count*4),weights=new Float32Array(count*4)
      const place=o.skeleton.bones.map(b=>{const n=b.userData.name||b.name;if(!names.includes(n))names.push(n);return names.indexOf(n)})
      for(let i=0;i<count;i++){
        const sum=[0,1,2,3].reduce((s,k)=>s+w.getComponent(i,k),0)||1
        for(let k=0;k<4;k++){weights[i*4+k]=w.getComponent(i,k)/sum;if(weights[i*4+k])joints[i*4+k]=place[j.getComponent(i,k)]}
      }
      own={joints,weights}
    }
    const groups=Array.isArray(o.material)&&g.groups.length?g.groups:[{start:0,count:all.length,materialIndex:0}]
    for(const part of groups){
      const m=[o.material].flat()[part.materialIndex]||{},map=m.map,uv=new Float32Array(count*2),source=g.attributes[map?.channel?'uv'+map.channel:'uv'],q=new THREE.Vector2()
      if(map)map.updateMatrix()
      if(source)for(let i=0;i<count;i++){q.fromBufferAttribute(source,i);if(map)q.applyMatrix3(map.matrix);q.toArray(uv,i*2)}
      const cut=!!map&&(m.alphaTest>0||m.transparent),two=m.side===THREE.DoubleSide
      const index=all.slice(part.start,part.start+part.count),normal=new Float32Array(count*3)
      for(let i=0;i<count;i++)p.fromBufferAttribute(g.attributes.normal,i).normalize().toArray(normal,i*3)
      if(!index.length)continue
      // VRM тримає всі вершини одним списком на десятки частин, тому кожна частина бере лише свої.
      const place=new Map(),short=index.map(i=>{if(!place.has(i))place.set(i,place.size);return place.get(i)}),used=[...place.keys()]
      const take=(a,n)=>{const b=new a.constructor(used.length*n);used.forEach((from,to)=>{for(let k=0;k<n;k++)b[to*n+k]=a[from*n+k]});return encode(b)}
      out.push({position:take(flat,3),normal:take(normal,3),uv:take(uv,2),index:encode(short),image:paint(map?.image,m.color?'#'+m.color.getHexString():'#ffffff',cut),...cut&&{cut},...two&&{two},...own&&{joints:take(own.joints,4),weights:take(own.weights,4)}})
    }
    g.dispose()
  })
  if(!out.length)throw Error(t('У файлі немає 3D-моделі.'))
  return {data:out,names,...pose?.sway.length&&{sway:pose.sway}}
}
// Чи всі кістки, які справді ведуть модель, є в цього героя.
function fits(names,data,hero){
  return names.length>0&&data.every(m=>{
    if(!m.joints)return false
    const joints=new Uint16Array(bytes(m.joints)),weights=new Float32Array(bytes(m.weights))
    return joints.every((j,i)=>!weights[i]||hero.includes(names[j])||/^dc_\d+_\d+$/.test(names[j]))
  })
}

export function createWorkshop({scene,camera,canvas,controls,pause,still,move,load,saved,store,status}){
  const gizmo=new TransformControls(camera,canvas),handle=gizmo.getHelper()
  gizmo.setSize(.85);gizmo.setSpace('local')
  scene.add(handle)
  const outline=new THREE.BoxHelper(new THREE.Object3D(),'#71edc3');outline.visible=false;scene.add(outline)
  const templates=new Map()
  let hero=null,rigs=new Map(),rig=null,chosen=null,busy=false

  async function geometry(item){
    if(item.type!=='model'){
      if(!templates.has(item.type))templates.set(item.type,[{geometry:shapes[item.type](),map:null}])
      return templates.get(item.type)
    }
    if(!templates.has(item.data))templates.set(item.data,await Promise.all(item.data.map(async m=>{
      const g=new THREE.BufferGeometry()
      for(const [name,key,n] of [['position','position',3],['normal','normal',3],['uv','uv',2]])g.setAttribute(name,new THREE.BufferAttribute(new Float32Array(bytes(m[key])),n))
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(m.index)),1))
      const image=new Image();image.src='data:image/png;base64,'+m.image;await image.decode()
      const map=new THREE.Texture(image);map.flipY=false;map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.needsUpdate=true
      return {geometry:g,map,cut:m.cut,two:m.two,own:m.joints&&{joints:new Uint16Array(bytes(m.joints)),weights:new Float32Array(bytes(m.weights))}}
    })))
    return templates.get(item.data)
  }
  function look(o){
    const {color,shine,glow}=o.userData.item
    o.traverse(m=>{
      if(!m.isMesh)return
      m.material.color.set(color);m.material.roughness=1-shine*.8
      m.material.emissive.set(glow?color:'#000');m.material.emissiveMap=glow?m.material.map:null;m.material.emissiveIntensity=glow
      m.material.needsUpdate=true
    })
  }
  async function make(item){
    const o=new THREE.Group()
    o.userData.item=item
    for(const {geometry:g,map,cut,two,own} of await geometry(item)){
      const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map,metalness:.1,alphaTest:cut?.5:0,side:two?THREE.DoubleSide:THREE.FrontSide}))
      if(own&&item.names)mesh.userData.own={...own,names:item.names}
      o.add(mesh)
    }
    new THREE.Matrix4().fromArray(item.matrix).decompose(o.position,o.quaternion,o.scale)
    look(o)
    return o
  }
  function drop(o){o.removeFromParent();o.traverse(m=>m.material?.dispose())}
  // Стан деталі: простий список, який однаково підходить для скасування, збереження й експорту.
  const state=r=>({hide:r.hide,...r.whole&&{bend:r.bend,keep:r.keep,up:r.up,sway:r.sway},objects:r.anchor.children.map(o=>{o.updateMatrix();return {...o.userData.item,matrix:o.matrix.toArray()}})})
  async function restore(r,s){
    const made=await Promise.all(s.objects.map(make))
    ;[...r.anchor.children].forEach(drop)
    if(made.length)r.anchor.add(...made)
    r.hide=s.hide;if(r.whole){r.bend=s.bend!==false;r.keep=!!s.keep;r.up=s.up||0;r.sway=s.sway!==false}
    if(r===rig)preview()
  }
  function remember(){
    rig.past.push(rig.now);if(rig.past.length>60)rig.past.shift()
    rig.now=state(rig);rig.future=[];rig.dirty=true
    preview();panel()
  }
  async function step(from,to){
    if(!rig||busy||!rig[from].length)return
    busy=true
    const r=rig,place=chosen?r.anchor.children.indexOf(chosen):-1
    try{
      r[to].push(r.now);r.now=r[from].pop();r.dirty=true
      choose(null);await restore(r,r.now)
      if(r===rig)choose(r.anchor.children[place]||null)
    }finally{busy=false;panel()}
  }
  function choose(o){
    chosen=o||null
    if(chosen&&rig.whole)still()
    if(chosen){gizmo.attach(chosen);outline.setFromObject(chosen)}else gizmo.detach()
    outline.visible=!!chosen
    panel()
  }
  // Кістка, яка веде більшість вершин деталі. До неї кріпиться все нове.
  function mainBone(mesh){
    const sum=new Map(),{skinIndex:j,skinWeight:w}=mesh.geometry.attributes
    for(let i=0;i<j.count;i++)for(let k=0;k<4;k++)sum.set(j.getComponent(i,k),(sum.get(j.getComponent(i,k))||0)+w.getComponent(i,k))
    return [...sum].sort((a,b)=>b[1]-a[1])[0][0]
  }
  function prepare(file,root){
    const meshes=[]
    root.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)})
    if(!meshes.length)return
    const main=meshes.reduce((a,b)=>b.geometry.attributes.position.count>a.geometry.attributes.position.count?b:a),i=mainBone(main)
    const bone=main.skeleton.bones[i],anchor=new THREE.Group(),box=new THREE.Box3()
    // Простір групи збігається з простором вершин деталі, тож у VPK потрапляє саме те, що видно.
    anchor.matrixAutoUpdate=false;anchor.matrix.copy(main.skeleton.boneInverses[i]);bone.add(anchor)
    for(const m of meshes){m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox)}
    rigs.set(file,{file,bone:main.userData.bones[i],anchor,meshes,box,hide:false,past:[],future:[],now:{hide:false,objects:[]},dirty:false})
  }
  async function open(next,file0,body,parts,weapons=[]){
    close()
    hero=next
    prepareHero(file0,body,parts.map(p=>p.root),parts.filter(p=>weapons.includes(p.file)).map(p=>p.root))
    for(const {file,root} of parts)prepare(file,root)
    const mine=rigs
    for(const [file,r] of rigs)if(saved()[file]){
      const s=saved()[file]
      await restore(r,s)
      if(mine!==rigs)return
      r.now=state(r)
    }
    $('modelPart').replaceChildren(...[...rigs.keys()].filter(f=>!rigs.get(f).whole).map(f=>new Option((saved()[f]?'✓ ':'')+f.split('/').pop().replace('.vmdl_c',''),f)))
    pick([...rigs.keys()].find(f=>saved()[f])||[...rigs.keys()][0])
  }
  // Зброя йде першою: її заміна найпростіша.
  function firstItem(){
    const files=[...rigs.keys()].filter(f=>!rigs.get(f).whole)
    return files.find(f=>saved()[f])||files.find(f=>/weapon|sword|blade|axe_w|staff|bow|gun/.test(f))||files[0]
  }
  function close(){
    choose(null)
    moving=false;preview()
    for(const r of rigs.values())[...r.anchor.children].forEach(drop)
    for(const [key,list] of templates)if(Array.isArray(key)){list.forEach(x=>{x.geometry.dispose();x.map.dispose()});templates.delete(key)}
    rigs=new Map();rig=null;hero=null;panel()
  }
  function pick(file){
    choose(null);rig=rigs.get(file)||null
    if(rig?.whole)still()
    else if(rig)$('modelPart').value=file
    preview();panel()
  }
  const suits=item=>!!rig.whole&&fits(item.names,item.data,rig.names)
  async function add(item,fit,at){
    if(!rig)return
    const matched=!!item.names&&suits(item)
    if(!matched&&item.names)item={...item,names:undefined,sway:undefined,data:item.data.map(({joints,weights,...m})=>m)}
    const r=rig,size=r.box.getSize(new THREE.Vector3()),middle=r.box.getCenter(new THREE.Vector3()),max=Math.max(size.x,size.y,size.z)||1
    const o=await make({color:'#ffffff',shine:.3,glow:0,matrix:new THREE.Matrix4().toArray(),...item})
    if(r!==rig){drop(o);return}
    if(at)at.decompose(o.position,o.quaternion,o.scale)
    else if(matched){
      // Модель уже зроблено під скелет цього героя, тому вона стоїть на своєму місці.
      r.bend=r.keep=true
    }else if(fit&&r.whole){
      // Нове тіло стає на місце героя: той самий зріст, ноги на підлозі.
      const own=new THREE.Box3().setFromObject(o),s=own.getSize(new THREE.Vector3()),k=size.y/(s.y||1),c=own.getCenter(new THREE.Vector3())
      o.scale.setScalar(k);o.position.set(middle.x-c.x*k,r.box.min.y-own.min.y*k,middle.z-c.z*k)
    }else if(fit){
      const own=new THREE.Box3().setFromObject(o),s=own.getSize(new THREE.Vector3()),k=max/(Math.max(s.x,s.y,s.z)||1)
      o.scale.setScalar(k);o.position.copy(middle).sub(own.getCenter(new THREE.Vector3()).multiplyScalar(k))
    }else{o.position.copy(middle);o.scale.setScalar(max*.25)}
    r.anchor.add(o);pause();choose(o);remember()
  }
  // Після редактора кісток модель стає на місце своєї попередньої версії.
  const replace=async files=>{if(rig&&!rig.whole)pick([...rigs.values()].find(r=>r.whole).file);await own(files,true)}
  const own=async(files,swap)=>{
    if(!rig)return
    status(t('Завантажую модель…'))
    try{
      const {root,name,human,springs,done}=await load(files),r=rig
      let data,names,sway,pose
      try{
        if(r.whole&&human)pose=poseFor(root,human,{names:r.names,parents:r.parents,positions:r.positions,floor:0},springs)
        ;({data,names,sway}=flatten(root,pose,r.names))
      }finally{done()}
      if(r!==rig)return
      const short=name.replace(/\.\w+$/,'').slice(0,60),item={type:'model',name:short,data,...names.length&&{names},...sway&&{sway}}
      const old=swap?r.anchor.children.filter(o=>o.userData.item.type==='model'&&o.userData.item.name===short):[]
      if(old.length){choose(null);old.forEach(drop)}
      // Горбатий герой згорбив би й нову модель, тому спину одразу вирівняно.
      else if(pose&&!r.anchor.children.length)r.up=r.lean
      await add(item,true,old.length&&!pose&&!suits(item)?old[0].matrix.clone():null)
      status(pose||suits({names,data})?t('Модель сама стала на кістки. Глянь, як рухається («Перевірити в русі»), і тисни «Додати до мода».'):r.whole&&human?t('Модель додано, але цей герой не схожий на людину, тож сама вона на кістки не стане. Постав її вручну.'):t('Модель додано. Постав як треба й натисни «Додати до мода».'))
    }catch(e){status(e.message)}
  }
  function remove(){if(chosen){const o=chosen;choose(null);drop(o);remember()}}
  async function copy(){
    if(!chosen)return
    const r=rig;chosen.updateMatrix()
    const o=await make({...chosen.userData.item,matrix:chosen.matrix.toArray()})
    if(r!==rig)return
    o.position.x+=(r.box.max.x-r.box.min.x)*.15||.1
    r.anchor.add(o);choose(o);remember()
  }
  // Вершини сітки там, де їх поставили: у просторі моделі героя.
  function placed(o,m){
    const a=m.geometry.attributes,n=a.position.count,source=m.geometry.index.array,p=new THREE.Vector3()
    const out={own:m.userData.own,from:o,position:new Float32Array(n*3),normal:new Float32Array(n*3),index:Uint32Array.from(source)}
    const normal=new THREE.Matrix3().getNormalMatrix(o.matrix)
    for(let i=0;i<n;i++){
      p.fromBufferAttribute(a.position,i).applyMatrix4(o.matrix).toArray(out.position,i*3)
      p.fromBufferAttribute(a.normal,i).applyMatrix3(normal).normalize().toArray(out.normal,i*3)
    }
    if(o.matrix.determinant()<0)for(let i=0;i<source.length;i+=3)[out.index[i+1],out.index[i+2]]=[source[i+2],source[i+1]]
    return out
  }
  // Сітки з однаковим виглядом об'єднуються в один матеріал.
  function bake(r){
    const groups=new Map()
    let triangles=0
    for(const o of r.anchor.children){
      const {color,shine,glow}=o.userData.item
      o.updateMatrix()
      for(const m of o.children){
        const cut=m.material.alphaTest>0,two=m.material.side===THREE.DoubleSide
        const style=cut?split(m.material.map.image,color):{image:paint(m.material.map?.image,color)},key=[style.image,style.mask,shine,glow,two].join(),part=placed(o,m),uv=m.geometry.attributes.uv
        // Вбудовані фігури three.js рахують V знизу, а glTF і гра — згори.
        part.uv=Float32Array.from({length:uv.count*2},(_,i)=>i%2?m.material.map?uv.getY(i>>1):1-uv.getY(i>>1):uv.getX(i>>1))
        if(!groups.has(key))groups.set(key,{...style,shine,glow,...two&&{two},parts:[]})
        groups.get(key).parts.push(part)
        triangles+=part.index.length/3
      }
    }
    if(triangles>100000)throw Error(t('Завелика 3D-модель: понад 100 000 трикутників.'))
    // Ланцюжки гойдання всіх фігур ідуть одним списком після кісток героя.
    const hang=r.whole&&r.sway&&r.bend&&!hero.creature?{start:new Map(),chains:[]}:null
    if(hang){
      let total=0
      for(const o of r.anchor.children)if(o.userData.item.sway){
        const own=o.userData.item.sway
        if(r.names.length+total+own.reduce((n,c)=>n+c.points.length,0)>240)continue
        hang.start.set(o,r.names.length+total)
        for(const c of own){total+=c.points.length;hang.chains.push({bone:c.bone,points:c.points.map(p=>new THREE.Vector3(...p).applyMatrix4(o.matrix).toArray())})}
      }
    }
    if(r.whole)follow(r,[...groups.values()].flatMap(g=>g.parts),hang)
    const join=(Type,parts,name)=>{
      const all=new Type(parts.reduce((n,p)=>n+p[name].length,0))
      let at=0
      for(const p of parts){all.set(p[name],at);at+=p[name].length}
      return encode(all)
    }
    return {...hang?.chains.length&&{sway:hang.chains},meshes:[...groups.values()].map(({parts,...style})=>{
      let start=0
      for(const p of parts){for(let i=0;i<p.index.length;i++)p.index[i]+=start;start+=p.position.length/3}
      const mesh={...style,position:join(Float32Array,parts,'position'),normal:join(Float32Array,parts,'normal'),uv:join(Float32Array,parts,'uv'),index:join(Uint32Array,parts,'index')}
      if(r.whole)Object.assign(mesh,{joints:join(Uint16Array,parts,'joints'),weights:join(Float32Array,parts,'weights')})
      return mesh
    })}
  }
  // Кістки для нового тіла. Усі сітки рахуються разом: рука може складатися з кількох матеріалів.
  function follow(r,all,hang){
    for(const p of all)if(r.bend&&p.own){
      const chains=p.from.userData.item.sway?.flatMap(c=>c.points.map(()=>r.names.indexOf(c.bone)))||[],start=hang?.start.get(p.from)
      let k=0
      const place=p.own.names.map(n=>{
        const i=r.names.indexOf(n)
        if(i>=0||!n.startsWith('dc_'))return Math.max(0,i)
        const own=k++
        return start===undefined?Math.max(0,chains[own]):start+own
      })
      p.joints=p.own.joints.map(j=>place[j]);p.weights=p.own.weights
    }
    const parts=all.filter(p=>!r.bend||!p.own)
    if(parts.length)attach(r,parts)
    const fix=r.bend&&r.up?straighten(r,r.up):null
    if(!fix)return
    const base=hang?hang.chains.flatMap(c=>c.points.map(()=>Math.max(0,r.names.indexOf(c.bone)))):[],real=j=>j<r.names.length?j:base[j-r.names.length]
    for(const p of all)for(let i=0;i<p.position.length/3;i++){
      const cut=a=>[...a.subarray(i*3,i*3+3)],made=fix(cut(p.position),cut(p.normal),[0,1,2,3].map(k=>real(p.joints[i*4+k])),p.weights.subarray(i*4,i*4+4))
      p.position.set(made.at,i*3);p.normal.set(made.normal,i*3)
    }
    for(const c of hang?.chains||[])c.points=c.points.map(q=>fix(q,[0,1,0],[Math.max(0,r.names.indexOf(c.bone))],[1]).at)
  }
  function attach(r,parts){
    const size=parts.reduce((n,p)=>n+p.position.length,0),position=new Float32Array(size),index=[]
    let at=0
    for(const p of parts){position.set(p.position,at);for(const i of p.index)index.push(i+at/3);at+=p.position.length}
    let all
    if(r.bend)all=transfer(r,position,index)
    else{
      all={joints:new Uint16Array(size/3*4),weights:new Float32Array(size/3*4)}
      for(let i=0;i<all.joints.length;i+=4){all.joints[i]=r.root;all.weights[i]=1}
    }
    at=0
    for(const p of parts){
      const n=p.position.length/3*4
      p.joints=all.joints.slice(at,at+n);p.weights=all.weights.slice(at,at+n);at+=n
    }
  }
  function prepareHero(file,body,items,weapons){
    const meshes=[],all=[],armed=[],box=new THREE.Box3(),names=[],inverses=[],bones=[],cloud={position:[],joints:[],weights:[]}
    body.traverse(o=>{
      if(!o.isSkinnedMesh)return
      all.push(o)
      for(let p=o;p;p=p.parent){
        if(weapons.includes(p))armed.push(o)
        if(items.includes(p))return
      }
      meshes.push(o)
    })
    if(!meshes.length||!items.length&&!hero.creature)return
    for(const m of meshes){
      const place=m.skeleton.bones.map((b,i)=>{
        const name=b.userData.name||b.name
        if(!names.includes(name)){names.push(name);bones.push(b);inverses.push(m.skeleton.boneInverses[i])}
        return names.indexOf(name)
      })
      const {position:p,skinIndex:j,skinWeight:x}=m.geometry.attributes
      for(let i=0;i<p.count;i++){
        cloud.position.push(p.getX(i),p.getY(i),p.getZ(i))
        for(let k=0;k<4;k++){cloud.joints.push(place[j.getComponent(i,k)]);cloud.weights.push(x.getComponent(i,k))}
      }
      m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox)
    }
    const anchor=new THREE.Group()
    body.add(anchor)
    // Наскільки герой нахилений у спокої: зараз на ньому перший кадр idle.
    body.updateMatrixWorld(true)
    const human=heroBones({names,parents:bones.map(b=>{let p=b.parent;while(p&&!bones.includes(p))p=p.parent;return bones.indexOf(p)})})
    let lean=0
    if(human){
      const [low,high]=[human.hips,human.neck].map(i=>bones[i].getWorldPosition(new THREE.Vector3())),d=high.sub(low)
      lean=Math.max(0,Math.min(40,Math.round(THREE.MathUtils.radToDeg(Math.atan2(d.z,d.y)))-5))
    }
    const parents=bones.map(b=>{let p=b.parent;while(p&&!bones.includes(p))p=p.parent;return bones.indexOf(p)})
    rigs.set(file,{file,whole:true,bend:true,keep:false,up:0,sway:true,lean,human:!!human,armed,names,parents,positions:inverses.map(m=>new THREE.Vector3().setFromMatrixPosition(m.clone().invert()).toArray()),limb:limbs(names,parents),root:Math.max(0,bones.findIndex(b=>!bones.includes(b.parent))),skeleton:new THREE.Skeleton(bones,inverses),cloud,anchor,body,meshes:all,box,hide:false,past:[],future:[],now:{hide:false,bend:true,keep:false,up:0,sway:true,objects:[]},dirty:false})
  }
  // У русі показується нова сітка на кістках героя, а під час правки — самі фігури.
  let shown=null,moving=false
  function motion(on){moving=on;preview();panel()}
  function preview(){
    if(shown){shown.traverse(o=>{if(o.isMesh)o.geometry.dispose()});shown.removeFromParent();shown=null}
    if(moving&&rig?.whole&&rig.anchor.children.length){
      shown=new THREE.Group()
      const list=[]
      for(const o of rig.anchor.children){
        o.updateMatrix()
        for(const m of o.children){
          list.push([placed(o,m),m])
        }
      }
      follow(rig,list.map(([part])=>part))
      for(const [part,m] of list){
        const {joints,weights}=part,g=new THREE.BufferGeometry()
        for(const [name,data,n] of [['position',part.position,3],['normal',part.normal,3],['skinIndex',joints,4],['skinWeight',weights,4]])g.setAttribute(name,new THREE.BufferAttribute(data,n))
        g.setAttribute('uv',m.geometry.attributes.uv);g.setIndex(new THREE.BufferAttribute(part.index,1))
        const mesh=new THREE.SkinnedMesh(g,m.material)
        mesh.frustumCulled=false;mesh.bind(rig.skeleton,new THREE.Matrix4());shown.add(mesh)
      }
      rig.body.add(shown)
    }
    view()
  }
  // Поки ставиш нове тіло, справжній герой видний напівпрозорим, щоб було за чим рівнятися.
  function view(){
    const whole=!!rig?.whole,full=rig?.anchor.children.length>0
    for(const r of rigs.values()){
      r.anchor.visible=!!r.whole===whole&&!shown
      if(!r.whole===!whole)for(const m of r.meshes){
        const kept=whole&&r.keep&&r.armed.includes(m)
        m.visible=kept||!r.hide&&!shown
        for(const x of [m.material].flat()){
          x.userData.plain??={transparent:x.transparent,opacity:x.opacity,alphaTest:x.alphaTest,depthWrite:x.depthWrite}
          Object.assign(x,x.userData.plain)
          if(whole&&full&&!kept)Object.assign(x,{transparent:true,opacity:.22,alphaTest:x.alphaTest*.22,depthWrite:false})
          x.needsUpdate=true
        }
      }
    }
    if(!whole)for(const r of rigs.values())if(r.whole)for(const m of r.meshes)if(![...rigs.values()].some(q=>!q.whole&&q.meshes.includes(m)))m.visible=true
  }
  async function save(){
    if(!rig||busy)return
    busy=true;panel()
    const r=rig
    try{
      const s=state(r)
      if(r.whole&&!s.objects.length)throw Error(t('Спершу додай свою модель або фігуру.'))
      if(!s.hide&&!s.objects.length)throw Error(t('Додай фігуру чи модель або сховай оригінал.'))
      await store({...saved(),[r.file]:{hero:hero.key,name:hero.name,...s,build:r.whole?{file:r.file,hero:hero.key,names:r.names,...hero.creature&&{creature:true},...r.keep&&{keep:true},...bake(r)}:{file:r.file,bone:r.bone,hide:s.hide,...bake(r)}}})
      r.dirty=false;mark(r)
      status(hero.creature?t('Істоту замінено. Коли все готово, тисни «Зібрати VPK».'):r.whole?t('Героя замінено. Коли все готово, тисни «Зібрати VPK».'):t('Деталь додано до мода. Коли все готово, тисни «Зібрати VPK».'))
    }catch(e){status(e.name==='QuotaExceededError'?t('Не вистачає місця у браузері.'):e.message)}
    finally{busy=false;panel()}
  }
  async function forget(){
    if(!rig||busy||!confirm(t('Прибрати зміни цієї деталі з мода?')))return
    const r=rig,next={...saved()}
    delete next[r.file]
    try{
      await store(next);choose(null)
      await restore(r,{hide:false,bend:true,objects:[]})
      r.now=state(r);r.past=[];r.future=[];r.dirty=false;mark(r)
      status(t('Повернуто оригінал.'))
    }catch(e){status(e.message)}
    panel()
  }
  const mark=r=>{for(const o of $('modelPart').options)if(o.value===r.file)o.textContent=(saved()[r.file]?'✓ ':'')+o.textContent.replace('✓ ','')}

  const fields=['X','Y','Z']
  function numbers(){
    const o=chosen
    fields.forEach((k,i)=>{
      const axis=k.toLowerCase()
      $('move'+k).value=o?+(o.position[axis]*100).toFixed(1):''
      $('turn'+k).value=o?+THREE.MathUtils.radToDeg(o.rotation[axis]).toFixed(1):''
      $('size'+k).value=o?+(o.scale[axis]*100).toFixed(1):''
    })
  }
  function panel(){
    $('workTools').hidden=$('workPanel').hidden=!rig
    if(!rig)return
    const whole=!!rig.whole,playing=whole&&moving
    $('workMode').hidden=!!hero?.creature
    $('modeHero').disabled=![...rigs.values()].some(r=>r.whole);$('modeItem').disabled=!firstItem()
    $('modeHero').classList.toggle('active',whole);$('modeItem').classList.toggle('active',!whole)
    $('itemBox').hidden=whole;$('heroBox').hidden=!whole
    $('hideText').textContent=whole&&!hero.creature?t('Сховати справжнього героя'):t('Сховати оригінальну модель')
    $('modelBend').checked=!!rig.bend;$('modelKeep').checked=!!rig.keep;$('modelKeep').disabled=whole&&!rig.armed.length
    const loose=whole&&!hero.creature&&rig.anchor.children.some(o=>o.userData.item.sway)
    $('swayBox').hidden=!loose;$('modelSway').checked=!!rig.sway;$('modelSway').disabled=!rig.bend
    $('modelUp').value=rig.up||0;$('upText').textContent=(rig.up||0)+'°';$('upBox').hidden=!whole||!rig.human;$('modelUp').disabled=!rig.bend
    $('openLibrary').hidden=!!hero?.creature||!rig.human;$('heroHelp').hidden=$('keepBox').hidden=$('bendBox').hidden=hero?.key==='world'
    $('addAnime').hidden=!['huskar','invoker'].includes(hero?.key)
    $('workTry').textContent=playing?t('■ Назад до правки'):t('▶ Перевірити в русі')
    const eye=(shown,label,act)=>{
      const b=document.createElement('button')
      b.className='eye';b.textContent=shown?'◉':'○';b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(shown));b.onclick=act
      return b
    }
    const row=(name,active,act,button)=>{
      const d=document.createElement('div'),b=document.createElement('button')
      d.className='layerRow';b.textContent=name;b.classList.toggle('active',active);b.onclick=act;d.append(b,button)
      return d
    }
    const first=row(whole&&!hero.creature?t('Справжній герой'):t('Оригінальна деталь'),false,()=>choose(null),eye(!rig.hide,rig.hide?t('Показати оригінал'):t('Сховати оригінал'),toggle))
    first.classList.toggle('off',rig.hide)
    $('workList').replaceChildren(first,...rig.anchor.children.map(o=>{
      const drop=document.createElement('button')
      drop.className='eye';drop.textContent='✕';drop.title=t('Видалити');drop.setAttribute('aria-label',t('Видалити'));drop.onclick=()=>{choose(o);remove()}
      return row(o.userData.item.name||shapeName(o.userData.item.type),o===chosen,()=>choose(o),drop)
    }))
    $('hideOriginal').checked=rig.hide
    $('workProps').hidden=!chosen
    for(const [id,mode] of [['modeMove','translate'],['modeTurn','rotate'],['modeSize','scale']])$(id).classList.toggle('active',gizmo.mode===mode)
    $('workUndo').disabled=busy||!rig.past.length;$('workRedo').disabled=busy||!rig.future.length
    $('workSave').disabled=busy;$('workSave').textContent=saved()[rig.file]?t('Оновити в моді'):t('Додати до мода')
    $('workForget').hidden=!saved()[rig.file];$('workForget').disabled=busy
    if(chosen){
      const {color,shine,glow}=chosen.userData.item
      $('workColor').value=color;$('workShine').value=shine*100;$('workGlow').value=glow*100
      numbers()
    }
  }
  function toggle(){rig.hide=!rig.hide;remember()}
  const mode=m=>{gizmo.setMode(m);panel()}

  // Обертання камери не має сперечатися зі стрілками.
  gizmo.addEventListener('dragging-changed',e=>{controls.enabled=!e.value})
  gizmo.addEventListener('mouseDown',pause)
  gizmo.addEventListener('objectChange',numbers)
  gizmo.addEventListener('mouseUp',()=>{if(chosen)remember()})
  let down=null
  canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY,!!gizmo.axis]})
  canvas.addEventListener('pointerup',e=>{
    if(!rig||!down||down[2]||e.button||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return
    const b=canvas.getBoundingClientRect(),ray=new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2),camera)
    choose(ray.intersectObjects(rig.anchor.children,true)[0]?.object.parent)
  })
  document.addEventListener('keydown',e=>{
    if($('modelStudio').hidden||!rig||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)&&e.target.type!=='checkbox'&&e.target.type!=='range'||document.querySelector('dialog[open]'))return
    const act=e.ctrlKey||e.metaKey?{KeyZ:()=>e.shiftKey?step('future','past'):step('past','future'),KeyY:()=>step('future','past'),KeyD:copy}[e.code]:
      e.altKey?null:{KeyW:()=>mode('translate'),KeyE:()=>mode('rotate'),KeyR:()=>mode('scale'),Delete:remove,Escape:()=>choose(null)}[e.code]
    if(act){e.preventDefault();act()}
  })
  for(const b of document.querySelectorAll('#workTools [data-shape]'))b.onclick=()=>add({type:b.dataset.shape,color:'#71edc3'})
  $('modeMove').onclick=()=>mode('translate');$('modeTurn').onclick=()=>mode('rotate');$('modeSize').onclick=()=>mode('scale')
  $('workUndo').onclick=()=>step('past','future');$('workRedo').onclick=()=>step('future','past')
  $('workCopy').onclick=copy;$('workSave').onclick=save;$('workForget').onclick=forget
  $('hideOriginal').onchange=toggle
  $('modeHero').onclick=()=>pick([...rigs.values()].find(r=>r.whole).file)
  $('modeItem').onclick=()=>{if(rig.whole)pick(firstItem())}
  $('modelBend').onchange=e=>{rig.bend=e.target.checked;remember()}
  $('modelKeep').onchange=e=>{rig.keep=e.target.checked;remember()}
  $('modelSway').onchange=e=>{rig.sway=e.target.checked;remember()}
  $('modelUp').oninput=e=>{$('upText').textContent=e.target.value+'°'}
  $('modelUp').onchange=e=>{rig.up=Number(e.target.value);remember()}
  // Готові скіни: спочатку список, а сам файл качається після натискання.
  let skins=[],busySkin=false
  function shelf(){
    $('libraryGrid').replaceChildren(...skins.map(s=>{
      const card=document.createElement('article'),image=new Image(),name=document.createElement('b'),info=document.createElement('small'),link=document.createElement('a'),take=document.createElement('button')
      image.src='/examples/skins/'+s.id+'.webp';image.alt='';name.textContent=s.name
      link.textContent=s.author;link.href=s.page;link.target='_blank';link.rel='noopener'
      info.append(link,' · '+s.license);take.dataset.skin=s.id;take.disabled=busySkin
      take.textContent=s.ready?t('Поставити'):t('Скачати · {n} МБ',{n:s.megabytes})
      take.onclick=()=>wearSkin(s)
      card.append(image,name,info,take)
      return card
    }))
  }
  const readShelf=async()=>{const response=await fetch('/library');if(!response.ok)throw Error();skins=await response.json()}
  async function wearSkin(s){
    if(busySkin)return
    busySkin=true;shelf()
    const say=text=>$('libraryStatus').textContent=text,r=rig
    say(s.ready?t('Завантажую модель…'):t('Качаю «{name}»…',{name:s.name}))
    const watch=s.ready?0:setInterval(()=>readShelf().then(()=>{const p=skins.find(q=>q.id===s.id)?.progress;if(p)say(t('Качаю «{name}» · {n}%',{name:s.name,n:p}))}).catch(()=>{}),1500)
    try{
      const response=await fetch('/library/'+s.id,{method:'POST'})
      if(!response.ok)throw Error(fromServer(await response.text()))
      const file=new File([await response.blob()],s.file)
      clearInterval(watch);say('');$('libraryDialog').close()
      if(r===rig)await own([file])
    }catch(e){say(e.message)}
    finally{clearInterval(watch);busySkin=false;await readShelf().catch(()=>{});shelf()}
  }
  $('openLibrary').onclick=async()=>{
    try{await readShelf()}catch{status(t('Бібліотека не відповідає.'));return}
    if(!busySkin)$('libraryStatus').textContent=''
    shelf();$('libraryDialog').showModal()
  }
  $('addAnime').onclick=async()=>{
    const file='anime-'+hero.key+'.glb'
    try{
      const response=await fetch('/examples/'+file)
      if(!response.ok)throw Error(t('Не вдалося прочитати модель.'))
      await own([new File([await response.blob()],file)])
    }catch(e){status(e.message)}
  }
  $('workTry').onclick=()=>{if(moving)still();else{choose(null);move()}}
  $('modelPart').onchange=e=>pick(e.target.value)
  $('addModel').onclick=$('addHero').onclick=()=>$('addModelFile').click()
  $('addModelFile').onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)own(files)}
  for(const [id,key,k] of [['workColor','color'],['workShine','shine',100],['workGlow','glow',100]]){
    $(id).oninput=()=>{if(chosen){chosen.userData.item={...chosen.userData.item,[key]:k?Number($(id).value)/k:$(id).value};look(chosen)}}
    $(id).onchange=()=>{if(chosen)remember()}
  }
  fields.forEach(k=>{
    const axis=k.toLowerCase()
    for(const [name,set] of [['move',(o,v)=>o.position[axis]=v/100],['turn',(o,v)=>o.rotation[axis]=THREE.MathUtils.degToRad(v)],['size',(o,v)=>o.scale[axis]=v/100||.0001]])
      $(name+k).onchange=e=>{
        const v=e.target.valueAsNumber
        if(chosen&&Number.isFinite(v)&&Math.abs(v)<100000){set(chosen,v);pause();remember()}else numbers()
      }
  })
  return {
    open,close,own,replace,motion,
    active:()=>!!rig,
    dirty:()=>[...rigs.values()].some(r=>r.dirty),
    frame(){if(chosen)outline.setFromObject(chosen)},
    // Знімок без стрілок і рамки.
    clean(draw){const a=handle.visible,b=outline.visible;handle.visible=outline.visible=false;draw();handle.visible=a;outline.visible=b}
  }
}
