// 3D-перегляд моделей. Завантажується лише тоді, коли відкрито цей розділ.
import * as THREE from 'three'
import {OrbitControls} from './vendor/three/controls/OrbitControls.js'
import {GLTFLoader} from './vendor/three/loaders/GLTFLoader.js'
import {RoomEnvironment} from './vendor/three/environments/RoomEnvironment.js'
import {createWorkshop} from './workshop.mjs'
import {humanName,isHuman} from './fit.mjs'
import {t,fromServer} from './i18n.mjs'

const $=id=>document.getElementById(id)

export function createViewer({loadMod,saved,store}){
  const canvas=$('modelCanvas'),stage=$('modelStage')
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.toneMapping=THREE.ACESFilmicToneMapping
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(35,1,.01,1000),controls=new OrbitControls(camera,canvas)
  controls.enableDamping=true
  const generator=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment()
  scene.environment=generator.fromScene(room,.04).texture
  room.dispose();generator.dispose()
  const sun=new THREE.DirectionalLight('#fff',2)
  sun.position.set(3,5,4);scene.add(sun)
  const timer=new THREE.Timer()
  // Джерело для редактора кісток: те, що на полотні, та остання власна модель цього героя.
  let shown=null,mine=null
  let model=null,mixer=null,action=null,clips=[],grid=null,bones=null,ticket=0,title='',front=1
  const status=text=>$('modelStatus').textContent=text

  const pause=()=>{if(action&&!action.paused){action.paused=true;pauseLabel()}}
  // Нове тіло героя ставлять у початковій позі, а перевіряють у русі.
  const still=()=>{if($('modelClip').value!==''){$('modelClip').value='';play()}}
  const move=()=>{
    const find=name=>clips.findIndex(c=>name.test(c.name)),i=[/^run$/i,/^run/i,/run/i,/^idle$/i].map(find).find(i=>i>=0)??0
    if(clips.length){$('modelClip').value=i;play()}
  }
  const work=createWorkshop({scene,camera,canvas,controls,pause,still,move,status,saved,store,load:async files=>{
    const {main,near}=choose(files);mine={hero:title,name:main.name,parts:[{data:main}],files:[...files].filter(f=>f!==main)}
    try{
      const part=await parse(await main.arrayBuffer(),near)
      return {root:part.scene,name:main.name,human:await human(part),springs:await springs(part),done:()=>dispose(part.scene)}
    }finally{for(const url of near.values())URL.revokeObjectURL(url)}
  }})

  // Кістки людини: у VRM вони підписані, у Mixamo їх видно з назв.
  async function human({scene,parser}){
    const {VRM,VRMC_vrm}=parser.json.extensions||{},found={}
    const list=VRM?(VRM.humanoid?.humanBones||[]).map(b=>[b.bone,b.node]):Object.entries(VRMC_vrm?.humanoid?.humanBones||{}).map(([k,b])=>[k,b?.node])
    // У VRM 1 великий палець має інші назви суглобів.
    const thumb=VRMC_vrm&&!VRM?{ThumbMetacarpal:'ThumbProximal',ThumbProximal:'ThumbIntermediate'}:{}
    for(const [name,node] of list)if(typeof name==='string'&&Number.isInteger(node)&&parser.json.nodes[node])found[name.replace(/Thumb(Metacarpal|Proximal)$/,s=>thumb[s]||s)]=await parser.getDependency('node',node)
    if(!list.length)scene.traverse(o=>{const name=humanName(o.userData.name||o.name);if(name)found[name]??=o})
    return isHuman(found)?found:null
  }

  // Кістки, які VRM сам позначає рухомими: волосся, спідниця, стрічки.
  async function springs({parser}){
    const {VRM,VRMC_springBone:one}=parser.json.extensions||{}
    if(!VRM&&!one)return null
    const nodes=[...(VRM?.secondaryAnimation?.boneGroups||[]).flatMap(g=>g.bones||[]),...(one?.springs||[]).flatMap(s=>(s.joints||[]).map(j=>j.node))],found=new Set()
    for(const n of new Set(nodes))if(Number.isInteger(n)&&parser.json.nodes[n])(await parser.getDependency('node',n)).traverse(o=>found.add(o))
    return found
  }

  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight
    if(!w||!h)return
    renderer.setSize(w,h,false)
    camera.aspect=w/h;camera.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(stage)
  function frame(time){
    timer.update(time)
    controls.autoRotate=$('modelSpin').checked
    controls.update()
    mixer?.update(timer.getDelta()*Number($('modelSpeed').value)/100)
    work.frame()
    renderer.render(scene,camera)
  }
  function dispose(root){
    root?.traverse(o=>{
      o.geometry?.dispose();o.skeleton?.dispose()
      for(const m of [o.material].flat().filter(Boolean)){
        for(const v of Object.values(m))if(v?.isTexture){v.source?.data?.close?.();v.dispose()}
        m.dispose()
      }
    })
  }
  function clear(){
    work.close()
    mixer?.stopAllAction()
    for(const o of [model,grid,bones])if(o){scene.remove(o);dispose(o)}
    model=mixer=action=grid=bones=null;clips=[]
  }
  // Файл користувача не має права звертатися в мережу: лише власні дані та вибрані поруч файли.
  async function parse(buffer,near=new Map()){
    const manager=new THREE.LoadingManager()
    let missing=0
    manager.setURLModifier(url=>{
      if(/^(blob|data):/.test(url))return url
      const file=near.get(decodeURIComponent(url).split(/[\\/]/).pop().toLowerCase())
      if(file)return file
      missing++
      return 'data:,'
    })
    try{
      const made=await new GLTFLoader(manager).parseAsync(buffer,'')
      // У VRM колір вершин не малюється, а в деяких файлах він порожній і ховає тіло.
      const kinds=made.parser.json.extensions||{}
      if(kinds.VRM||kinds.VRMC_vrm)made.scene.traverse(o=>{if(o.isMesh){o.geometry.deleteAttribute('color');for(const m of [o.material].flat())m.vertexColors=false}})
      return {...made,missing}
    }
    catch(e){
      if(/DRACO|meshopt|KTX2/i.test(e.message))throw Error(t('Модель стиснена, такі поки не відкриваються. Збережи її без Draco, Meshopt і KTX2.'))
      if(missing)throw Error(t('Бракує файлів. Вибери .gltf разом із .bin і текстурами або збережи модель як .glb.'))
      throw Error(t('Не вдалося прочитати модель.'))
    }
  }
  // Речі героя мають кістки з тими самими назвами, тому рухаються разом із тілом.
  function wear(body,item){
    const joints=new Map()
    body.traverse(o=>{if(o.isBone&&!joints.has(o.name))joints.set(o.name,o)})
    item.updateMatrixWorld(true)
    // Назви кісток із файла потрібні майстерні, коли скелет уже спільний.
    item.traverse(o=>{if(o.isSkinnedMesh)o.userData.bones=o.skeleton.bones.map(b=>b.userData.name||b.name)})
    const own=[],swap=new Map()
    item.traverse(o=>{if(o.isBone)own.push(o)})
    for(const b of own)if(joints.has(b.name))swap.set(b,joints.get(b.name))
    for(const b of own)if(!swap.has(b)&&swap.has(b.parent))swap.get(b.parent).add(b)
    item.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.bones=o.skeleton.bones.map(b=>swap.get(b)||b)})
    body.add(item)
  }
  function fit(){
    if(!model)return
    model.updateMatrixWorld(true)
    const box=new THREE.Box3().setFromObject(model,true)
    if(box.isEmpty())return
    const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),r=size.length()/2||1
    const distance=r/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))/Math.min(1,camera.aspect)
    camera.near=distance/200;camera.far=distance*50;camera.updateProjectionMatrix()
    camera.position.copy(center).add(new THREE.Vector3(.45*front,.2,1).normalize().multiplyScalar(distance))
    controls.target.copy(center);controls.minDistance=distance/40;controls.maxDistance=distance*8
    controls.update()
    if(grid){scene.remove(grid);dispose(grid)}
    grid=new THREE.GridHelper(r*4,20,'#71edc3','#33404e')
    grid.position.set(center.x,box.min.y,center.z);grid.visible=$('modelGrid').checked
    scene.add(grid)
  }
  // У грі біг сам зсуває героя вперед, а тут він має лишатися в кадрі.
  function inPlace(){
    for(const c of clips)if(/run|walk|chase|haste/i.test(c.name)&&!/start|end|turn/i.test(c.name))for(const k of c.tracks){
      if(!k.name.endsWith('.position'))continue
      const o=THREE.PropertyBinding.findNode(model,THREE.PropertyBinding.parseTrackName(k.name).nodeName),n=k.times.length,v=k.values
      if(!o?.isBone||o.parent?.isBone||n<2||v.length!==n*3)continue
      const from=k.times[0],long=k.times[n-1]-from,dx=v[n*3-3]-v[0],dz=v[n*3-1]-v[2]
      if(long>0)for(let i=0;i<n;i++){const part=(k.times[i]-from)/long;v[i*3]-=dx*part;v[i*3+2]-=dz*part}
    }
  }
  function play(){
    const chosen=$('modelClip').value,clip=chosen===''?null:clips[Number(chosen)]
    mixer?.stopAllAction();action=null
    // Без анімації кістки повертаються в початкову позу.
    model?.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.pose()})
    if(clip&&mixer){action=mixer.clipAction(clip);action.reset().play()}
    $('modelPlay').disabled=!action
    pauseLabel()
    work.motion(!!action)
  }
  function pauseLabel(){$('modelPlay').textContent=action?.paused?t('▶ Грати'):t('❚❚ Пауза')}
  function look(){
    model?.traverse(o=>{for(const m of [o.material].flat().filter(Boolean))m.wireframe=$('modelWire').checked})
    if(grid)grid.visible=$('modelGrid').checked
    if(bones)bones.visible=$('modelBones').checked
    const light=Number($('modelLight').value)/100
    scene.environmentIntensity=light;sun.intensity=2*light
    stage.style.background=$('modelBack').value
  }
  function show(name,parts,missing){
    clear()
    title=name
    const [body,...items]=parts
    model=body.scene
    // Моделі VRM першої версії дивляться назад, тож розвертаємо їх обличчям до глядача.
    if(body.parser?.json.extensions?.VRM)model.rotation.y=Math.PI
    for(const item of items)wear(model,item.scene)
    clips=body.animations||[];inPlace()
    let triangles=0,vertices=0,meshes=0
    const materials=new Set(),joints=new Set()
    model.traverse(o=>{
      if(o.isBone)joints.add(o)
      if(!o.isMesh)return
      o.frustumCulled=false;meshes++
      const g=o.geometry
      vertices+=g.attributes.position?.count||0
      triangles+=(g.index?.count??g.attributes.position?.count??0)/3
      for(const m of [o.material].flat())materials.add(m)
    })
    if(!meshes){clear();throw Error(t('У файлі немає 3D-моделі.'))}
    scene.add(model)
    bones=new THREE.SkeletonHelper(model);scene.add(bones)
    if(clips.length)mixer=new THREE.AnimationMixer(model)
    $('modelClip').replaceChildren(new Option(t('Без анімації'),''),...clips.map((c,i)=>new Option(c.name||'#'+(i+1),i)))
    $('modelClip').disabled=!clips.length
    const idle=clips.findIndex(c=>/^idle$/i.test(c.name))
    $('modelClip').value=idle>=0?idle:''
    play();look();mixer?.update(0);resize();fit()
    for(const id of ['modelFit','modelShot'])$(id).disabled=false
    $('modelName').textContent=name
    $('modelInfo').textContent=t('Трикутників: {a} · вершин: {b} · матеріалів: {c} · кісток: {d} · анімацій: {e}',{a:Math.round(triangles),b:vertices,c:materials.size,d:joints.size,e:clips.length})
    status(missing?t('Модель відкрилась, але без частини текстур. Вибери їх разом із .gltf або збережи модель як .glb.'):t('Готово. Крути мишкою, наближай коліщатком, пересувай правою кнопкою.'))
  }
  // Новий вибір скасовує показ попереднього, якщо той ще завантажується.
  async function open(name,read,side=1,then){
    const turn=++ticket
    if(work.dirty()&&!confirm(t('У майстерні є незбережені зміни. Відкрити іншу модель?')))return false
    status(t('Завантажую модель…'));stage.classList.add('loading')
    try{
      const {buffers,near,source={name:name+'.glb',parts:buffers.map(data=>({data})),files:[]}}=await read()
      const parts=[]
      for(const buffer of buffers)parts.push(await parse(buffer,near))
      if(turn!==ticket){parts.forEach(p=>dispose(p.scene));return}
      front=side;shown=source
      show(name,parts,parts.some(p=>p.missing))
      await then?.(parts)
    }catch(e){if(turn===ticket)status(e.message)}
    finally{if(turn===ticket)stage.classList.remove('loading')}
    return true
  }
  const get=async(url,init)=>{
    const response=await fetch(url,init)
    if(!response.ok)throw Error(fromServer(await response.text()))
    return response
  }
  let list=[],weapons=[]
  const hero=(key,name,creature)=>open(name,async()=>{
    const id=creature||key
    ;({files:list,weapons}=await(await get('/model/'+id)).json())
    const buffers=await Promise.all(list.map(async(_,i)=>(await get('/model/'+id+'/'+i)).arrayBuffer()))
    return {buffers,source:{name:name+'.glb',parts:buffers.map((data,i)=>({data,weapon:weapons.includes(list[i])})),files:[]}}
  },-2,parts=>{
    // У файлі дерева лежать ще пеньок і копія для огляду. Правити треба лише саме дерево.
    if(key==='world')for(const p of parts){const extra=[];p.scene.traverse(o=>{if(/stump|inspector/i.test(o.name))extra.push(o)});extra.forEach(o=>o.removeFromParent())}
    return work.open({key,name,creature:!!creature},list[0],parts[0].scene,parts.slice(1).map((p,i)=>({file:list[i+1],root:p.scene})),weapons)})
  const fromMod=file=>open(file.split('/').pop().replace('.vmdl_c',''),async()=>({
    buffers:[await(await get('/mod-model',{method:'POST',headers:{'X-Model':file},body:await loadMod()})).arrayBuffer()]
  }),-2)
  function choose(files){
    const list=[...files],main=list.find(f=>/\.(glb|gltf|vrm)$/i.test(f.name))
    if(!main)throw Error(t('Вибери модель .glb або .gltf. У Blender: File → Export → glTF 2.0.'))
    if(list.reduce((n,f)=>n+f.size,0)>300*1024*1024)throw Error(t('Файли моделі більші за 300 МіБ.'))
    const near=new Map(list.filter(f=>f!==main).map(f=>[f.name.toLowerCase(),URL.createObjectURL(f)]))
    return {main,near}
  }
  async function own(files){
    let found
    try{found=choose(files)}catch(e){status(e.message);return false}
    const {main,near}=found
    const opened=await open(main.name,async()=>({buffers:[await main.arrayBuffer()],near,source:{name:main.name,parts:[{data:main}],files:[...files].filter(f=>f!==main)}}))
    for(const url of near.values())URL.revokeObjectURL(url)
    return opened
  }
  // Редактор кісток працює в окремому кадрі, тому не заважає майстерні.
  const box=$('bonesDialog'),shut=()=>{box.close();box.replaceChildren();renderer.setAnimationLoop(frame)}
  $('openBones').onclick=()=>{
    const page=document.createElement('iframe');page.src='/bones.html';page.title=t('Кістки й форма')
    pause();renderer.setAnimationLoop(null);box.replaceChildren(page);box.showModal()
  }
  box.oncancel=e=>e.preventDefault()
  addEventListener('message',async e=>{
    const page=box.firstChild
    if(!page||e.source!==page.contentWindow||e.origin!==location.origin)return
    if(e.data.type==='bones-close')shut()
    else if(e.data.type==='bones-ready'){
      const from=work.active()&&mine?.hero===title?mine:shown
      if(from)page.contentWindow.postMessage({type:'bones-open',view:!work.active(),...from},location.origin)
    }else if(e.data.type==='bones-done'){
      shut()
      const files=[new File([e.data.buffer],e.data.name+'.glb')]
      if(work.active())await work.replace(files);else await own(files)
    }
  })
  $('modelClip').onchange=play
  $('modelPlay').onclick=()=>{if(action){action.paused=!action.paused;pauseLabel()}}
  $('modelFit').onclick=fit
  for(const id of ['modelWire','modelGrid','modelBones','modelLight','modelBack'])$(id).oninput=look
  $('modelShot').onclick=()=>{
    work.clean(()=>renderer.render(scene,camera))
    canvas.toBlob(blob=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob);a.download=title.replace(/[^\p{L}\p{N}_-]+/gu,'_')+'.png';a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    })
  }
  look()
  return {
    hero,fromMod,own,drop:files=>work.active()?work.own(files):own(files),dirty:work.dirty,active:work.active,
    start(){resize();renderer.setAnimationLoop(frame)},
    stop(){ticket++;stage.classList.remove('loading');renderer.setAnimationLoop(null)}
  }
}
