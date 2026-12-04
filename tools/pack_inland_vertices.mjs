// Offline conversion of the two vetted V1 inland tree levels. No browser decoder is required.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {deflateRawSync} from 'node:zlib';

const [source,output]=process.argv.slice(2);
assert(source&&output,'Usage: node tools/pack_inland_vertices.mjs <unpacked-v1-dir> <new-output-dir>');
assert(!fs.existsSync(output),'Use a new output directory so the source and prior candidates are preserved.');
const manifest=JSON.parse(fs.readFileSync(path.join(source,'delivery-manifest.json')));
const sha=value=>createHash('sha256').update(value).digest('hex');
const input=filename=>{
  const data=fs.readFileSync(path.join(source,filename));
  assert.equal(sha(data),manifest.files[filename].sha256);
  return data;
};
const results=[];
for(const level of ['near','mid']){
  const base='assets/inland/jacaranda_tree/jacaranda_tree_'+level;
  const document=JSON.parse(input(base+'.gltf'));
  const buffer=input(base+'.bin');
  assert.equal(document.buffers.length,1);
  assert.equal(buffer.length,document.buffers[0].byteLength);
  assert(!document.animations&&!document.skins);
  const changes=new Map();
  for(const mesh of document.meshes)for(const primitive of mesh.primitives){
    changes.set(primitive.attributes.NORMAL,'normal');
    changes.set(primitive.attributes.TEXCOORD_0,'uv');
  }
  const chunks=[],viewOwners=new Map(),fields=[];
  for(const [index,a] of document.accessors.entries()){
    assert(!viewOwners.has(a.bufferView)&&!a.sparse&&!a.byteOffset);
    viewOwners.set(a.bufferView,index);
  }
  assert.equal(viewOwners.size,document.bufferViews.length);
  let offset=0;
  for(const [index,view] of document.bufferViews.entries()){
    assert.equal(view.buffer,0);
    assert(!view.byteStride&&!view.extensions);
    const accessorIndex=viewOwners.get(index),a=document.accessors[accessorIndex];
    const bytes=buffer.subarray(view.byteOffset,view.byteOffset+view.byteLength);
    const kind=changes.get(accessorIndex);
    let data=bytes;
    if(kind){
      const normal=kind==='normal',dim=normal?3:2,scale=normal?32767:65535;
      assert.equal(a.componentType,5126);
      assert.equal(a.type,'VEC'+dim);
      assert.equal(bytes.length,a.count*dim*4);
      let peak=0,pack=true;
      for(let i=0;i<bytes.length;i+=4){
        const v=bytes.readFloatLE(i);
        assert(Number.isFinite(v));
        if(v<(normal?-1:0)||v>1){pack=false;break;}
      }
      if(pack){
        const stride=normal?8:4;
        data=Buffer.alloc(a.count*stride);
        const minimum=Array(dim).fill(Infinity),maximum=Array(dim).fill(-Infinity);
        for(let i=0;i<a.count;i++)for(let axis=0;axis<dim;axis++){
          const value=bytes.readFloatLE((i*dim+axis)*4),integer=Math.round(value*scale);
          if(normal)data.writeInt16LE(integer,i*stride+axis*2);
          else data.writeUInt16LE(integer,i*stride+axis*2);
          peak=Math.max(peak,Math.abs(integer/scale-value));
          minimum[axis]=Math.min(minimum[axis],integer);
          maximum[axis]=Math.max(maximum[axis],integer);
        }
        assert(peak<=.5/scale+Number.EPSILON);
        a.componentType=normal?5122:5123;
        a.normalized=true;
        if(a.min)a.min=minimum;
        if(a.max)a.max=maximum;
        if(normal)view.byteStride=stride;
      }else assert(!normal,'normal attributes must fit the signed normalized range');
      fields.push({accessor:accessorIndex,kind,packed:pack,components:a.count*dim,maximumError:peak});
    }
    assert.equal(offset%4,0);
    chunks.push(data);
    view.byteOffset=offset;
    view.byteLength=data.length;
    offset+=data.length;
  }
  const compact=Buffer.concat(chunks);
  document.buffers[0].byteLength=compact.length;
  document.extensionsUsed=[...document.extensionsUsed,'KHR_mesh_quantization'];
  document.extensionsRequired=[...(document.extensionsRequired??[]),'KHR_mesh_quantization'];
  const directory=path.dirname(path.join(output,base));
  fs.mkdirSync(directory,{recursive:true});
  fs.writeFileSync(path.join(output,base+'.gltf'),JSON.stringify(document),{flag:'wx'});
  fs.writeFileSync(path.join(output,base+'.bin'),compact,{flag:'wx'});
  results.push({level,beforeBytes:buffer.length,packedBytes:compact.length,
    deflateBefore: deflateRawSync(buffer).length,deflatePacked:deflateRawSync(compact).length,
    inputSha256:sha(buffer),candidateSha256:sha(compact),fields});
}
fs.writeFileSync(path.join(output,'geometry-report.json'),JSON.stringify({results},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(results.map(({fields,...row})=>row)));
