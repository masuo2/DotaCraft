// Питає в GitHub номер останньої версії. Нічого про користувача не надсилає і сам нічого не качає.
export const newer=(a,b)=>{const [x,y]=[a,b].map(v=>v.split('.').map(Number));for(let i=0;i<3;i++)if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);return false}
export async function latest(current,url='https://api.github.com/repos/masuo2/DotaCraft/releases/latest'){
  try{
    const response=await fetch(url,{headers:{'User-Agent':'DotaCraft',Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8000)})
    const version=response.ok?String((await response.json()).tag_name).match(/^v?(\d+\.\d+\.\d+)$/)?.[1]:''
    return version&&newer(version,current)?{version,url:'https://github.com/masuo2/DotaCraft/releases/tag/v'+version}:null
  }catch{return null}
}
