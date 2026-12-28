// Liquid navy glass shape, shared by the intro and the login panel.
const FRAG = `precision highp float;uniform float T,R,W,D,U;uniform vec2 S,C;
float box(vec2 p){p+=W*vec2(sin(p.y*.012+T*5.),sin(p.x*.011+T*4.2));vec2 q=abs(p)-S+R;return length(max(q,0.))+min(max(q.x,q.y),0.)-R;}
void main(){vec2 p=(gl_FragCoord.xy-C)/U;float d=box(p);vec2 u=p/max(S.x,S.y);
vec2 w=u+.45*vec2(sin(u.y*2.3+T*.9),cos(u.x*2.1-T*.7));w+=.25*vec2(sin(w.y*3.1-T*.6),sin(w.x*2.7+T*.8));
float m=.5+.5*sin((w.x*1.3+w.y*1.7+sin(w.x*2.-w.y+T*.5))*.9);
vec3 c=mix(vec3(.035,.06,.14),vec3(.10,.28,.72),smoothstep(.1,.85,m));c=mix(c,vec3(.55,.72,.98),smoothstep(.72,1.,m)*.7);
float sweep=exp(-pow((u.x+u.y*.6-mod(T*.9,5.)+2.5)*5.,2.));c+=sweep*.18;
c=mix(c,vec3(.55,.68,.9),smoothstep(-26.,0.,d)*.55);c=mix(c,vec3(.05,.08,.16),smoothstep(-7.,0.,d)*.75);
c+=.5*exp(-pow((d+16.)/5.,2.))*smoothstep(-.2,1.,u.y-u.x*.4);
c=mix(c,vec3(.04,.06,.12),D*smoothstep(-6.,-60.,d));
float a=1.-smoothstep(-1.,1.,d);float sh=.22*exp(-max(box(p+vec2(0.,45.)),0.)/55.)*step(2.,S.x);
gl_FragColor=vec4(c*a+vec3(.05,.08,.2)*sh*(1.-a),a+sh*(1.-a));}`;

export interface Shape { t: number; w: number; h: number; r: number; wobble: number; dim: number; unit: number }

export function makeLiquid(canvas: HTMLCanvasElement): ((s: Shape) => void) | null {
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}'],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (n: string) => gl.getUniformLocation(program, n);
  const loc = { T: at('T'), R: at('R'), W: at('W'), D: at('D'), U: at('U'), S: at('S'), C: at('C') };
  return (s) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(loc.C, canvas.width / 2, canvas.height / 2);
    gl.uniform2f(loc.S, s.w, s.h);
    gl.uniform1f(loc.R, Math.min(s.r, s.w, s.h));
    gl.uniform1f(loc.T, s.t);
    gl.uniform1f(loc.W, s.wobble);
    gl.uniform1f(loc.D, s.dim);
    gl.uniform1f(loc.U, s.unit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
