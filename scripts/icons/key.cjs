// Key the symbol out of the flat dark background. Exports keyArt(img,{tol}).
function keyArt(img,tol=10){
 const {w,h,data}=img,N=w*h;
 // background colour: mean of the four 24x24 corners
 let s=[0,0,0],n=0;for(const [x0,y0] of [[0,0],[w-24,0],[0,h-24],[w-24,h-24]])for(let y=y0;y<y0+24;y++)for(let x=x0;x<x0+24;x++){const o=(y*w+x)*4;for(let i=0;i<3;i++)s[i]+=data[o+i];n++}
 const bg=s.map(v=>v/n);
 const isBg=i=>{const o=i*4;return Math.abs(data[o]-bg[0])<=tol&&Math.abs(data[o+1]-bg[1])<=tol&&Math.abs(data[o+2]-bg[2])<=tol};
 const ext=new Uint8Array(N),q=new Int32Array(N);let qh=0,qt=0;
 const push=i=>{if(!ext[i]&&isBg(i)){ext[i]=1;q[qt++]=i}};
 for(let x=0;x<w;x++){push(x);push((h-1)*w+x)}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1)}
 while(qh<qt){const i=q[qh++],x=i%w,y=(i-x)/w;if(x>0)push(i-1);if(x<w-1)push(i+1);if(y>0)push(i-w);if(y<h-1)push(i+w)}
 // keep only the largest connected non-exterior component (drops isolated noise specks)
 {const lab=new Int32Array(N);let best=0,bestId=0,id=0;
  for(let s0=0;s0<N;s0++){if(ext[s0]||lab[s0])continue;id++;let sz=0,h0=0,t0=0;q[t0++]=s0;lab[s0]=id;
   while(h0<t0){const i=q[h0++];sz++;const x=i%w,y=(i-x)/w;for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&!ext[j]&&!lab[j]){lab[j]=id;q[t0++]=j}}
   if(sz>best){best=sz;bestId=id}}
  for(let i=0;i<N;i++)if(!ext[i]&&lab[i]!==bestId)ext[i]=1;}
 // distance (4-conn) from the exterior, capped at D
 const D=3,dist=new Uint8Array(N).fill(255);qh=qt=0;
 for(let i=0;i<N;i++)if(ext[i]){dist[i]=0;q[qt++]=i}
 while(qh<qt){const i=q[qh++],d=dist[i];if(d>=D)continue;const x=i%w,y=(i-x)/w;
  for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&dist[j]===255){dist[j]=d+1;q[qt++]=j}}
 const out=Buffer.alloc(N*4);
 const fg=new Float32Array(N*3);
 for(let i=0;i<N;i++)if(dist[i]>=D){for(let c=0;c<3;c++)fg[i*3+c]=data[i*4+c]}
 for(let d=D-1;d>=1;d--)for(let i=0;i<N;i++)if(dist[i]===d){const x=i%w,y=(i-x)/w;let a=[0,0,0],k=0;
  for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&dist[j]===d+1){k++;for(let c=0;c<3;c++)a[c]+=fg[j*3+c]}
  if(k){for(let c=0;c<3;c++)fg[i*3+c]=a[c]/k}else{for(let c=0;c<3;c++)fg[i*3+c]=data[i*4+c]}}
 let edge=0,minEdgeDist=1e9;
 for(let i=0;i<N;i++){const o=i*4;
  if(dist[i]===0){out[o+3]=0;continue}
  if(dist[i]>=D){out[o]=data[o];out[o+1]=data[o+1];out[o+2]=data[o+2];out[o+3]=255;continue}
  let dn=0,dd=0;for(let c=0;c<3;c++){const f=fg[i*3+c]-bg[c],p=data[o+c]-bg[c];dn+=f*p;dd+=f*f}
  let a=dd>1?dn/dd:1;a=Math.max(0,Math.min(1,a));if(a>0.96)a=1;
  out[o]=Math.round(fg[i*3]);out[o+1]=Math.round(fg[i*3+1]);out[o+2]=Math.round(fg[i*3+2]);out[o+3]=Math.round(a*255);edge++;
  let dc=0;for(let c=0;c<3;c++)dc+=(fg[i*3+c]-bg[c])**2;minEdgeDist=Math.min(minEdgeDist,Math.sqrt(dc))}
 // alpha-0 pixels: colour irrelevant, set to neighbouring fg-free (0)
 return {img:{w,h,data:out},bg:bg.map(Math.round),edge,minEdgeDist,ext};
}
module.exports={keyArt};
