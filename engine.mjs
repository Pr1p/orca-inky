// Source of truth for both inline builds. Pixel coordinates are half-open.
export function engine() {
  const clamp = (a, max) => Math.min(max, Math.max(0, a))
  function checkSize(w, h) {
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 ||
        Math.max(w,h) > 16384 || w*h > 20_000_000) throw Error('size')
  }
  function project(clientX, clientY, bounds, w, h) {
    return [(clientX-bounds.left) * w / bounds.width, (clientY-bounds.top) * h / bounds.height]
  }
  function rect([ax,ay],[bx,by],w,h) {
    if (![ax,ay,bx,by].every(Number.isFinite) || ax === bx || ay === by) return null
    const x = clamp(Math.floor(Math.min(ax,bx)),w), y = clamp(Math.floor(Math.min(ay,by)),h)
    const r = clamp(Math.ceil(Math.max(ax,bx)),w), b = clamp(Math.ceil(Math.max(ay,by)),h)
    return r > x && b > y ? {x,y,r,b} : null
  }

  // Fixed cell size, seed and swatches. Never sample pixels, filenames or image identity.
  const palette = [0x292527,0x413b3c,0x51474a,0x665b5b,0x7c706c,0x988782,0xb1a09a]
  const cell = 12
  function tile(i,j) {
    let v = 0x359abb32 ^ Math.imul(i,0x1f123bb5) ^ Math.imul(j,0x5f356495)
    v = Math.imul(v ^ v >>> 16,0x7feb352d)
    v = Math.imul(v ^ v >>> 15,0x846ca68b)
    return palette[((v ^ v >>> 16) >>> 0) % palette.length]
  }
  function fill(bytes, w, {x,y,r,b}, rgb) {
    // No source-over, filter, path, transparency or interpolation.
    for (let j=y; j<b; j++) {
      let p = (w*j+x)*4
      for (let i=x; i<r; i++) {
        bytes[p++] = rgb >>> 16
        bytes[p++] = rgb >>> 8 & 255
        bytes[p++] = rgb & 255
        bytes[p++] = 255
      }
    }
  }
  function paint(data, w, h, zones) {
    checkSize(w,h)
    if (data.length !== w*h*4) throw Error('pixels')
    for (const z of zones) {
      if (![z.x,z.y,z.r,z.b].every(Number.isInteger) || z.x<0 || z.y<0 ||
          z.r>w || z.b>h || z.r<=z.x || z.b<=z.y) throw Error('rect')
      fill(data,w,z,0x242223) // Erase *all* RGBA before applying a finish.
    }
    for (const z of zones) {
      if (z.mode==='tiles') {
        for (let y=z.y; y<z.b; y+=cell-y%cell) {
          for (let x=z.x; x<z.r; x+=cell-x%cell) {
            const r=Math.min(z.r,x+cell-x%cell), b=Math.min(z.b,y+cell-y%cell)
            fill(data,w,{x,y,r,b},tile(Math.floor(x/cell),Math.floor(y/cell)))
          }
        }
      } else if (z.mode==='color' && /^#[0-9a-f]{6}$/i.test(z.color)) {
        fill(data,w,z,parseInt(z.color.slice(1),16))
      } else if (z.mode==='solid') fill(data,w,z,0x242223)
      else throw Error('style')
    }
    return data
  }

  // Write only a fresh IHDR, IDAT and IEND. Preserve straight RGBA, even at low alpha.
  const signature = new Uint8Array([137,80,78,71,13,10,26,10])
  const table = Uint32Array.from({length:256}, (_,i)=>{
    for (let n=0;n<8;n++) i = i&1 ? 0xedb88320 ^ (i>>>1) : i>>>1
    return i
  })
  function crc(bytes) {
    let c = -1
    for (let i=0;i<bytes.length;i++) c = (c>>>8) ^ table[(c^bytes[i])&255]
    return (c ^ -1)>>>0
  }
  function chunk(tag, bytes=new Uint8Array()) {
    const out = new Uint8Array(12+bytes.length), v = new DataView(out.buffer)
    v.setUint32(0,bytes.length)
    out.set(new TextEncoder().encode(tag),4)
    out.set(bytes,8)
    v.setUint32(out.length-4,crc(out.subarray(4,-4)))
    return out
  }
  async function encode(rgba,w,h) {
    checkSize(w,h)
    if (rgba.length !== w*h*4) throw Error('pixels')
    const hdr = new Uint8Array(13), v = new DataView(hdr.buffer)
    v.setUint32(0,w)
    v.setUint32(4,h)
    hdr.set([8,6],8)
    const stride=w*4+1, rows=new Uint8Array(stride*h)
    for (let y=0;y<h;y++) rows.set(rgba.subarray(y*w*4,(y+1)*w*4),y*stride+1)
    const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))
    const buf = await new Response(stream).arrayBuffer()
    return new Blob([signature,chunk('IHDR',hdr),chunk('IDAT',new Uint8Array(buf)),chunk('IEND')],{type:'image/png'})
  }
  function paeth(a,b,c) {
    const p=a+b-c, x=Math.abs(p-a), y=Math.abs(p-b), z=Math.abs(p-c)
    return x<=y && x<=z ? a : y<=z ? b : c
  }
  // Fast path for typical screenshots. Other layouts are left to the browser decoder.
  async function png(bytes) {
    if (!signature.every((n,i)=>bytes[i]===n)) return null
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    const w=view.getUint32(16), h=view.getUint32(20)
    checkSize(w,h)
    const channels=bytes[25]===6 ? 4 : bytes[25]===2 ? 3 : 0
    if (bytes[24]!==8 || !channels || bytes[26] || bytes[27] || bytes[28]) return null
    let ended=false
    const parts=[]
    for (let pos=8; pos<bytes.length;) {
      const n=view.getUint32(pos), end=pos+8+n
      const tag=String.fromCharCode(...bytes.subarray(pos+4,pos+8))
      if (pos===8 && (tag!=='IHDR'||n!==13)) throw Error('header')
      if (['tRNS','eXIf','acTL'].includes(tag)) return null
      if (end+4>bytes.length || crc(bytes.subarray(pos+4,end))!==view.getUint32(end)) throw Error('crc')
      if (tag==='IDAT') parts.push(bytes.subarray(pos+8,end))
      if (tag==='IEND') { ended=true; break }
      pos=end+4
    }
    if (!ended || !parts.length) throw Error('png')
    const stride=w*channels+1, rows=new Uint8Array(stride*h)
    const reader=new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    let offset=0
    while (true) {
      const {done,value}=await reader.read()
      if (done) break
      if (offset+value.length>rows.length) { await reader.cancel(); throw Error('length') }
      rows.set(value,offset)
      offset+=value.length
    }
    if (offset!==rows.length) throw Error('length')
    const data=new Uint8ClampedArray(w*h*4)
    for (let y=0;y<h;y++) {
      const start=y*stride, f=rows[start]
      if (f>4) throw Error('filter')
      for (let i=start+1; f && i<start+stride; i++) {
        const a=i>start+channels?rows[i-channels]:0
        const b=y?rows[i-stride]:0, c=y && i>start+channels?rows[i-stride-channels]:0
        rows[i]+=f===1?a:f===2?b:f===3?(a+b)>>>1:paeth(a,b,c)
      }
      if (channels===4) data.set(rows.subarray(start+1,start+stride),y*w*4)
      else for (let i=start+1,p=y*w*4; i<start+stride; i+=3) {
        data[p++]=rows[i]; data[p++]=rows[i+1]; data[p++]=rows[i+2]; data[p++]=255
      }
    }
    return {data,w,h}
  }
  return {rect,project,checkSize,paint,encode,png}
}
