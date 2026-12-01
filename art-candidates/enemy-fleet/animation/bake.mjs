// Run npm run build after editing the source sprites, then run this from the repo root.
// The baker reads Phaser frames from the served dist, including cropped specialty art.
// Rebuild once more to copy the resulting pose atlas into the playable build.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { launchBrowser } from '../../../scripts/rl/chrome.mjs';

const output = 'assets/enemies/flight';
const width = 128;
const pad = 18;
const steps = 8; // pose index 0..16, setup pose at 8

// Each joint has a hinge, the elliptical area it influences (center + radii),
// and its fully armed rotation and translation. All positions are fractions of the art.
const manifest = JSON.parse(fs.readFileSync(new URL('./animation-manifest.json', import.meta.url)));
const rigs = Object.fromEntries(manifest.rigs.map(({ texture, bones }) => [texture, bones]));

const browser = await launchBrowser(chromium, true);
try {
    const page = await browser.newPage();
    await page.goto(process.env.NOVAWING_URL || 'http://127.0.0.1:4000/');
    await page.waitForFunction(() => window.__novawingDebug?.getOpeningState().active);
    const result = await page.evaluate(({rigs, width, pad, steps}) => {
        const textures = game.textures;
        const packed = [], pages = [];
        const pageSize = 2048;
        let x = 1, y = 1, rowHeight = 0, atlas;
        function newPage() {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = pageSize;
            atlas = { canvas, ctx: canvas.getContext('2d'), frames: [], bottom: 0 };
            pages.push(atlas);
            x = y = 1; rowHeight = 0;
        }
        newPage();
        // Work in Spine's y-up authoring coordinates and convert back at the texture boundary.
        const oldDown = spine.Skeleton.yDown;
        spine.Skeleton.yDown = false;
        for (const [key, joints] of Object.entries(rigs)) {
            const sheet = window.NovaWingAssets.enemyCycleSheets[key];
            const sources = sheet ? Array.from({length:sheet.frameCount}, (_,i)=>key+'-flight-'+i) : [key];
            for (const source of sources) {
                if (!textures.exists(source)) throw Error('Missing canonical texture '+source);
                const img = textures.get(source).getSourceImage();
                const h = Math.round(width * img.height / img.width);
                const input = document.createElement('canvas');
                input.width = width; input.height = h;
                const ctx = input.getContext('2d', {willReadFrequently:true});
                ctx.drawImage(img,0,0,width,h);
                const rgba = ctx.getImageData(0,0,width,h).data;
                const bones = joints.map(j=>({name:j.name,parent:'root',x:j.hinge[0]*width,y:-j.hinge[1]*h}));
                const motion = {};
                for (const j of joints) {
                    motion[j.name] = {
                        rotate: [ {value:-j.degrees},{time:.5,value:0},{time:1,value:j.degrees} ],
                        translate:[ {x:-j.travel[0]*width,y:j.travel[1]*h},{time:.5},{time:1,x:j.travel[0]*width,y:-j.travel[1]*h} ]
                    };
                }
                const data = new spine.SkeletonJson({}).readSkeletonData({
                    skeleton:{spine:'4.3.13'},bones:[{name:'root'},...bones],animations:{pose:{bones:motion}}
                });
                const skeleton = new spine.Skeleton(data);
                const state = new spine.AnimationState(new spine.AnimationStateData(data));
                const track = state.setAnimation(0,'pose',false);
                // Bind nearby art to its hinge, with a smooth transition into fixed hull plating.
                const columns=20, rows=Math.max(8,Math.round(columns*h/width)), grid=[];
                for(let row=0;row<=rows;row++) for(let col=0;col<=columns;col++) {
                    const u=col/columns, v=row/rows;
                    grid.push({x:u*width,y:v*h,weights:joints.map(({zone:[cx,cy,rx,ry]})=>{
                        const falloff=Math.max(0,1-((u-cx)/rx)**2-((v-cy)/ry)**2);
                        return falloff*falloff*(3-2*falloff);
                    })});
                }
                const stride=columns+1;
                const wOut=width+pad*2, hOut=h+pad*2;
                for(let pose=0;pose<=steps*2;pose++) {
                    track.trackTime=pose/(steps*2);state.apply(skeleton);skeleton.updateWorldTransform(spine.Physics.none);
                    const verts=grid.map(p=>{
                        let dx=0,dy=0,total=0;
                        for(let i=0;i<bones.length;i++) {
                            const w=p.weights[i]; if(!w)continue;
                            const pt=skeleton.bones[i+1].appliedPose.localToWorld({x:p.x-bones[i].x,y:-p.y-bones[i].y});
                            dx+=(pt.x-p.x)*w;dy+=(-pt.y-p.y)*w;total+=w;
                        }
                        return {x:pad+p.x+dx/Math.max(1,total),y:pad+p.y+dy/Math.max(1,total),u:p.x,v:p.y};
                    });
                    const pixels=new ImageData(wOut,hOut);
                    let left=wOut,top=hOut,right=-1,bottom=-1;
                    function triangle(a,b,c) {
                        const det=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
                        if(Math.abs(det)<.001)return;
                        const minY=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),maxY=Math.min(hOut,Math.ceil(Math.max(a.y,b.y,c.y)));
                        const minX=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),maxX=Math.min(wOut,Math.ceil(Math.max(a.x,b.x,c.x)));
                        for(let py=minY;py<maxY;py++)for(let px=minX;px<maxX;px++){
                            const xx=px+.5-a.x,yy=py+.5-a.y;
                            const s=(xx*(c.y-a.y)-yy*(c.x-a.x))/det, t=((b.x-a.x)*yy-(b.y-a.y)*xx)/det;
                            if(s<-.00001 || t<-.00001 || s+t>1.00001)continue;
                            const ix=Math.min(width-1,Math.max(0,Math.floor(a.u+s*(b.u-a.u)+t*(c.u-a.u))));
                            const iy=Math.min(h-1,Math.max(0,Math.floor(a.v+s*(b.v-a.v)+t*(c.v-a.v))));
                            const si=(iy*width+ix)*4;
                            if(!rgba[si+3])continue;
                            const di=(py*wOut+px)*4;
                            for(let k=0;k<4;k++)pixels.data[di+k]=rgba[si+k];
                            left=Math.min(left,px);right=Math.max(right,px);
                            top=Math.min(top,py);bottom=Math.max(bottom,py);
                        }
                    }
                    for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
                        const n=row*stride+col;
                        triangle(verts[n],verts[n+1],verts[n+stride+1]);
                        triangle(verts[n],verts[n+stride+1],verts[n+stride]);
                    }
                    const w=right-left+1, height=bottom-top+1;
                    if(w<=0 || height<=0)throw Error('Empty pose '+source);
                    if(x+w+1>pageSize){x=1;y+=rowHeight+2;rowHeight=0;}
                    if(y+height+1>pageSize)newPage();
                    atlas.ctx.putImageData(pixels,x-left,y-top,left,top,w,height);
                    atlas.frames.push({filename:source+'/'+pose,frame:{x,y,w,h:height},trimmed:true,
                        spriteSourceSize:{x:left,y:top,w,h:height},sourceSize:{w:wOut,h:hOut}});
                    x+=w+2;rowHeight=Math.max(rowHeight,height);atlas.bottom=Math.max(atlas.bottom,y+height+1);
                }
            }
        }
        spine.Skeleton.yDown=oldDown;
        for(const [i,p] of pages.entries()){
            const c=document.createElement('canvas');c.width=pageSize;c.height=p.bottom;
            c.getContext('2d').drawImage(p.canvas,0,0);
            packed.push({image:'flight-'+i+'.webp',size:{w:c.width,h:c.height},frames:p.frames,data:c.toDataURL('image/webp',.96).split(',')[1]});
        }
        return packed;
    }, {rigs, width, pad, steps});
    fs.mkdirSync(output,{recursive:true});
    const textures=result.map(({data,...meta})=>{
        fs.writeFileSync(path.join(output,meta.image),Buffer.from(data,'base64'));
        return meta;
    });
    fs.writeFileSync(path.join(output,'flight.json'),JSON.stringify({textures})+'\n');
    console.log(textures.map(t=>[t.image,t.frames.length,t.size]));
} finally { await browser.close(); }
