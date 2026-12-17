const zlib=require("zlib"),fs=require("fs");
function crcTable(){const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t}
const T=crcTable();function crc(b){let c=0xffffffff;for(const x of b)c=T[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function chunk(t,d){const o=Buffer.alloc(12+d.length);o.writeUInt32BE(d.length,0);o.write(t,4,"latin1");d.copy(o,8);o.writeUInt32BE(crc(o.subarray(4,8+d.length)),8+d.length);return o}
function decode(file){const b=fs.readFileSync(file);let p=8,w,h,ct,idat=[];
 while(p<b.length){const l=b.readUInt32BE(p),t=b.toString("latin1",p+4,p+8);const d=b.subarray(p+8,p+8+l);
  if(t==="IHDR"){w=d.readUInt32BE(0);h=d.readUInt32BE(4);if(d[8]!==8||d[12]!==0)throw "unsupported";ct=d[9]}
  if(t==="IDAT")idat.push(d);p+=12+l}
 const ch={2:3,6:4}[ct];if(!ch)throw "ct "+ct;const raw=zlib.inflateSync(Buffer.concat(idat));
 const out=Buffer.alloc(w*h*4),stride=w*ch;let prev=Buffer.alloc(stride),pos=0;
 for(let y=0;y<h;y++){const f=raw[pos++];const cur=Buffer.from(raw.subarray(pos,pos+stride));pos+=stride;
  for(let i=0;i<stride;i++){const a=i>=ch?cur[i-ch]:0,u=prev[i],c=i>=ch?prev[i-ch]:0;let v;
   if(f===0)v=0;else if(f===1)v=a;else if(f===2)v=u;else if(f===3)v=(a+u)>>1;else{const pp=a+u-c,pa=Math.abs(pp-a),pb=Math.abs(pp-u),pc=Math.abs(pp-c);v=pa<=pb&&pa<=pc?a:pb<=pc?u:c}
   cur[i]=(cur[i]+v)&255}
  for(let x=0;x<w;x++){const o=(y*w+x)*4;out[o]=cur[x*ch];out[o+1]=cur[x*ch+1];out[o+2]=cur[x*ch+2];out[o+3]=ch===4?cur[x*ch+3]:255}
  prev=cur}
 return {w,h,data:out}}
// encode RGBA (alpha=true) or RGB; only IHDR, sRGB, IDAT, IEND
function encode(img,file,alpha=true){const ch=alpha?4:3,{w,h,data}=img;const raw=Buffer.alloc((w*ch+1)*h);
 for(let y=0;y<h;y++){raw[y*(w*ch+1)]=0;for(let x=0;x<w;x++){const s=(y*w+x)*4,o=y*(w*ch+1)+1+x*ch;raw[o]=data[s];raw[o+1]=data[s+1];raw[o+2]=data[s+2];if(alpha)raw[o+3]=data[s+3]}}
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=alpha?6:2;
 fs.writeFileSync(file,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ih),chunk("sRGB",Buffer.from([0])),chunk("IDAT",zlib.deflateSync(raw,{level:9})),chunk("IEND",Buffer.alloc(0))]))}
module.exports={decode,encode};
