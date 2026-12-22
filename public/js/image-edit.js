import {el, button, field, notice, run} from './core.js';

// The corner-colour flood fill only removes similar pixels connected to an
// outside edge. Interior pixels of the same colour are preserved.
export function removeEdgeBackground(pixels, width, height, tolerance = 28) {
  const count = width * height;
  const corners = [0, width-1, (height-1)*width, count-1]
    .filter(i => pixels[i*4+3] > 0)
    .map(i => [pixels[i*4], pixels[i*4+1], pixels[i*4+2]]);
  if (!corners.length) return pixels;
  const visited = new Uint8Array(count), queue = new Int32Array(count);
  let head = 0, end = 0;
  const push = i => {
    if (visited[i]) return;
    visited[i] = 1;
    const j = i*4;
    if (pixels[j+3] === 0 || corners.some(c =>
      Math.max(Math.abs(c[0]-pixels[j]), Math.abs(c[1]-pixels[j+1]), Math.abs(c[2]-pixels[j+2])) <= tolerance)) {
      queue[end++] = i;
      pixels[j+3] = 0;
    }
  };
  for (let x=0;x<width;x++) { push(x); push((height-1)*width+x); }
  for (let y=0;y<height;y++) { push(y*width); push(y*width+width-1); }
  while (head<end) {
    const i=queue[head++], x=i%width;
    if (x>0) push(i-1);
    if (x<width-1) push(i+1);
    if (i>=width) push(i-width);
    if (i<count-width) push(i+width);
  }
  return pixels;
}

export function cropBounds(width, height, edges) {
  const fraction = (v, max) => Math.min(max,Math.max(0,Number(v)||0))/100;
  const left = fraction(edges.left,95), top = fraction(edges.top,95);
  const right = fraction(edges.right,95-left*100), bottom = fraction(edges.bottom,95-top*100);
  const x=Math.min(width-1,Math.round(width*left)), y=Math.min(height-1,Math.round(height*top));
  return {x,y,width:Math.max(1,width-x-Math.round(width*right)),height:Math.max(1,height-y-Math.round(height*bottom))};
}

export function adjustBrightness(pixels, percent) {
  const factor=percent/100;
  for(let i=0;i<pixels.length;i+=4) {
    pixels[i]*=factor; pixels[i+1]*=factor; pixels[i+2]*=factor;
  }
  return pixels;
}

const supported = ['image/jpeg','image/png','image/webp','image/avif','image/gif'];
export function validateImage(file) {
  if (!supported.includes(file.type) || file.size>15000000 || !file.size)
    throw Error('Use a supported image under 15 MB.');
}

export async function openProductImageEditor(entry, index, onApply) {
  const dialog=el('dialog',{class:'panel product-image-editor','aria-label':'Edit image '+index});
  const controller=new AbortController();
  const canvas=el('canvas',{class:'image-edit-preview','aria-label':'Edited image preview',role:'img',width:1,height:1});
  const loading=el('p',{role:'status'},'Loading image…');
  const settings=el('div',{class:'image-edit-controls',hidden:true});
  let original, scratch, frame=0, dirty=false;
  const range=(name,min,max,value) => el('input',{type:'range',name,min,max,value,step:1});
  const brightness=range('brightness',50,150,100), tolerance=range('tolerance',5,90,28);
  const remove=el('input',{type:'checkbox',name:'remove-background'});
  const controls={left:range('crop-left',0,95,0),right:range('crop-right',0,95,0),
    top:range('crop-top',0,95,0),bottom:range('crop-bottom',0,95,0)};
  const brightnessValue=el('output',{},'100%');
  const toleranceValue=el('output',{},'28');
  const cropValue=Object.fromEntries(Object.keys(controls).map(k=>[k,el('output',{},'0%')]));
  function labelled(name, control, value) {
    const wrapper=field(name,control);
    value.setAttribute('for',control.id);
    wrapper.append(value);
    return wrapper;
  }
  function paint() {
    if (!original || !dialog.open) return;
    const {width,height}=original;
    const data=new ImageData(new Uint8ClampedArray(original.data),width,height);
    if(remove.checked) removeEdgeBackground(data.data,width,height,Number(tolerance.value));
    adjustBrightness(data.data,Number(brightness.value));
    scratch.getContext('2d').putImageData(data,0,0);
    const crop=cropBounds(width,height,Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,Number(v.value)])));
    canvas.width=crop.width; canvas.height=crop.height;
    canvas.getContext('2d').drawImage(scratch,crop.x,crop.y,crop.width,crop.height,0,0,crop.width,crop.height);
  }
  function update() {
    controls.left.max=95-Number(controls.right.value);
    controls.right.max=95-Number(controls.left.value);
    controls.top.max=95-Number(controls.bottom.value);
    controls.bottom.max=95-Number(controls.top.value);
    for(const key of Object.keys(controls)) cropValue[key].textContent=controls[key].value+'%';
    brightnessValue.textContent=brightness.value+'%';
    toleranceValue.textContent=tolerance.value;
    tolerance.disabled=!remove.checked;
    dirty=remove.checked || Number(brightness.value)!==100 || Object.values(controls).some(c=>Number(c.value)!==0);
    apply.disabled=!original || !dirty;
    cancelAnimationFrame(frame); frame=requestAnimationFrame(paint);
  }
  function reset() {
    for(const control of Object.values(controls)) {control.max=95;control.value=0;}
    brightness.value=100;remove.checked=false;tolerance.value=28;update();
  }
  const close=()=>dialog.close();
  const apply=button('Apply changes',run(async()=>{
    if(!dirty||!original)return;
    cancelAnimationFrame(frame); paint();
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error('Could not create the edited image.');
    if(!dialog.open)return;
    const name=(entry.file?.name||'Product image '+index).replace(/\.[^.]+$/,'');
    onApply(new File([blob],name+'-edited.png',{type:'image/png'}));
    close();
  }),'primary');
  apply.disabled=true;
  const crop=el('details',{class:'image-edit-crop'},el('summary',{},'Crop'),
    el('div',{class:'image-edit-crop-grid'},...Object.entries(controls).map(([k,v])=>labelled(k[0].toUpperCase()+k.slice(1),v,cropValue[k]))));
  settings.append(crop, labelled('Brightness',brightness,brightnessValue),
    el('label',{class:'image-edit-remove'},remove,'Remove background'),
    labelled('Background tolerance',tolerance,toleranceValue),
    el('small',{class:'muted'},'Best for plain backgrounds. Adjust tolerance and check the preview.'));
  for(const control of [brightness,tolerance,remove,...Object.values(controls)]) control.addEventListener('input',update);
  dialog.append(el('div',{class:'row between'},el('h2',{},'Edit image '+index),button('Close',close)),
    loading,el('div',{class:'image-edit-stage',hidden:true},canvas),settings,
    el('div',{class:'image-edit-actions'},button('Reset',reset),button('Cancel',close),apply));
  dialog.addEventListener('close',()=>{controller.abort();cancelAnimationFrame(frame);dialog.remove();},{once:true});
  document.body.append(dialog);dialog.showModal();
  try {
    let file=entry.file;
    if(!file) {
      const res=await fetch(entry.url,{mode:'cors',credentials:'omit',signal:controller.signal});
      if(!res.ok)throw Error('Could not download the saved image.');
      file=await res.blob();
    }
    validateImage(file);
    const bitmap=await createImageBitmap(file);
    try {
      if(!dialog.open)return;
      const ratio=Math.min(1,800/Math.max(bitmap.width,bitmap.height));
      scratch=el('canvas',{width:Math.max(1,Math.round(bitmap.width*ratio)),height:Math.max(1,Math.round(bitmap.height*ratio))});
      const context=scratch.getContext('2d',{willReadFrequently:true});
      context.drawImage(bitmap,0,0,scratch.width,scratch.height);
      original=context.getImageData(0,0,scratch.width,scratch.height);
    } finally {bitmap.close();}
    loading.hidden=true;settings.hidden=false;canvas.parentElement.hidden=false;
    update();
  } catch(error) {
    if(dialog.open) {loading.textContent='Could not open this image for editing. Choose the original image file and try again.'; notice(loading.textContent,'error');}
  }
}
