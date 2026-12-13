// Fits an EQ curve with fewer peaking bands: greedy seeding, then weighted
// Levenberg-Marquardt refinement. Bands are [type, Hz, dB, Q] tuples.
const {log,log2,exp,sin,cos,abs,max,min,sqrt,PI}=Math
const clamp=(x,a,b)=>max(a,min(b,x))
function base(f,bass){
  if(f<=20||f>=18000)return 0
  if(f<=8000&&bass!=null)return f<100?bass*(log(f/20)/log(5))**1.6:bass+(1-bass)*log(f/100)/log(80)
  if(f<=8000)return (log(f/20)/log(400))**2
  if(f<=16000)return 1-.65*log2(f/8000)**2
  const x=(f-16000)/2000
  return .35*(1-x)**2*(1+1.33*x)
}
function model(fs,sr,qPower,skip,bass){
 const sections=fs.map(([type,f,g,q])=>{
   let a=10**(g/40), w=2*PI*f/sr, c=cos(w), h=sin(w)/(2*q)
   return (x,C,S)=>{
     const u=(C-c)**2,v=(S*h)**2
     if(type==='PK'){
       const y=10*Math.log10((u+v*a*a)/(u+v/(a*a)))
       let strength=0
       if(f>=3000&&f<=16000&&g!==0&&!(skip&&q===6))
         strength=(min(q,10)/3)**qPower*(abs(y/g)**2)
       return [y,strength,g<0?strength:0]
     }
     const [l,r]=type==='HSC'?[1-C*c+C-c,1-C*c-C+c]:[1-C*c-C+c,1-C*c+C-c]
     return [g/2+10*Math.log10(((l-a*r)**2+4*a*v)/((a*l-r)**2+4*a*v)),0,0]
   }
 })
 return f=>{
   const c=cos(2*PI*f/sr),s=sin(2*PI*f/sr)
   let y=0,m=0,b=0
   for(const part of sections){const [db,u,v]=part(f,c,s);y+=db;m=max(m,u);b=max(b,v)}
   const w=base(f,bass)
   return {f,c,s,y,w,normal:w*(1+2*m),under:w*2*b}
 }
}
function pk([f,g,q],sr){
 const c=cos(2*PI*f/sr), h=sin(2*PI*f/sr)/(2*q), a=10**(g/20)
 return p=>10*Math.log10(((p.c-c)**2+(p.s*h)**2*a)/((p.c-c)**2+(p.s*h)**2/a))
}
const gainLimit=6
export function validBand([type,f,g,q]){
 return Number.isInteger(f)&&f>=20&&f<=20000&&abs(g)<=gainLimit&&q>=.25&&q<=(type==='PK'?8:.71)&&g===+g.toFixed(1)&&q===+q.toFixed(2)
}
// `lock` is the low shelf from `fs` to carry over. `kept` is how that shelf is
// written in the result, which may be rounded to the device's parameter steps.
export function solve({fs,sr,power,skip,count,penalty,bass,device=false,lock=null,kept=lock}){
 const measure=model(fs,sr,power,skip,bass)
 const grid=Array.from({length:640},(_,i)=>measure(20*900**((i+.5)/640)))
 const fixed=kept
 if(fixed){
   const low=model([fixed],sr,0,false,bass)
   for(const p of grid)p.y-=low(p.f).y
   count--
   if(!count)return [fixed]
 }
 const minQ=device ? .25 : .2,maxQ=device?8:12,gMin=device?-gainLimit:-14,gMax=device?gainLimit:10
 const N=grid.length, K=10/Math.LN10, arr=n=>new Float64Array(n)
 const pack=([f,g,q])=>[log(f),g,log(q)]
 const unpack=([l,g,h])=>[exp(l),g,exp(h)]
 function optimize(initial,steps){
  let p=initial.map(pack),n=p.length*3,damp=.012
  const J=Array.from({length:n},()=>arr(N)),r=arr(N),w=arr(N)
  function score(t,der){
   for(let i=0;i<N;i++)r[i]=-grid[i].y
   for(let j=0;j<n;j+=3){
    const [f,g,q]=unpack(t[j/3]), a=10**(g/20),ang=2*PI*f/sr,c=cos(ang),s=sin(ang),h=s/(2*q)
    for(let i=0;i<N;i++){
      let z=grid[i].c-c,v=(grid[i].s*h)**2,A=z*z+v*a,B=z*z+v/a
      r[i]+=K*log(A/B)
      if(der){
       let L=v*a/A,R=v/a/B
       J[j][i]=2*K*ang*(z*s*(1/A-1/B)+c/s*(L-R))
       J[j+1][i]=(L+R)*.5
       J[j+2][i]=2*K*(R-L)
      }
    }
   }
   let sum=0
   for(let i=0;i<N;i++){
     w[i]=grid[i].normal+(r[i]>0?penalty*grid[i].under:0)
     sum+=w[i]*r[i]**2
   }
   return sum
  }
  for(let a=0;a<steps;a++){
   const old=score(p,true)
   if(old<1e-12)break
   let M=Array.from({length:n},()=>arr(n+1))
   for(let j=0;j<n;j++){
    for(let k=0;k<=j;k++){
     let sum=0
     for(let i=0;i<N;i++)sum+=J[j][i]*w[i]*J[k][i]
     M[j][k]=M[k][j]=sum
    }
    for(let i=0;i<N;i++)M[j][n]-=J[j][i]*w[i]*r[i]
    M[j][j]+=damp*(M[j][j]+.001)
   }
   // Freeze saturated gains when the descent direction points outside the box.
   // This lets the other bands compensate for the missing gain.
   if(device)for(let j=1;j<n;j+=3){
     const g=p[(j-1)/3][1]
     if((g<=gMin&&M[j][n]<0)||(g>=gMax&&M[j][n]>0)){
       for(let k=0;k<n;k++)M[k][j]=M[j][k]=0
       M[j][j]=1;M[j][n]=0
     }
   }
   for(let k=0;k<n;k++)
    for(let j=k+1;j<n;j++){
     let t=M[j][k]/M[k][k]
     for(let l=k;l<=n;l++)M[j][l]-=t*M[k][l]
    }
   const delta=arr(n)
   for(let j=n-1;j>=0;j--){
    let t=M[j][n]
    for(let l=j+1;l<n;l++)t-=M[j][l]*delta[l]
    delta[j]=t/M[j][j]
   }
   let next=p.map(([l,g,h],j)=>[clamp(l+delta[3*j],log(20),log(17999)),clamp(g+delta[3*j+1],gMin,gMax),clamp(h+delta[3*j+2],log(minQ),log(maxQ))])
   const cost=score(next,false)
   if(cost<old){p=next;damp=max(1e-7,damp/3);if(old-cost<1e-7*old)break}
   else if((damp*=6)>1e6)break
  }
  return {cost:score(p,false),rows:p.map(unpack)}
 }
 const marked=fs.filter(t=>t!==lock).map(([t,f,g,q])=>[clamp(f,20,17999),clamp(g,gMin,gMax),clamp(q,minQ,maxQ)])
 let best={cost:Infinity}
 function consider(b){if(b.cost<best.cost)best=b}
 let greedy=[]
 for(let k=0;k<count;k++){
   const evals=greedy.map(t=>pk(t,sr))
   const err=grid.map(x=>x.y-evals.reduce((v,fn)=>v+fn(x),0))
   const ranks=grid.map((x,i)=>({i,loss:err[i]**2*(x.normal+(err[i]<0?penalty*x.under:0))})).sort((a,b)=>b.loss-a.loss)
   let candidates=[],last=[]
   for(let {i} of ranks){
    if(last.some(j=>abs(i-j)<24))continue
    last.push(i)
    for(let q of [1,7])candidates.push([grid[i].f,clamp(err[i],gMin,gMax),q])
    if(last.length===3)break
   }
   const top=candidates.map(t=>optimize([...greedy,t],9)).sort((a,b)=>a.cost-b.cost)[0]
   greedy=top.rows
 }
 consider(optimize(greedy,42))
 // Also try a broad lift/cut plus narrow peaks selected from the target.
 if(device && count>=2){
   const extrema=grid.filter((p,i)=>i>0&&i<N-1&&(p.y-grid[i-1].y)*(p.y-grid[i+1].y)<0)
   const lift=extrema.filter(p=>p.y>0).sort((a,b)=>b.y-a.y)[0]
   const cuts=extrema.filter(p=>p.y<0).sort((a,b)=>a.y-b.y)
   if(lift&&cuts.length>=count-1){
     const points=cuts.slice(0,count-1)
     for(let width of [.8,1.7]){
       const boost=[lift.f,min(gMax,lift.y),width],fn=pk(boost,sr)
       consider(optimize([boost,...points.map((p,i)=>[p.f,clamp(p.y-fn(p),gMin,gMax),i?7:2.5])],48))
     }
   }
 }
 const starts=[]
 function seed(a,i){
  if(a.length===count){starts.push(optimize(a,0));return}
  if(starts.length>=1800)return
  for(let j=i;j<=marked.length-count+a.length;j++)seed([...a,marked[j]],j+1)
 }
 seed([],0)
 for(let b of starts.sort((a,b)=>a.cost-b.cost).slice(0,10))consider(optimize(b.rows,35))
 // Swap a band for one of the original centres to escape poor local minima.
 if(device){
  for(let round=0;round<2;round++){
   const swaps=[],start=best
   for(let j=0;j<count;j++)for(let m of marked){
     if(start.rows.some(r=>abs(log(r[0]/m[0]))<.018))continue
     let t=start.rows.slice();t[j]=m
     swaps.push(optimize(t,0))
   }
   for(let b of swaps.sort((a,b)=>a.cost-b.cost).slice(0,7))consider(optimize(b.rows,40))
   if(best.cost>start.cost*.998)break
  }
 }
 const output=best.rows.map(([f,g,q])=>[+f.toFixed(device?0:2),+g.toFixed(device?1:2),+q.toFixed(2)])
 if(device){
   // Refine the rounded parameters on their display grid.
   const cost=()=>optimize(output,0).cost
   let minCost=cost()
   for(let step of [4,2,1,1])for(let t of output)for(let k of [0,1,2]){
     let old=t[k],winner=old
     for(let sign of [-1,1]){
       t[k]=+clamp(old+sign*step*[max(1,Math.round(t[0]/2000)),.1,.01][k],[20,gMin,minQ][k],[17999,gMax,maxQ][k]).toFixed([0,1,2][k])
       const c=cost()
       if(c<minCost){minCost=c;winner=t[k]}
     }
     t[k]=winner
   }
 }
 return [...(fixed?[fixed]:[]),...output.sort((a,b)=>a[0]-b[0]).map(t=>['PK',...t])]
}
