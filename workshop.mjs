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

// Чотири найближчі точки. Дерево поділу простору, бо вершин бувають десятки тисяч.
function nearest(points){
  const order=Uint32Array.from({length:points.length/3},(_,i)=>i)
  const build=(from,to,axis)=>{
    if(from>=to)return null
    order.subarray(from,to).sort((a,b)=>points[a*3+axis]-points[b*3+axis])
    const middle=(from+to)>>1,next=(axis+1)%3
    return {i:order[middle],axis,low:build(from,middle,next),high:build(middle+1,to,next)}
  }
  const root=build(0,order.length,0)
  return (x,y,z)=>{
    const q=[x,y,z],best=[]
    const visit=node=>{
      if(!node)return
      const at=node.i*3,d=(points[at]-x)**2+(points[at+1]-y)**2+(points[at+2]-z)**2
      if(best.length<4||d<best[3][0]){best.push([d,node.i]);best.sort((a,b)=>a[0]-b[0]);best.length=Math.min(4,best.length)}
      const side=q[node.axis]-points[at+node.axis]
      visit(side<0?node.low:node.high)
      if(best.length<4||side*side<best[3][0])visit(side<0?node.high:node.low)
    }
    visit(root)
    return best
  }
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
  const state=r=>({hide:r.hide,...r.whole&&{bend:r.bend},objects:r.anchor.children.map(o=>{o.updateMatrix();return {...o.userData.item,matrix:o.matrix.toArray()}})})
  async function restore(r,s){
    const made=await Promise.all(s.objects.map(make))
    ;[...r.anchor.children].forEach(drop)
    if(made.length)r.anchor.add(...made)
    r.hide=s.hide;if(r.whole)r.bend=s.bend!==false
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
  async function open(next,file0,body,parts){
    close()
    hero=next
    prepareHero(file0,body,parts.map(p=>p.root))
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
  async function add(item,fit){
    if(!rig)return
    const r=rig,size=r.box.getSize(new THREE.Vector3()),middle=r.box.getCenter(new THREE.Vector3()),max=Math.max(size.x,size.y,size.z)||1
    const o=await make({color:'#ffffff',shine:.3,glow:0,matrix:new THREE.Matrix4().toArray(),...item})
    if(r!==rig){drop(o);return}
    if(fit&&r.whole){
      // Нове тіло стає на місце героя: той самий зріст, ноги на підлозі.
      const own=new THREE.Box3().setFromObject(o),s=own.getSize(new THREE.Vector3()),k=size.y/(s.y||1),c=own.getCenter(new THREE.Vector3())
      o.scale.setScalar(k);o.position.set(middle.x-c.x*k,r.box.min.y-own.min.y*k,middle.z-c.z*k)
    }else if(fit){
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
  // Вершини сітки там, де їх поставили: у просторі моделі героя.
  function placed(o,m){
    const a=m.geometry.attributes,n=a.position.count,source=m.geometry.index.array,p=new THREE.Vector3()
    const out={position:new Float32Array(n*3),normal:new Float32Array(n*3),index:Uint32Array.from(source)}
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
        const image=paint(m.material.map?.image,color),key=[image,shine,glow].join(),part=placed(o,m),uv=m.geometry.attributes.uv
        // Вбудовані фігури three.js рахують V знизу, а glTF і гра — згори.
        part.uv=Float32Array.from({length:uv.count*2},(_,i)=>i%2?m.material.map?uv.getY(i>>1):1-uv.getY(i>>1):uv.getX(i>>1))
        if(r.whole)Object.assign(part,follow(r,part.position))
        if(!groups.has(key))groups.set(key,{image,shine,glow,parts:[]})
        groups.get(key).parts.push(part)
        triangles+=part.index.length/3
      }
    }
    if(triangles>100000)throw Error(t('Завелика 3D-модель: понад 100 000 трикутників.'))
    const join=(Type,parts,name)=>{
      const all=new Type(parts.reduce((n,p)=>n+p[name].length,0))
      let at=0
      for(const p of parts){all.set(p[name],at);at+=p[name].length}
      return encode(all)
    }
    return [...groups.values()].map(({parts,...style})=>{
      let start=0
      for(const p of parts){for(let i=0;i<p.index.length;i++)p.index[i]+=start;start+=p.position.length/3}
      const mesh={...style,position:join(Float32Array,parts,'position'),normal:join(Float32Array,parts,'normal'),uv:join(Float32Array,parts,'uv'),index:join(Uint32Array,parts,'index')}
      if(r.whole)Object.assign(mesh,{joints:join(Uint16Array,parts,'joints'),weights:join(Float32Array,parts,'weights')})
      return mesh
    })
  }
  // Кістки для нового тіла: кожна вершина бере ваги чотирьох найближчих вершин справжнього героя.
  function follow(r,position){
    const n=position.length/3,joints=new Uint16Array(n*4),weights=new Float32Array(n*4)
    if(!r.bend){
      for(let i=0;i<n;i++){joints[i*4]=r.root;weights[i*4]=1}
      return {joints,weights}
    }
    r.near??=nearest(r.cloud.position)
    for(let i=0;i<n;i++){
      const sum=new Map()
      for(const [d,v] of r.near(position[i*3],position[i*3+1],position[i*3+2]))for(let k=0;k<4;k++){
        const weight=r.cloud.weights[v*4+k]/(d+1e-5)
        if(weight)sum.set(r.cloud.joints[v*4+k],(sum.get(r.cloud.joints[v*4+k])||0)+weight)
      }
      const best=[...sum].sort((a,b)=>b[1]-a[1]).slice(0,4),total=best.reduce((s,[,x])=>s+x,0)
      if(!total){joints[i*4]=r.root;weights[i*4]=1}
      best.forEach(([j,x],k)=>{joints[i*4+k]=j;weights[i*4+k]=x/total})
    }
    return {joints,weights}
  }
  function prepareHero(file,body,items){
    const meshes=[],all=[],box=new THREE.Box3(),names=[],inverses=[],bones=[],cloud={position:[],joints:[],weights:[]}
    body.traverse(o=>{
      if(!o.isSkinnedMesh)return
      all.push(o)
      for(let p=o;p;p=p.parent)if(items.includes(p))return
      meshes.push(o)
    })
    if(!meshes.length||!items.length)return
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
    rigs.set(file,{file,whole:true,bend:true,names,root:Math.max(0,bones.findIndex(b=>!bones.includes(b.parent))),skeleton:new THREE.Skeleton(bones,inverses),cloud,anchor,body,meshes:all,box,hide:false,past:[],future:[],now:{hide:false,bend:true,objects:[]},dirty:false})
  }
  // У русі показується нова сітка на кістках героя, а під час правки — самі фігури.
  let shown=null,moving=false
  function motion(on){moving=on;preview();panel()}
  function preview(){
    if(shown){shown.traverse(o=>{if(o.isMesh)o.geometry.dispose()});shown.removeFromParent();shown=null}
    if(moving&&rig?.whole&&rig.anchor.children.length){
      shown=new THREE.Group()
      for(const o of rig.anchor.children){
        o.updateMatrix()
        for(const m of o.children){
          const part=placed(o,m),{joints,weights}=follow(rig,part.position),g=new THREE.BufferGeometry()
          for(const [name,data,n] of [['position',part.position,3],['normal',part.normal,3],['skinIndex',joints,4],['skinWeight',weights,4]])g.setAttribute(name,new THREE.BufferAttribute(data,n))
          g.setAttribute('uv',m.geometry.attributes.uv);g.setIndex(new THREE.BufferAttribute(part.index,1))
          const mesh=new THREE.SkinnedMesh(g,m.material)
          mesh.frustumCulled=false;mesh.bind(rig.skeleton,new THREE.Matrix4());shown.add(mesh)
        }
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
        m.visible=!r.hide&&!shown
        for(const x of [m.material].flat()){
          x.userData.plain??={transparent:x.transparent,opacity:x.opacity,alphaTest:x.alphaTest,depthWrite:x.depthWrite}
          Object.assign(x,x.userData.plain)
          if(whole&&full)Object.assign(x,{transparent:true,opacity:.22,alphaTest:x.alphaTest*.22,depthWrite:false})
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
      await store({...saved(),[r.file]:{hero:hero.key,name:hero.name,...s,build:r.whole?{file:r.file,hero:hero.key,names:r.names,meshes:bake(r)}:{file:r.file,bone:r.bone,hide:s.hide,meshes:bake(r)}}})
      r.dirty=false;mark(r)
      status(r.whole?t('Героя замінено. Натисни «Зібрати VPK», щоб отримати файл.'):t('Деталь додано до мода. Натисни «Зібрати VPK», щоб отримати файл.'))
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
    $('modeHero').disabled=![...rigs.values()].some(r=>r.whole);$('modeItem').disabled=!firstItem()
    $('modeHero').classList.toggle('active',whole);$('modeItem').classList.toggle('active',!whole)
    $('itemBox').hidden=whole;$('heroBox').hidden=!whole
    $('hideText').textContent=whole?t('Сховати справжнього героя'):t('Сховати оригінальну модель')
    $('modelBend').checked=!!rig.bend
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
    const first=row(whole?t('Справжній герой'):t('Оригінальна деталь'),false,()=>choose(null),eye(!rig.hide,rig.hide?t('Показати оригінал'):t('Сховати оригінал'),toggle))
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
    open,close,own,motion,
    active:()=>!!rig,
    dirty:()=>[...rigs.values()].some(r=>r.dirty),
    frame(){if(chosen)outline.setFromObject(chosen)},
    // Знімок без стрілок і рамки.
    clean(draw){const a=handle.visible,b=outline.visible;handle.visible=outline.visible=false;draw();handle.visible=a;outline.visible=b}
  }
}
