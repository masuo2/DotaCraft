// Прив'язує нову модель до скелета героя: без three.js, щоб перевіряти окремо.
// Чотири найближчі точки. Дерево поділу простору, бо вершин бувають десятки тисяч.
function nearest(points,list){
  const order=Uint32Array.from(list)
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
// Кінцівка кістки: її найвищий предок із позначкою L або R (clavicle_L, thigh_R). Решта — тулуб.
export function limbs(names,parents){
  return names.map((_,i)=>{
    let limb=''
    for(let b=i,n=0;b>=0&&n<=names.length;b=parents[b],n++)if(/(^|_)[LR](_|\d|$)/i.test(names[b]))limb=names[b]
    return limb
  })
}
// cloud — вершини справжнього героя з вагами. Кожна нова вершина бере ваги найближчих, але частина
// тіла має бути суцільною: кисть біля стегна лишається рукою, бо з'єднана з передпліччям, а не з ногою.
export function transfer({cloud,limb,root},position,index){
  const n=position.length/3,joints=new Uint16Array(n*4),weights=new Float32Array(n*4)
  // Однакові точки різних граней — одна вершина.
  const spot=new Map(),same=new Uint32Array(n),first=[]
  let low=Infinity,high=-Infinity
  for(let i=0;i<n;i++){
    const key=[0,1,2].map(k=>Math.round(position[i*3+k]*1e4)).join()
    if(!spot.has(key)){spot.set(key,first.length);first.push(i)}
    same[i]=spot.get(key);low=Math.min(low,position[i*3+1]);high=Math.max(high,position[i*3+1])
  }
  const count=first.length,near=Array.from({length:count},()=>new Set()),piece=Int32Array.from({length:count},(_,i)=>i)
  const find=i=>{while(piece[i]!==i)i=piece[i]=piece[piece[i]];return i}
  for(let i=0;i<index.length;i+=3)for(const [a,b] of [[0,1],[1,2],[2,0]]){
    const p=same[index[i+a]],q=same[index[i+b]]
    if(p!==q){near[p].add(q);near[q].add(p);piece[find(p)]=find(q)}
  }
  // Окремі шматки моделі, що торкаються один одного, теж вважаються сусідами.
  const touch=near.map(s=>[...s]),reach=(high-low)*.03||1,cells=new Map(),at=(v,k)=>position[first[v]*3+k],cell=(v,k)=>Math.floor(at(v,k)/reach)
  for(let v=0;v<count;v++){const key=[0,1,2].map(k=>cell(v,k)).join();if(!cells.has(key))cells.set(key,[]);cells.get(key).push(v)}
  for(let v=0;v<count;v++)for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++){
    let links=0
    for(const q of cells.get([cell(v,0)+x,cell(v,1)+y,cell(v,2)+z].join())||[]){
      if(links>=8)break
      if(find(q)!==find(v)&&(at(q,0)-at(v,0))**2+(at(q,1)-at(v,1))**2+(at(q,2)-at(v,2))**2<reach*reach){touch[v].push(q);links++}
    }
  }
  const strongest=Array.from({length:cloud.position.length/3},(_,v)=>{
    let best=0
    for(let k=1;k<4;k++)if(cloud.weights[v*4+k]>cloud.weights[v*4+best])best=k
    return limb[cloud.joints[v*4+best]]
  })
  const search=nearest(cloud.position,strongest.keys())
  const label=first.map(i=>{
    const [hit]=search(position[i*3],position[i*3+1],position[i*3+2])
    return strongest[hit[1]]
  })
  for(let turn=0;turn<6;turn++){
    const region=new Int32Array(count).fill(-1),regions=[]
    for(let v=0;v<count;v++)if(region[v]<0){
      const list=[v];region[v]=regions.length
      for(let i=0;i<list.length;i++)for(const q of touch[list[i]])if(region[q]<0&&label[q]===label[v]){region[q]=regions.length;list.push(q)}
      regions.push(list)
    }
    const main=new Map()
    regions.forEach((list,i)=>{const l=label[list[0]];if(!main.has(l)||regions[main.get(l)].length<list.length)main.set(l,i)})
    const change=[]
    regions.forEach((list,i)=>{
      if(main.get(label[list[0]])===i)return
      const border=new Map()
      for(const v of list)for(const q of touch[v])if(region[q]!==i)border.set(label[q],(border.get(label[q])||0)+1)
      const next=[...border].sort((a,b)=>b[1]-a[1])[0]
      if(next)change.push([list,next[0]])
    })
    if(!change.length)break
    for(const [list,l] of change)for(const v of list)label[v]=l
  }
  const trees=new Map(),bones=limb.length
  let sum=new Float32Array(count*bones)
  for(let v=0;v<count;v++){
    if(!trees.has(label[v]))trees.set(label[v],nearest(cloud.position,strongest.flatMap((l,i)=>l===label[v]?[i]:[])))
    let total=0
    for(const [d,q] of trees.get(label[v])(at(v,0),at(v,1),at(v,2)))for(let k=0;k<4;k++){
      const w=cloud.weights[q*4+k]/(d+1e-5)
      sum[v*bones+cloud.joints[q*4+k]]+=w;total+=w
    }
    if(total)for(let b=0;b<bones;b++)sum[v*bones+b]/=total
    else sum[v*bones+root]=1
  }
  // Плавні переходи між кістками замість різких зламів.
  for(let turn=0;turn<4;turn++){
    const next=sum.slice()
    for(let v=0;v<count;v++)if(near[v].size)for(let b=0;b<bones;b++){
      let s=0
      for(const q of near[v])s+=sum[q*bones+b]
      next[v*bones+b]=(sum[v*bones+b]+s/near[v].size)/2
    }
    sum=next
  }
  const chosen=Array.from({length:count},(_,v)=>{
    const best=[]
    for(let b=0;b<bones;b++){const w=sum[v*bones+b];if(w>1e-4)best.push([w,b])}
    best.sort((a,b)=>b[0]-a[0]);best.length=Math.min(4,best.length)
    const total=best.reduce((s,[w])=>s+w,0)
    return best.map(([w,b])=>[b,w/total])
  })
  for(let i=0;i<n;i++)chosen[same[i]].forEach(([b,w],k)=>{joints[i*4+k]=b;weights[i*4+k]=w})
  return {joints,weights}
}
