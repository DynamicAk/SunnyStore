import {describe,it,expect} from 'vitest';
import {removeEdgeBackground,cropBounds,adjustBrightness,validateImage} from '../../public/js/image-edit.js';

describe('local product image processing',()=>{
  it('removes only edge-connected similar colours and preserves an enclosed matching colour',()=>{
    const w=7,h=7,pixels=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const border=x===0||x===6||y===0||y===6;
      const island=x===3&&y===3;
      pixels.set(border||island?[240,240,240,255]:[90,60,20,255],(y*w+x)*4);
    }
    removeEdgeBackground(pixels,w,h,20);
    expect(pixels[3]).toBe(0);
    expect(pixels[(3*w+3)*4+3]).toBe(255);
    expect(pixels[(2*w+2)*4+3]).toBe(255);
  });
  it('honours tolerance and preserves original alpha in brightness adjustment',()=>{
    const pixels=new Uint8ClampedArray([240,240,240,255,220,240,240,255,240,240,240,255,240,240,240,255,80,50,20,255,240,240,240,255,240,240,240,255,240,240,240,255,240,240,240,255]);
    const fresh=pixels.slice();
    removeEdgeBackground(pixels,3,3,5);
    expect(pixels[7]).toBe(255);
    removeEdgeBackground(fresh,3,3,25);
    expect(fresh[7]).toBe(0);
    // Fresh pixels should be used on each preview; brightness must never change alpha.
    const subject=new Uint8ClampedArray([200,50,25,128,240,240,240,0]);
    adjustBrightness(subject,150);
    expect([...subject]).toEqual([255,75,38,128,255,255,255,0]);
  });
  it('crops within the image and clamps extreme overlapping edges',()=>{
    expect(cropBounds(100,80,{left:20,right:10,top:25,bottom:0})).toEqual({x:20,y:20,width:70,height:60});
    expect(cropBounds(10,10,{left:100,right:100,top:100,bottom:100})).toEqual({x:9,y:9,width:1,height:1});
    expect(cropBounds(1,1,{left:95,right:0,top:95,bottom:0})).toEqual({x:0,y:0,width:1,height:1});
  });
  it('rejects unsupported, oversized or empty images',()=>{
    expect(()=>validateImage({type:'image/svg+xml',size:100})).toThrow();
    expect(()=>validateImage({type:'image/png',size:15000001})).toThrow();
    expect(()=>validateImage({type:'image/png',size:0})).toThrow();
    expect(()=>validateImage({type:'image/png',size:100})).not.toThrow();
  });
});
