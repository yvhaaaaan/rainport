// A cast competition wheel. X is the axle and the positive face looks outwards.
// The fitted tire and its brake disc are shared with the selected tire assembly.
export function rallyWheelFace(T,rain){
  const position=[],color=[],surface=[],indices=[];
  const finishes={
    enamel:[new T.Color(rain?0xacaea3:0xe2dfcf),.38,.28],
    recess:[new T.Color(rain?0x707771:0xaaa99b),.49,.27],
    barrel:[new T.Color(0x33393a),.49,.46],
    alloy:[new T.Color(0x8c928e),.37,.71],
    lug:[new T.Color(0x383d3e),.41,.64]
  };
  const radial=(x,r,a)=>[x,r*Math.cos(a),r*Math.sin(a)];
  function strip(rows,finish){
    const offset=position.length/3,[c,roughness,metalness]=finishes[finish];
    for(const row of rows)for(const p of row){
      position.push(...p);color.push(c.r,c.g,c.b);surface.push(roughness,metalness,1/3);
    }
    const width=rows[0].length;
    for(let j=1;j<rows.length;j++)for(let k=1;k<width;k++){
      const a=offset+(j-1)*width+k-1,b=a+width;
      indices.push(a,b,b+1,a,b+1,a+1);
    }
  }
  const ring=(x,r,n=64,cy=0,cz=0)=>Array.from({length:n+1},(_,i)=>{
    const [xx,y,z]=radial(x,r,i*Math.PI*2/n);
    return [xx,cy+y,cz+z];
  });
  const ringProfile=(sections,finish)=>strip(sections.map(([x,r])=>ring(x,r)),finish);
  ringProfile([[-.097,.246],[.079,.244],[.114,.240]],'barrel');
  ringProfile([[.114,.240],[.137,.244],[.145,.249],[.147,.259]],'enamel');
  ringProfile([[.147,.259],[.148,.265],[.142,.271],[.132,.274]],'alloy');
  // Broad roots stiffen the wheel, with a narrow outer arm and a recessed
  // trapezoidal window between each pair of spokes.
  const spokes=rain?12:15;
  for(let i=0;i<spokes;i++){
    const angle=i*2*Math.PI/spokes;
    const rows=[[.084,.144,.141],[.100,.140,.132],[.127,.128,.097],
      [.166,.126,.067],[.220,.135,.052],[.249,.142,.066]].map(([r,x,w])=>[
        radial(x-.031,r,angle-w),radial(x-.004,r,angle-w),
        radial(x,r,angle-w*.73),radial(x,r,angle+w*.73),
        radial(x-.004,r,angle+w),radial(x-.031,r,angle+w)
      ]);
    for(let k=0;k<5;k++)strip(rows.map(row=>row.slice(k,k+2)),k===0||k===4?'recess':'enamel');
  }
  ringProfile([[.126,.035],[.140,.043],[.143,.070],[.145,.092],[.136,.101]],'enamel');
  ringProfile([[.125,.025],[.134,.026],[.138,.033],[.139,.040]],'alloy');
  strip([ring(.126,.0001),ring(.126,.025)],'barrel');
  for(let i=0;i<5;i++){
    const a=(i+.5)*2*Math.PI/5,cy=.063*Math.cos(a),cz=.063*Math.sin(a);
    const profile=[[.144,.015],[.146,.012],[.152,.010],[.155,.008],[.155,.0001]];
    strip(profile.map(([x,r])=>ring(x,r,6,cy,cz)).reverse(),'lug');
  }
  const geometry=new T.BufferGeometry();
  for(const [key,array] of Object.entries({position,color,gtSurface:surface}))
    geometry.setAttribute(key,new T.Float32BufferAttribute(array,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
