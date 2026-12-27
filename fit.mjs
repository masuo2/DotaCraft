// Ставить людиноподібну модель (VRM, Mixamo) у позу героя Dota 2 і роздає її точкам кістки героя.
// Без three.js, щоб перевіряти окремо. Матриці 3×3 записано рядками.
const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),times=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],size=a=>Math.hypot(...a),unit=a=>times(a,1/(size(a)||1)),mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k)
export const apply=(m,v)=>[0,3,6].map(i=>m[i]*v[0]+m[i+1]*v[1]+m[i+2]*v[2])
const product=(a,b)=>[0,3,6].flatMap(i=>[0,1,2].map(k=>a[i]*b[k]+a[i+1]*b[k+3]+a[i+2]*b[k+6]))
const same=[1,0,0,0,1,0,0,0,1]
// Найкоротший поворот від одного напрямку до іншого.
function turn(from,to){
  const a=unit(from),b=unit(to),v=cross(a,b),c=dot(a,b)
  if(c<-.9999)return [-1,0,0,0,1,0,0,0,-1]
  const k=[0,-v[2],v[1],v[2],0,-v[0],-v[1],v[0],0],kk=product(k,k)
  return same.map((s,i)=>s+k[i]+kk[i]/(1+c))
}
// Розтяг лише вздовж кістки: рука стає довшою, але не товщою.
function stretch(direction,k,scale){
  const d=unit(direction)
  return same.map((s,i)=>scale*(s+(k-1)*d[Math.floor(i/3)]*d[i%3]))
}
const frame=(a,b)=>{const x=unit(a),z=unit(cross(x,b)),y=cross(z,x);return [x[0],y[0],z[0],x[1],y[1],z[1],x[2],y[2],z[2]]}
const flip=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]]

const fingers=['Thumb','Index','Middle','Ring','Little']
// Valve називає кістки по-різному: bicep_L, arm_upper_L, LeftArm1_JNT, LfArm1_JNT.
const roles={
  shoulder:[/^dame_clavicle_S$/,/^clavicle_S$/,/^clavicle(_a|_0)_S$/,/^arm0_S$/],
  upperArm:[/^dame_arm_upper_S$/,/^bicep_S$/,/^arm_upper_S$/,/^bicep(_a|_0)_S$/,/^arm1_S$/,/^arm_1_S$/],
  lowerArm:[/^dame_arm_lower_S$/,/^elbow_S$/,/^arm_lower_S$/,/^elbow(_a|_0)_S$/,/^arm2_S$/,/^arm_2_S$/],
  hand:[/^dame_hand_S$/,/^wrist_S$/,/^hand_S$/,/^wrist(_a|_0)_S$/,/^arm3_S$/,/^arm_3_S$/],
  upperLeg:[/^dame_leg_upper_S$/,/^thigh_S$/,/^leg_upper_S$/,/^quadthigh_S$/,/^hip_S$/,/^thigh(_a|_0)_S$/,/^leg0_S$/,/^satyrleg_0_S$/],
  lowerLeg:[/^dame_leg_lower_S$/,/^knee_S$/,/^leg_lower_S$/,/^quadknee_S$/,/^knee(_a|_0)_S$/,/^leg1_S$/,/^satyrleg_1_S$/],
  foot:[/^dame_ankle_S$/,/^ankle_S$/,/^quadankle_S$/,/^ankle(_a|_0)_S$/,/^leg2_S$/,/^satyrleg_2_S$/],
  toes:[/^toebase_S$/,/^ball_S$/,/^toeball_S$/,/^quadtoe_S$/,/^toe(base|ball)(_a|_0)_S$/,/^leg3_S$/,/^satyrleg_3_S$/]
}
// Однаковий запис сторони: …_l або …_r у кінці.
function plain(name){
  let n=name.replace(/_JNT\d*$/i,'').replace(/(_[LR])\d$/i,'$1').replace(/^(fk|vs)_/i,'')
  n=n.replace(/^(Left|Lf)(?=[A-Z])(.*)$/,'$2_L').replace(/^(Right|Rt)(?=[A-Z])(.*)$/,'$2_R').toLowerCase()
  return n.replace(/_([lr])_0$/,'_0_$1').replace(/_0_([lr])$/,(all,s,at)=>/(thigh|knee|ankle|bicep|elbow|wrist|clavicle|toebase|toeball|ball)$/.test(n.slice(0,at))?'_'+s:all)
}
export function heroBones({names,parents,positions}){
  const short=names.map(plain),depth=i=>{let n=0;while(parents[i]>=0&&n<=names.length){i=parents[i];n++}return n}
  const over=(i,top)=>{for(let n=0;i>=0&&n<=names.length;i=parents[i],n++)if(i===top)return true;return false}
  const found={}
  for(const s of ['l','r'])for(const [role,list] of Object.entries(roles)){
    for(const rule of list){
      const i=short.findIndex(n=>new RegExp(rule.source.replace('S',s)).test(n))
      if(i>=0){found[s+role]=i;break}
    }
  }
  const heads=short.map((n,i)=>/^(dame_)?head_?\d*$/.test(n)?i:-1).filter(i=>i>=0).sort((a,b)=>depth(a)-depth(b))
  const necks=short.map((n,i)=>/^(dame_)?neck_?\d*$/.test(n)?i:-1).filter(i=>i>=0).sort((a,b)=>depth(a)-depth(b))
  if(!heads.length||['lupperArm','rupperArm','llowerArm','rlowerArm','lhand','rhand'].some(k=>found[k]===undefined))return null
  found.head=necks.length||heads.length<2?heads[0]:heads[1];found.neck=necks[0]??heads[0]
  for(const s of ['l','r']){
    if(['upperLeg','lowerLeg','foot'].some(k=>found[s+k]===undefined))for(const k of ['upperLeg','lowerLeg','foot','toes'])delete found[s+k]
    found[s+'shoulder']??=parents[found[s+'upperArm']]
    const kinds=['thumb|thmb','index|ind(?=fng)','mid','ring','pinky|little'].map(k=>new RegExp('^(finger_)?('+k+')'))
    found[s+'fingers']=kinds.map(k=>short.map((n,i)=>k.test(n)&&!/meta|helper|hlp/.test(n)&&i!==found[s+'hand']&&over(i,found[s+'hand'])?i:-1).filter(i=>i>=0).sort((a,b)=>depth(a)-depth(b)).slice(0,3))
    found[s+'twist']=short.findIndex((n,i)=>/forearm|twist/.test(n)&&parents[i]===found[s+'lowerArm'])
  }
  if(found.lupperLeg===undefined||found.rupperLeg===undefined)for(const s of ['l','r'])for(const k of ['upperLeg','lowerLeg','foot','toes'])delete found[s+k]
  const line=i=>{const out=[];for(let n=0;i>=0&&n<=names.length;i=parents[i],n++)out.push(i);return out}
  const arm=line(parents[found.lshoulder]),other=new Set(line(parents[found.rshoulder])),chest=arm.find(i=>other.has(i))
  if(chest===undefined)return null
  const up=line(chest),leg=new Set(found.lupperLeg===undefined?[up.at(-1)]:line(parents[found.lupperLeg]))
  // Таз — остання спільна кістка ніг і хребта; якщо ноги висять на власній кістці, то вона.
  const joined=up.findIndex(i=>leg.has(i)),spine=up.slice(0,joined<0?up.length:joined).reverse()
  found.hips=found.lupperLeg===undefined?up[joined<0?up.length-1:joined]:parents[found.lupperLeg]
  if(found.hips<0)found.hips=up.at(-1)
  found.spine=spine.length?spine:[chest]
  // Дракони й птахи теж мають «руки», але плечі в них не над тазом.
  if(positions&&['l','r'].some(s=>positions[found[s+'upperArm']][1]<=positions[found.hips][1]))return null
  return found
}

// Назви кісток людини, як у VRM: hips, leftUpperArm, leftIndexProximal… Повертає null, якщо не вистачає основних.
const mixamo={hips:'hips',spine:'spine',spine1:'chest',spine2:'upperChest',neck:'neck',head:'head',shoulder:'Shoulder',arm:'UpperArm',forearm:'LowerArm',hand:'Hand',upleg:'UpperLeg',leg:'LowerLeg',foot:'Foot',toebase:'Toes'}
// Скелети 3ds Max і Source (Garry's Mod): Bip01 L UpperArm, ValveBiped.Bip01_L_Finger11. Sketchfab дописує в кінці свою назву.
const biped={pelvis:'hips',spine:'spine',spine1:'chest',spine2:'upperChest',spine4:'upperChest',neck:'neck',neck1:'neck',head:'head',head1:'head',
  clavicle:'Shoulder',upperarm:'UpperArm',forearm:'LowerArm',hand:'Hand',thigh:'UpperLeg',calf:'LowerLeg',foot:'Foot',toe0:'Toes'}
export function humanName(name){
  const b=name.match(/(?:^|[^a-z])(?:valvebiped)?bip0*1[ _.]+(?:([lr])[ _.]+)?([a-z]+\d*)(?![a-z0-9])/i)
  if(b){
    const side=b[1]&&(b[1].toLowerCase()==='l'?'left':'right'),part=b[2].toLowerCase(),f=part.match(/^finger([0-4])([12]?)$/)
    if(f)return side&&side+['Thumb','Index','Middle','Ring','Little'][f[1]]+['Proximal','Intermediate','Distal'][f[2]||0]
    const known=Object.hasOwn(biped,part)?biped[part]:undefined
    return known&&!side===/^[a-z]/.test(known)?(side||'')+known:undefined
  }
  const n=name.replace(/^mixamorig\d*:?/i,'').toLowerCase(),[,side,rest]=n.match(/^(left|right)?(.*)$/)
  if(!side)return /^(hips|spine\d?|neck|head)$/.test(rest)?mixamo[rest]:undefined
  const f=rest.match(/^hand(thumb|index|middle|ring|pinky)([123])$/)
  if(f)return side+{thumb:'Thumb',index:'Index',middle:'Middle',ring:'Ring',pinky:'Little'}[f[1]]+['Proximal','Intermediate','Distal'][f[2]-1]
  return /^(shoulder|arm|forearm|hand|upleg|leg|foot|toebase)$/.test(rest)?side+mixamo[rest]:undefined
}
const needed=['hips','spine','head',...['left','right'].flatMap(s=>['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].map(k=>s+k))]
export const isHuman=bones=>needed.every(k=>bones[k])

// human — місця кісток моделі, вже повернутої обличчям до +Z; hero — скелет героя. floor — рівень підлоги.
export function fitHuman(human,{names,parents,positions,floor}){
  const f=heroBones({names,parents,positions})
  if(!f||!isHuman(human))return null
  const P=human,H=i=>positions[i],place={},bone={}
  const middle=(a,b)=>times(add(a,b),.5),hipsOfModel=middle(P.leftUpperLeg,P.rightUpperLeg),legs=f.lupperLeg!==undefined
  const shoulders=middle(H(f.lupperArm),H(f.rupperArm)),modelShoulders=middle(P.leftUpperArm,P.rightUpperArm)
  const seat=legs?middle(H(f.lupperLeg),H(f.rupperLeg)):H(f.hips)
  const long=(...list)=>list.slice(1).reduce((s,p,i)=>s+size(sub(p,list[i])),0)
  const torso=size(sub(shoulders,seat))/size(sub(modelShoulders,hipsOfModel))
  const legRatio=legs?long(H(f.lupperLeg),H(f.llowerLeg),H(f.lfoot))/long(P.leftUpperLeg,P.leftLowerLeg,P.leftFoot):torso
  // Крива спина чи короткі ноги не мають робити голову крихітною або велетенською.
  const scale=(Math.min(torso,legRatio*1.6)+Math.min(legRatio,torso*1.6))/2
  const put=(name,at,m)=>{place[name]={m,t:sub(at,apply(m,P[name]))}}
  const follow=(name,up,m)=>put(name,add(apply(place[up].m,P[name]),place[up].t),m)
  const limb=(name,next,at,end)=>{
    const d=sub(P[next],P[name]),g=sub(end,at)
    put(name,at,product(turn(d,g),stretch(d,size(g)/(size(d)*scale),scale)))
  }
  const whole=times(same,scale)
  // Тулуб іде вздовж хребта героя.
  const hips=add(seat,times(sub(P.hips,hipsOfModel),scale)),collar=middle(shoulders,middle(H(f.lshoulder),H(f.rshoulder)))
  const headDirection=unit(add(unit(sub(H(f.head),collar)),[0,1,0])),neckAt=P.neck||mix(modelShoulders,P.head,.4)
  const head=add(collar,times(headDirection,size(sub(P.head,neckAt))*scale*.9))
  const path=[hips,...f.spine.map(H).filter(p=>p[1]>hips[1]&&p[1]<collar[1]),collar],total=long(...path)
  const along=k=>{
    let left=k*total
    for(let i=1;i<path.length;i++){const n=size(sub(path[i],path[i-1]));if(left<=n)return mix(path[i-1],path[i],left/(n||1));left-=n}
    return collar
  }
  const tower=['spine','chest','upperChest'].filter(k=>P[k]),bottom=P.hips[1],top=neckAt[1]
  const level=tower.map(k=>along(Math.max(0,Math.min(.95,(P[k][1]-bottom)/(top-bottom)))))
  put('hips',hips,whole);bone.hips=f.hips
  tower.forEach((k,i)=>{
    const end=level[i+1]||collar,d=sub(P[tower[i+1]]||neckAt,P[k]),g=sub(end,level[i])
    put(k,level[i],product(turn(d,g),stretch(d,size(g)/(size(d)*scale),scale)))
    bone[k]=f.spine[i===tower.length-1?f.spine.length-1:Math.min(f.spine.length-1,Math.floor(i*f.spine.length/tower.length))]
  })
  if(P.neck){limb('neck','head',collar,head);bone.neck=f.neck}
  put('head',head,whole);bone.head=f.head
  for(const [side,s] of [['left','l'],['right','r']]){
    const n=k=>side+k,h=k=>H(f[s+k])
    const natural=add(shoulders,times(sub(P[n('UpperArm')],modelShoulders),scale)),shoulder=mix(natural,h('upperArm'),.8)
    if(P[n('Shoulder')]){
      const from=add(collar,times(sub(P[n('Shoulder')],[modelShoulders[0],P[n('Shoulder')][1],modelShoulders[2]]),scale))
      limb(n('Shoulder'),n('UpperArm'),from,shoulder);bone[n('Shoulder')]=f[s+'shoulder']
    }
    limb(n('UpperArm'),n('LowerArm'),shoulder,h('lowerArm'));bone[n('UpperArm')]=f[s+'upperArm']
    limb(n('LowerArm'),n('Hand'),h('lowerArm'),h('hand'));bone[n('LowerArm')]=f[s+'lowerArm']
    const own=f[s+'fingers'],finger=(k,i)=>P[n(k+['Proximal','Intermediate','Distal'][i])]
    const front=own[1][0],back=own[4][0]??own[3][0]??own[2][0],mid=own[2][0]??own[3][0]??front
    let rotate=turn(sub(P[n('Hand')],P[n('LowerArm')]),sub(h('hand'),h('lowerArm')))
    const tips=['Middle','Index','Ring'].map(k=>finger(k,0)).find(Boolean)
    if(tips&&mid!==undefined){
      const d=sub(tips,P[n('Hand')]),g=sub(H(mid),h('hand')),a=finger('Index',0),b=finger('Little',0)||finger('Ring',0)
      // Два напрямки: уздовж пальців і від мізинця до вказівного, щоб долоня не вивернулася.
      if(size(g)>1e-6)rotate=a&&b&&front!==undefined&&back!==undefined&&front!==back&&size(cross(g,sub(H(front),H(back))))>1e-6?
        product(frame(g,sub(H(front),H(back))),flip(frame(d,sub(a,b)))):turn(d,g)
    }
    put(n('Hand'),h('hand'),times(rotate,scale*1.1));bone[n('Hand')]=f[s+'hand']
    fingers.forEach((k,q)=>{
      const mine=own[q].length?own[q]:q?own[2].length?own[2]:own[3].length?own[3]:own[1]:[]
      let up=n('Hand')
      for(let i=0;i<3;i++){
        const name=n(k+['Proximal','Intermediate','Distal'][i])
        if(!P[name])continue
        const next=finger(k,i+1),before=finger(k,i-1),d=next?sub(next,P[name]):before?sub(P[name],before):null
        const j=Math.min(i,mine.length-2),g=j>=0?sub(H(mine[j+1]),H(mine[j])):null
        const r=d&&g&&size(g)>1e-6?product(turn(apply(rotate,d),g),rotate):times(place[up].m,1/(scale*1.1))
        follow(name,up,times(r,scale*1.1));bone[name]=mine[Math.min(i,mine.length-1)]??f[s+'hand'];up=name
      }
    })
    const high=(P[n('Foot')][1]-Math.min(P[n('Foot')][1],P[n('Toes')]?.[1]??Infinity,P.floor??Infinity))*scale
    if(!legs){
      for(const k of ['UpperLeg','LowerLeg','Foot','Toes'])if(P[n(k)]){put(n(k),add(hips,times(sub(P[n(k)],P.hips),scale)),whole);bone[n(k)]=f.hips}
      continue
    }
    // Копита стоять на «пальцях», тому ступня людини йде туди, а не до високої щиколотки.
    const hoof=f[s+'toes']!==undefined&&h('foot')[1]-floor>.25*(h('upperLeg')[1]-floor)&&h('toes')[1]<h('foot')[1]
    const base=hoof?h('toes'):h('foot'),ankle=[base[0],Math.max(hoof?0:base[1],floor+high),base[2]]
    limb(n('UpperLeg'),n('LowerLeg'),add(h('upperLeg'),[0,0,0]),h('lowerLeg'));bone[n('UpperLeg')]=f[s+'upperLeg']
    limb(n('LowerLeg'),n('Foot'),h('lowerLeg'),ankle);bone[n('LowerLeg')]=f[s+'lowerLeg']
    const step=f[s+'toes']!==undefined&&!hoof?sub(h('toes'),h('foot')):[0,0,1],yaw=Math.max(-.8,Math.min(.8,Math.atan2(step[0],Math.max(step[2],1e-6))))
    const c=Math.cos(yaw),q=Math.sin(yaw)
    put(n('Foot'),ankle,times([c,0,q,0,1,0,-q,0,c],scale));bone[n('Foot')]=hoof?f[s+'toes']:f[s+'foot']
    if(P[n('Toes')]){follow(n('Toes'),n('Foot'),place[n('Foot')].m);bone[n('Toes')]=f[s+'toes']??f[s+'foot']}
  }
  return {place,bone,scale,twist:['l','r'].map(s=>f[s+'twist']<0?null:{from:f[s+'lowerArm'],to:f[s+'twist'],start:H(f[s+'lowerArm']),end:H(f[s+'hand'])}).filter(Boolean)}
}
// Одна вершина: list — [кістка людини, вага]. Повертає нове місце, нормаль і до чотирьох кісток героя.
export function moveVertex({place,bone,twist},p,normal,list){
  const at=[0,0,0],m=new Array(9).fill(0),sum=new Map()
  for(const [name,w] of list){
    const b=place[name],v=apply(b.m,p)
    for(let k=0;k<3;k++)at[k]+=w*(v[k]+b.t[k])
    for(let k=0;k<9;k++)m[k]+=w*b.m[k]
    sum.set(bone[name],(sum.get(bone[name])||0)+w)
  }
  // Кисть крутить передпліччя поступово, а не різко біля зап'ястка.
  for(const {from,to,start,end} of twist){
    const w=sum.get(from)
    if(!w)continue
    const d=sub(end,start),k=Math.max(0,Math.min(1,(dot(sub(at,start),d)/dot(d,d)-.3)/.5))
    sum.set(from,w*(1-k));sum.set(to,(sum.get(to)||0)+w*k)
  }
  const [a,b,c]=[m.slice(0,3),m.slice(3,6),m.slice(6,9)],near=[cross(b,c),cross(c,a),cross(a,b)]
  const best=[...sum].filter(([,w])=>w>0).sort((x,y)=>y[1]-x[1]).slice(0,4),all=best.reduce((s,[,w])=>s+w,0)||1
  return {at,normal:unit(near.map(r=>dot(r,normal))),bones:best.map(([j,w])=>[j,w/all])}
}
// Випрямляє горбату модель. Повертає функцію, що зсуває вершину з вагами героя, або null, якщо герой не схожий на людину.
// Кисті лишаються на місці, щоб зброя не випала з рук: різницю добирають плече й передпліччя.
export function straighten({names,parents,positions},back=0,head=0){
  const f=heroBones({names,parents,positions})
  if(!f||!back&&!head)return null
  const H=i=>positions[i],rad=a=>a*Math.PI/180,move=new Map()
  // Нахил назад навколо поперечної осі. Герой дивиться в бік +Z.
  const lean=(m,at,angle)=>{
    const c=Math.cos(rad(angle)),s=Math.sin(rad(angle)),r=[1,0,0,0,c,s,0,-s,c],pivot=add(apply(m.r,at),m.t),r2=product(r,m.r)
    return {r:r2,t:sub(pivot,apply(r2,at))}
  }
  let m={r:same,t:[0,0,0]}
  for(const i of f.spine){m=lean(m,H(i),back/f.spine.length);move.set(i,m)}
  const top=m
  // Голова їде разом із шиєю, але дивиться туди ж, куди й раніше.
  if(f.neck!==f.head){m=lean(m,H(f.neck),(head-back)/2);move.set(f.neck,m)}
  move.set(f.head,lean(m,H(f.head),f.neck===f.head?head-back:(head-back)/2))
  const pull=(from,to,a,b)=>{const d=sub(to,from),long=dot(d,d)||1;return {shift:p=>mix(a,b,Math.max(0,Math.min(1,dot(sub(p,from),d)/long)))}}
  for(const s of ['l','r']){
    const [arm,elbow,hand]=['upperArm','lowerArm','hand'].map(k=>f[s+k]),start=sub(add(apply(top.r,H(arm)),top.t),H(arm)),middle=times(start,.45)
    if(!move.has(f[s+'shoulder']))move.set(f[s+'shoulder'],top)
    move.set(arm,pull(H(arm),H(elbow),start,middle));move.set(elbow,pull(H(elbow),H(hand),middle,[0,0,0]));move.set(hand,null)
  }
  // Плащ чи волосся рухається разом із найближчою кісткою, від якої росте.
  const owner=names.map((_,i)=>{for(let b=i,n=0;b>=0&&n<=names.length;b=parents[b],n++)if(move.has(b))return move.get(b);return null})
  return (p,normal,joints,weights)=>{
    const at=[0,0,0],turned=[0,0,0]
    let sum=0
    joints.forEach((j,k)=>{
      const w=weights[k],b=owner[j]
      if(!w)return
      const v=!b?p:b.shift?add(p,b.shift(p)):add(apply(b.r,p),b.t),n=b?.r?apply(b.r,normal):normal
      for(let e=0;e<3;e++){at[e]+=w*v[e];turned[e]+=w*n[e]}
      sum+=w
    })
    return sum?{at:times(at,1/sum),normal:unit(turned)}:{at:p,normal}
  }
}
