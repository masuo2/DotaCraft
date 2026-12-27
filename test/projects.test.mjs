// Формат файлу .dotacraft. Не потребує Dota 2.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync,gunzipSync} from 'node:zlib'
import {encodeProject,decodeProject,cleanName,uniqueName,fileName} from '../projects.mjs'
import {wav} from './helpers.mjs'

const icon='data:image/png;base64,iVBORw0KGgoA'
const clip=new Blob([wav(.2)],{type:'audio/wav'})
const mesh={position:'AAAAAAAA',normal:'AAAAAAAA',uv:'AAAA',index:'AAAA',image:'iVBORw0KGgoA'}
const weapon='models/heroes/axe/axe_weapon.vmdl_c'
const whole='models/heroes/axe/axe.vmdl_c'
const project={
  name:'Масьо',
  items:{
    blink:[168,85,100,{},'color'],
    'spell:axe_berserkers_call':[10,50,120,{},'gray',{base:icon,active:1,hot:undefined,
      layers:[{name:'Шар 1',visible:true,opacity:100,pixels:{}},{name:'Шар 2',visible:false,opacity:40,pixels:{7:'#ff00aa'}}],
      fx:{negative:false,glow:true,outline:false,gradient:false,startColor:'#5b21b6',endColor:'#00ffc8',intensity:65}}],
    cursor_buy:[0,0,100,{},'color',{hot:[12,15]}]
  },
  menu:{wallName:'Фон',movie:'',photo:'iVBORw0KGgoA',hideTop:true,hideBottom:false},
  models:{[weapon]:{hero:'axe',name:'Axe',hide:true,
    objects:[{type:'box',color:'#ff0000',shine:.3,glow:.5,matrix:Array(16).fill(1.5)},{type:'model',name:'Меч',color:'#ffffff',shine:0,glow:0,matrix:Array(16).fill(0),data:[mesh]}],
    build:{file:weapon,bone:'axe_1',hide:true,meshes:[{...mesh,shine:.3,glow:.5}]}},
    [whole]:{hero:'axe',name:'Axe',hide:false,bend:false,objects:[],build:{file:whole,hero:'axe',names:['root','head'],meshes:[{...mesh,joints:'AAAAAAAAAAA=',weights:'AAAA',shine:0,glow:0}]}}},
  effects:{invoker:'#a040ff'},world:{ground:'winter',river:'#ff3fa4',picture:{image:'iVBORw0KGgoA',size:1536}},about:{author:'Масьо',text:'Мій перший мод',image:'iVBORw0KGgoA'},
  recordings:{'sounds/vo/axe/a':clip,'sounds/vo/axe/b':clip}
}
const file=data=>new Blob([gzipSync(JSON.stringify(data))])
const raw=async()=>JSON.parse(gunzipSync(Buffer.from(await (await encodeProject(project)).arrayBuffer())))

test('експорт і імпорт зберігають увесь проєкт',async()=>{
  const back=await decodeProject(await encodeProject(project))
  assert.equal(back.name,project.name)
  assert.deepEqual(JSON.parse(JSON.stringify(back.items)),JSON.parse(JSON.stringify(project.items)))
  assert.deepEqual(back.menu,project.menu)
  assert.deepEqual(back.models,project.models)
  for(const key of ['effects','world','about'])assert.deepEqual(back[key],project[key],key)
  assert.deepEqual(Object.keys(back.recordings),Object.keys(project.recordings))
  assert.deepEqual(Buffer.from(await back.recordings['sounds/vo/axe/a'].arrayBuffer()),wav(.2))
  assert.equal((await raw()).clips.length,1,'однаковий дубль записано один раз')
})

test('порожній проєкт теж експортується',async()=>{
  const back=await decodeProject(await encodeProject({name:'Порожній'}))
  assert.deepEqual([back.items,back.recordings,back.menu.photo],[{},{},''])
})

test('зіпсовані й небезпечні файли відхиляються',async()=>{
  await assert.rejects(decodeProject(new Blob(['не архів'])),/пошкоджений/)
  await assert.rejects(decodeProject(file({format:'інше'})),/пошкоджений/)
  await assert.rejects(decodeProject(file({...await raw(),version:2})),/новішій версії/)
  for(const [what,spoil] of Object.entries({
    'зовнішнє зображення':d=>d.items['spell:axe_berserkers_call'][5].base='https://example.com/x.png',
    'CSS у фоні':d=>d.menu.photo='iVBORw0KGgo);x:url(//example.com',
    'не PNG':d=>d.menu.photo='AAAA',
    'колір':d=>d.items.blink[3]={1:'red;'},
    'число':d=>d.items.blink[0]='168',
    'активний шар':d=>d.items['spell:axe_berserkers_call'][5].active=9,
    'назва ресурсу':d=>d.items['../<x>']=[1,1,1],
    'шлях звуку':d=>d.lines['C:/x']=0,
    'номер звуку':d=>d.lines['sounds/vo/axe/a']=5,
    'шлях 3D-деталі':d=>d.models['models/../x.vmdl_c']=d.models[weapon],
    'кістки героя':d=>d.models[whole].build.names=[{}],
    'фігура':d=>d.models[weapon].objects[0].type='<b>',
    'матриця':d=>d.models[weapon].objects[0].matrix[3]='1',
    'текстура 3D':d=>d.models[weapon].build.meshes[0].image='AAAA',
    'пора року':d=>d.world.ground='../winter',
    'колір річки':d=>d.world.river='red;x',
    'картинка річки':d=>d.world.picture.size=9e9,
    'колір ефектів':d=>d.effects.invoker='url(x)',
    'обкладинка':d=>d.about.image='AAAA',
    'WAV':d=>d.clips[0]='AAAA'
  })){
    const data=await raw()
    spoil(data)
    await assert.rejects(decodeProject(file(data)),/пошкоджений/,what)
  }
})

test('назви проєктів і файлів',()=>{
  assert.equal(cleanName('  Мій \n мод '),'Мій мод')
  assert.equal(cleanName('   '),'Без назви')
  assert.equal(uniqueName('Мод',[{name:'Мод'},{name:'Мод (2)'}]),'Мод (3)')
  assert.equal(fileName('А/Б: "мод"?'),'А_Б_ _мод__.dotacraft')
})
