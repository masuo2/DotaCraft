// 3D-майстерня: фігури та власні моделі на деталі героя, переміщення, приховування оригіналу.
import * as THREE from 'three'
import {TransformControls} from './vendor/three/controls/TransformControls.js'
import {t} from './i18n.mjs'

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
// Текстура для гри: до 1024 пікселів, помножена на колір, без прозорості.
function paint(image,color){
  const side=n=>Math.max(4,Math.min(1024,2**Math.round(Math.log2(n))))
  const c=document.createElement('canvas'),x=c.getContext('2d')
  c.width=image?side(image.width):16;c.height=image?side(image.height):16
  x.fillStyle=color;x.fillRect(0,0,c.width,c.height)
  if(image){x.globalCompositeOperation='multiply';x.drawImage(image,0,0,c.width,c.height)}
  return c.toDataURL('image/png').split(',')[1]
}
// Нерухома копія чужої моделі: поза й розміри вже враховані у вершинах.
function flatten(root){
  root.updateMatrixWorld(true)
  const out=[],p=new THREE.Vector3()
  root.traverse(o=>{
    if(!o.isMesh||!o.geometry.attributes.position)return
    let g=o.geometry.clone()
    const at=g.attributes.position,flat=new Float32Array(at.count*3)
    for(let i=0;i<at.count;i++)o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld).toArray(flat,i*3)
    const skinned=o.isSkinnedMesh||o.morphTargetInfluences?.length
    if(g.attributes.normal&&!skinned)g.attributes.normal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(o.matrixWorld))
    g.setAttribute('position',new THREE.BufferAttribute(flat,3))
    if(!g.attributes.normal||skinned)g.computeVertexNormals()
    const count=at.count,all=g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:count-count%3},(_,i)=>i)
    if(o.matrixWorld.determinant()<0)for(let i=0;i<all.length;i+=3)[all[i+1],all[i+2]]=[all[i+2],all[i+1]]
    const groups=Array.isArray(o.material)&&g.groups.length?g.groups:[{start:0,count:all.length,materialIndex:0}]
    for(const part of groups){
      const m=[o.material].flat()[part.materialIndex]||{},map=m.map,uv=new Float32Array(count*2),source=g.attributes[map?.channel?'uv'+map.channel:'uv'],q=new THREE.Vector2()
      if(map)map.updateMatrix()
      if(source)for(let i=0;i<count;i++){q.fromBufferAttribute(source,i);if(map)q.applyMatrix3(map.matrix);q.toArray(uv,i*2)}
      const index=all.slice(part.start,part.start+part.count),normal=new Float32Array(count*3)
      for(let i=0;i<count;i++)p.fromBufferAttribute(g.attributes.normal,i).normalize().toArray(normal,i*3)
      if(index.length)out.push({position:encode(flat),normal:encode(normal),uv:encode(uv),index:encode(index),image:paint(map?.image,m.color?'#'+m.color.getHexString():'#ffffff')})
    }
    g.dispose()
  })
  if(!out.length)throw Error(t('У файлі немає 3D-моделі.'))
  return out
}

export function createWorkshop({scene,camera,canvas,controls,pause,load,saved,store,status}){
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
      return {geometry:g,map}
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
    for(const {geometry:g,map} of await geometry(item))o.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({map,metalness:.1})))
    new THREE.Matrix4().fromArray(item.matrix).decompose(o.position,o.quaternion,o.scale)
    look(o)
    return o
  }
  function drop(o){o.removeFromParent();o.traverse(m=>m.material?.dispose())}
  // Стан деталі: простий список, який однаково підходить для скасування, збереження й експорту.
  const state=r=>({hide:r.hide,objects:r.anchor.children.map(o=>{o.updateMatrix();return {...o.userData.item,matrix:o.matrix.toArray()}})})
  async function restore(r,s){
    const made=await Promise.all(s.objects.map(make))
    ;[...r.anchor.children].forEach(drop)
    if(made.length)r.anchor.add(...made)
    r.hide=s.hide
    for(const m of r.meshes)m.visible=!r.hide
  }
  function remember(){
    rig.past.push(rig.now);if(rig.past.length>60)rig.past.shift()
    rig.now=state(rig);rig.future=[];rig.dirty=true
    panel()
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
  async function open(next,parts){
    close()
    hero=next
    for(const {file,root} of parts)prepare(file,root)
    const mine=rigs
    for(const [file,r] of rigs)if(saved()[file]){
      const s=saved()[file]
      await restore(r,s)
      if(mine!==rigs)return
      r.now=state(r)
    }
    $('modelPart').replaceChildren(...[...rigs.keys()].map(f=>new Option((saved()[f]?'✓ ':'')+f.split('/').pop().replace('.vmdl_c',''),f)))
    // Зброя йде першою: її заміна найпростіша.
    pick([...rigs.keys()].find(f=>saved()[f])||[...rigs.keys()].find(f=>/weapon|sword|blade|axe_w|staff|bow|gun/.test(f))||[...rigs.keys()][0])
  }
  function close(){
    choose(null)
    for(const r of rigs.values())[...r.anchor.children].forEach(drop)
    for(const [key,list] of templates)if(Array.isArray(key)){list.forEach(x=>{x.geometry.dispose();x.map.dispose()});templates.delete(key)}
    rigs=new Map();rig=null;hero=null;panel()
  }
  function pick(file){choose(null);rig=rigs.get(file)||null;if(rig)$('modelPart').value=file;panel()}
  async function add(item,fit){
    if(!rig)return
    const r=rig,size=r.box.getSize(new THREE.Vector3()),middle=r.box.getCenter(new THREE.Vector3()),max=Math.max(size.x,size.y,size.z)||1
    const o=await make({color:'#ffffff',shine:.3,glow:0,matrix:new THREE.Matrix4().toArray(),...item})
    if(r!==rig){drop(o);return}
    if(fit){
      const own=new THREE.Box3().setFromObject(o),s=own.getSize(new THREE.Vector3()),k=max/(Math.max(s.x,s.y,s.z)||1)
      o.scale.setScalar(k);o.position.copy(middle).sub(own.getCenter(new THREE.Vector3()).multiplyScalar(k))
    }else{o.position.copy(middle);o.scale.setScalar(max*.25)}
    r.anchor.add(o);pause();choose(o);remember()
  }
  const own=async files=>{
    if(!rig)return
    status(t('Завантажую модель…'))
    try{
      const {root,name,done}=await load(files)
      let data
      try{data=flatten(root)}finally{done()}
      await add({type:'model',name:name.replace(/\.\w+$/,'').slice(0,60),data},true)
      status(t('Модель додано. Постав її на місце й натисни «Додати до мода».'))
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
  // Сітки з однаковим виглядом об'єднуються в один матеріал.
  async function bake(r){
    const groups=new Map(),p=new THREE.Vector3()
    let triangles=0
    for(const o of r.anchor.children){
      const {color,shine,glow}=o.userData.item
      o.updateMatrix()
      const normal=new THREE.Matrix3().getNormalMatrix(o.matrix),flip=o.matrix.determinant()<0
      for(const m of o.children){
        const image=paint(m.material.map?.image,color),key=[image,shine,glow].join()
        if(!groups.has(key))groups.set(key,{image,shine,glow,position:[],normal:[],uv:[],index:[]})
        const out=groups.get(key),a=m.geometry.attributes,start=out.position.length/3,index=m.geometry.index.array
        for(let i=0;i<a.position.count;i++){
          p.fromBufferAttribute(a.position,i).applyMatrix4(o.matrix);out.position.push(p.x,p.y,p.z)
          p.fromBufferAttribute(a.normal,i).applyMatrix3(normal).normalize();out.normal.push(p.x,p.y,p.z)
          // Вбудовані фігури three.js рахують V знизу, а glTF і гра — згори.
          out.uv.push(a.uv.getX(i),m.material.map?a.uv.getY(i):1-a.uv.getY(i))
        }
        for(let i=0;i<index.length;i+=3)out.index.push(start+index[i],start+index[i+(flip?2:1)],start+index[i+(flip?1:2)])
        triangles+=index.length/3
      }
    }
    if(triangles>100000)throw Error(t('Завелика 3D-модель: понад 100 000 трикутників.'))
    return [...groups.values()].map(g=>({image:g.image,shine:g.shine,glow:g.glow,position:encode(new Float32Array(g.position)),normal:encode(new Float32Array(g.normal)),uv:encode(new Float32Array(g.uv)),index:encode(new Uint32Array(g.index))}))
  }
  async function save(){
    if(!rig||busy)return
    busy=true;panel()
    const r=rig
    try{
      const s=state(r)
      if(!s.hide&&!s.objects.length)throw Error(t('Додай фігуру чи модель або сховай оригінал.'))
      await store({...saved(),[r.file]:{hero:hero.key,name:hero.name,...s,build:{file:r.file,bone:r.bone,hide:s.hide,meshes:await bake(r)}}})
      r.dirty=false;mark(r)
      status(t('Деталь додано до мода. Натисни «Зібрати VPK», щоб отримати файл.'))
    }catch(e){status(e.name==='QuotaExceededError'?t('Не вистачає місця у браузері.'):e.message)}
    finally{busy=false;panel()}
  }
  async function forget(){
    if(!rig||busy||!confirm(t('Прибрати зміни цієї деталі з мода?')))return
    const r=rig,next={...saved()}
    delete next[r.file]
    try{
      await store(next);choose(null)
      await restore(r,{hide:false,objects:[]})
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
    const first=row(t('Оригінальна деталь'),false,()=>choose(null),eye(!rig.hide,rig.hide?t('Показати оригінал'):t('Сховати оригінал'),toggle))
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
  function toggle(){rig.hide=!rig.hide;for(const m of rig.meshes)m.visible=!rig.hide;remember()}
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
  $('modelPart').onchange=e=>pick(e.target.value)
  $('addModel').onclick=()=>$('addModelFile').click()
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
    open,close,own,
    active:()=>!!rig,
    dirty:()=>[...rigs.values()].some(r=>r.dirty),
    frame(){if(chosen)outline.setFromObject(chosen)},
    // Знімок без стрілок і рамки.
    clean(draw){const a=handle.visible,b=outline.visible;handle.visible=outline.visible=false;draw();handle.visible=a;outline.visible=b}
  }
}
